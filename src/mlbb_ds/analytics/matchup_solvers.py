"""Pure-NumPy deterministic solvers for MLBB matchup modeling (zero external ML deps).

Includes:
- 2-loop L-BFGS optimizer with backtracking Armijo line search.
- Strictly skew-symmetric (Counter) and symmetric (Synergy) Bilinear Ridge +
  spectral-initialized low-rank residual factorization with optional MNAR
  interval-censoring squared-hinge loss.
- Regularized second-order histogram GBDT with OOF truncated SVD graph features.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from mlbb_ds.analytics.matchup_features import (
    RichFeatureBundle,
    build_gbdt_pair_features,
    graph_svd_feature_indices,
)


def lbfgs_minimize(
    loss_and_grad: Callable[[np.ndarray], tuple[float, np.ndarray]],
    x0: np.ndarray,
    *,
    max_iter: int = 90,
    m: int = 8,
    gtol: float = 1e-7,
) -> tuple[np.ndarray, float]:
    """Pure-NumPy L-BFGS minimizer using 2-loop recursion and Armijo backtracking."""
    x = x0.astype(np.float64, copy=True)
    f, g = loss_and_grad(x)
    s_hist: list[np.ndarray] = []
    y_hist: list[np.ndarray] = []
    rho_hist: list[float] = []

    for _ in range(max_iter):
        if float(np.linalg.norm(g)) < gtol or not np.isfinite(f):
            break
        q = g.copy()
        k = len(s_hist)
        alphas = [0.0] * k
        for i in range(k - 1, -1, -1):
            a = rho_hist[i] * float(np.dot(s_hist[i], q))
            alphas[i] = a
            q -= a * y_hist[i]
        if k > 0:
            yy = float(np.dot(y_hist[-1], y_hist[-1]))
            gamma = float(np.dot(s_hist[-1], y_hist[-1])) / yy if yy > 1e-18 else 1.0
        else:
            gamma = 1.0
        r = gamma * q
        for i in range(k):
            b = rho_hist[i] * float(np.dot(y_hist[i], r))
            r += s_hist[i] * (alphas[i] - b)
        d = -r
        slope = float(np.dot(g, d))
        if slope >= 0.0:
            d = -g
            slope = -float(np.dot(g, g))

        step = 1.0
        accepted = False
        f_new, g_new, x_new = f, g, x
        for _ in range(15):
            xt = x + step * d
            ft, gt = loss_and_grad(xt)
            if np.isfinite(ft) and ft <= f + 1e-4 * step * slope:
                x_new, f_new, g_new = xt, ft, gt
                accepted = True
                break
            step *= 0.5
        if not accepted:
            break
        s = x_new - x
        y = g_new - g
        sy = float(np.dot(s, y))
        x, f, g = x_new, f_new, g_new
        if sy > 1e-12:
            if len(s_hist) >= m:
                s_hist.pop(0)
                y_hist.pop(0)
                rho_hist.pop(0)
            s_hist.append(s)
            y_hist.append(y)
            rho_hist.append(1.0 / sy)
        if float(np.linalg.norm(s)) < 1e-9:
            break
    return x, f


def skew_pair_design(
    x: np.ndarray, ia: np.ndarray, ib: np.ndarray, rel_prior: np.ndarray | None = None
) -> np.ndarray:
    """Strictly skew-symmetric design Z(a,b) = -Z(b,a)."""
    xa, xb = x[ia], x[ib]
    diff = xa - xb
    k = x.shape[1]
    iu, ju = np.triu_indices(k, k=1)
    parts: list[np.ndarray] = [diff]
    if len(iu) > 0:
        parts.append(xa[:, iu] * xb[:, ju] - xb[:, iu] * xa[:, ju])
    if rel_prior is not None:
        parts.append(rel_prior[:, None])
    return np.hstack(parts)


def sym_pair_design(
    x: np.ndarray, ia: np.ndarray, ib: np.ndarray, rel_prior: np.ndarray | None = None
) -> np.ndarray:
    """Strictly symmetric design Z(a,b) = +Z(b,a)."""
    xa, xb = x[ia], x[ib]
    k = x.shape[1]
    iu, ju = np.triu_indices(k, k=0)
    ones = np.ones((len(ia), 1), dtype=np.float64)
    parts: list[np.ndarray] = [ones, xa + xb, xa[:, iu] * xb[:, ju] + xb[:, iu] * xa[:, ju]]
    if rel_prior is not None:
        parts.append(rel_prior[:, None])
    return np.hstack(parts)


def fit_hybrid_lbfgs_matrix(
    x_proj: np.ndarray,
    n_heroes: int,
    train_obs: dict[tuple[int, int], float],
    rel_prior_map: dict[tuple[int, int], float],
    pick_rates: np.ndarray,
    *,
    symmetric: bool,
    extra_sub_obs: dict[tuple[int, int], float] | None = None,
    sub_weight: float = 0.25,
    ridge_alpha: float = 2000.0,
    latent_rank: int = 6,
    latent_reg: float = 0.02,
    censor_lambda: float = 0.20,
    max_abs_lift: float = 0.15,
    max_iter: int = 90,
) -> tuple[np.ndarray, float]:
    """Fit M2 hybrid bilinear + spectral-init low-rank matrix with optional MNAR censoring.

    Returns ``(full_matrix, latent_stage_std)``.
    Guarantees exact symmetry (``M == M.T``) or skew-symmetry (``M + M.T == 0``) and 0 diagonal.
    """
    if n_heroes == 0 or not train_obs:
        return np.zeros((n_heroes, n_heroes), dtype=np.float64), 0.0

    tr_a: list[int] = []
    tr_b: list[int] = []
    tr_y: list[float] = []
    tr_w: list[float] = []
    tr_rel: list[float] = []
    obs_pairs: set[tuple[int, int]] = set()

    for (a, b), val in sorted(train_obs.items()):
        tr_a.append(a)
        tr_b.append(b)
        tr_y.append(float(val))
        tr_w.append(1.0)
        if symmetric:
            rp = 0.5 * (rel_prior_map.get((a, b), 0.0) + rel_prior_map.get((b, a), 0.0))
        else:
            rp = 0.5 * (rel_prior_map.get((a, b), 0.0) - rel_prior_map.get((b, a), 0.0))
        tr_rel.append(rp)
        obs_pairs.add((a, b))
        obs_pairs.add((b, a))

    if extra_sub_obs:
        for (a, b), val in sorted(extra_sub_obs.items()):
            if (a, b) in train_obs or (b, a) in train_obs:
                continue
            tr_a.append(a)
            tr_b.append(b)
            tr_y.append(float(val))
            tr_w.append(sub_weight)
            tr_rel.append(
                0.5 * (rel_prior_map.get((a, b), 0.0) - rel_prior_map.get((b, a), 0.0))
            )
            obs_pairs.add((a, b))

    ia = np.array(tr_a, dtype=np.int64)
    ib = np.array(tr_b, dtype=np.int64)
    y = np.array(tr_y, dtype=np.float64)
    w = np.array(tr_w, dtype=np.float64)
    rel_tr = np.array(tr_rel, dtype=np.float64)

    design_fn = sym_pair_design if symmetric else skew_pair_design
    z_tr = design_fn(x_proj, ia, ib, rel_tr)
    p = z_tr.shape[1]

    zw = z_tr * w[:, None]
    reg_vec = np.full(p, ridge_alpha, dtype=np.float64)
    if symmetric:
        reg_vec[0] = 1e-6
    reg_vec[-1] = 1.0
    theta0 = np.linalg.solve(zw.T @ z_tr + np.diag(reg_vec), zw.T @ y)

    # Spectral initialization from Stage 1 residuals so Stage 2 never collapses to 0.
    res0 = y - (z_tr @ theta0)
    r_mat = np.zeros((n_heroes, n_heroes), dtype=np.float64)
    cnt_mat = np.zeros((n_heroes, n_heroes), dtype=np.float64)
    for a_i, b_i, rv, wv in zip(ia.tolist(), ib.tolist(), res0.tolist(), w.tolist(), strict=True):
        r_mat[a_i, b_i] += rv * wv
        cnt_mat[a_i, b_i] += wv
        if symmetric:
            r_mat[b_i, a_i] += rv * wv
            cnt_mat[b_i, a_i] += wv
        else:
            r_mat[b_i, a_i] -= rv * wv
            cnt_mat[b_i, a_i] += wv
    nz_m = cnt_mat > 0.0
    r_mat[nz_m] /= cnt_mat[nz_m]

    r = min(latent_rank, max(2, n_heroes // 2))
    if symmetric:
        eigvals, eigvecs = np.linalg.eigh(r_mat)
        order = np.argsort(-np.abs(eigvals))[:r]
        s_diag = np.sign(eigvals[order])
        s_diag[s_diag == 0.0] = 1.0
        u0 = eigvecs[:, order] * np.sqrt(np.maximum(np.abs(eigvals[order]), 1e-4))[None, :] * 0.4
        v0 = u0
    else:
        su, ss, svt = np.linalg.svd(r_mat, full_matrices=False)
        r_eff = min(r, len(ss))
        u0 = np.zeros((n_heroes, r), dtype=np.float64)
        v0 = np.zeros((n_heroes, r), dtype=np.float64)
        u0[:, :r_eff] = su[:, :r_eff] * np.sqrt(np.maximum(ss[:r_eff], 1e-4))[None, :] * 0.35
        v0[:, :r_eff] = svt[:r_eff, :].T * np.sqrt(np.maximum(ss[:r_eff], 1e-4))[None, :] * 0.35
        s_diag = np.ones(r, dtype=np.float64)

    all_a = np.repeat(np.arange(n_heroes, dtype=np.int64), n_heroes)
    all_b = np.tile(np.arange(n_heroes, dtype=np.int64), n_heroes)
    rel_all = np.zeros(n_heroes * n_heroes, dtype=np.float64)
    for (a_i, b_i), val in rel_prior_map.items():
        if symmetric:
            rel_all[a_i * n_heroes + b_i] = 0.5 * (val + rel_prior_map.get((b_i, a_i), 0.0))
        else:
            rel_all[a_i * n_heroes + b_i] = 0.5 * (val - rel_prior_map.get((b_i, a_i), 0.0))
    z_all = design_fn(x_proj, all_a, all_b, rel_all)

    use_censor = censor_lambda > 0.0 and n_heroes >= 4
    if use_censor:
        pos_floor = np.full(n_heroes, np.inf, dtype=np.float64)
        neg_ceil = np.full(n_heroes, -np.inf, dtype=np.float64)
        for (a_i, b_i), val in train_obs.items():
            if val > 0.0:
                pos_floor[a_i] = min(pos_floor[a_i], val)
                if symmetric:
                    pos_floor[b_i] = min(pos_floor[b_i], val)
                else:
                    neg_ceil[b_i] = max(neg_ceil[b_i], -val)
            elif val < 0.0:
                neg_ceil[a_i] = max(neg_ceil[a_i], val)
                if symmetric:
                    neg_ceil[b_i] = max(neg_ceil[b_i], val)
                else:
                    pos_floor[b_i] = min(pos_floor[b_i], -val)

        finite_pos = pos_floor[np.isfinite(pos_floor)]
        finite_neg = neg_ceil[np.isfinite(neg_ceil)]
        med_pos = float(np.median(finite_pos)) if len(finite_pos) else 0.02
        med_neg = float(np.median(finite_neg)) if len(finite_neg) else -0.02
        pos_floor[~np.isfinite(pos_floor)] = med_pos
        neg_ceil[~np.isfinite(neg_ceil)] = med_neg

        upper_mat = pos_floor[:, None] * np.ones((1, n_heroes))
        lower_mat = neg_ceil[:, None] * np.ones((1, n_heroes))
        if symmetric:
            upper_mat = np.minimum(upper_mat, pos_floor[None, :])
            lower_mat = np.maximum(lower_mat, neg_ceil[None, :])
        else:
            upper_mat = np.minimum(upper_mat, -neg_ceil[None, :])
            lower_mat = np.maximum(lower_mat, -pos_floor[None, :])

        unobs_mask = np.ones((n_heroes, n_heroes), dtype=bool)
        np.fill_diagonal(unobs_mask, False)
        for a_i, b_i in obs_pairs:
            unobs_mask[a_i, b_i] = False
        cw_mat = (pick_rates[:, None] * pick_rates[None, :]) * unobs_mask
        cw_sum = float(cw_mat.sum())
        if cw_sum > 1e-9:
            cw_mat *= len(y) / cw_sum
        else:
            use_censor = False

    w_sum = float(w.sum())
    half = n_heroes * r
    x0 = (
        np.concatenate([theta0, u0.ravel()])
        if symmetric
        else np.concatenate([theta0, u0.ravel(), v0.ravel()])
    )

    def unpack(vec: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        theta = vec[:p]
        if symmetric:
            u_m = vec[p:].reshape(n_heroes, r)
            return theta, u_m, u_m
        u_m = vec[p : p + half].reshape(n_heroes, r)
        v_m = vec[p + half :].reshape(n_heroes, r)
        return theta, u_m, v_m

    def loss_and_grad(vec: np.ndarray) -> tuple[float, np.ndarray]:
        theta, u_m, v_m = unpack(vec)
        if symmetric:
            pred_lat = np.sum((u_m[ia] * s_diag[None, :]) * u_m[ib], axis=1)
        else:
            pred_lat = np.sum(u_m[ia] * v_m[ib] - v_m[ia] * u_m[ib], axis=1)
        err = (z_tr @ theta + pred_lat) - y
        loss = 0.5 * float(np.sum(w * err * err)) / w_sum
        loss += 0.5 * float(np.sum(reg_vec * theta * theta)) / w_sum
        lat_norm = float(np.sum(u_m * u_m)) + (0.0 if symmetric else float(np.sum(v_m * v_m)))
        loss += 0.5 * latent_reg * lat_norm / w_sum

        d_pred = (w * err) / w_sum
        g_theta = z_tr.T @ d_pred + (reg_vec * theta) / w_sum
        if symmetric:
            g_u = (latent_reg * u_m) / w_sum
            np.add.at(g_u, ia, d_pred[:, None] * (u_m[ib] * s_diag[None, :]))
            np.add.at(g_u, ib, d_pred[:, None] * (u_m[ia] * s_diag[None, :]))
            g_lat = g_u.ravel()
        else:
            g_u = (latent_reg * u_m) / w_sum
            g_v = (latent_reg * v_m) / w_sum
            np.add.at(g_u, ia, d_pred[:, None] * v_m[ib])
            np.add.at(g_v, ib, d_pred[:, None] * u_m[ia])
            np.add.at(g_v, ia, -d_pred[:, None] * u_m[ib])
            np.add.at(g_u, ib, -d_pred[:, None] * v_m[ia])
            g_lat = np.concatenate([g_u.ravel(), g_v.ravel()])

        if use_censor:
            m_lat = (u_m * s_diag[None, :]) @ u_m.T if symmetric else (u_m @ v_m.T - v_m @ u_m.T)
            m_full = (z_all @ theta).reshape(n_heroes, n_heroes) + m_lat
            hi_viol = np.maximum(0.0, m_full - upper_mat)
            lo_viol = np.maximum(0.0, lower_mat - m_full)
            loss += (
                0.5
                * censor_lambda
                * float(np.sum(cw_mat * (hi_viol * hi_viol + lo_viol * lo_viol)))
                / w_sum
            )
            d_m = (censor_lambda * cw_mat * (hi_viol - lo_viol)) / w_sum
            g_theta += z_all.T @ d_m.ravel()
            if symmetric:
                g_lat += (((d_m + d_m.T) @ u_m) * s_diag[None, :]).ravel()
            else:
                d_skew = d_m - d_m.T
                g_lat += np.concatenate([(d_skew @ v_m).ravel(), (-d_skew @ u_m).ravel()])

        return loss, np.concatenate([g_theta, g_lat])

    x_opt, _ = lbfgs_minimize(loss_and_grad, x0, max_iter=max_iter, m=8, gtol=1e-7)
    theta, u_m, v_m = unpack(x_opt)
    m_lat = (u_m * s_diag[None, :]) @ u_m.T if symmetric else (u_m @ v_m.T - v_m @ u_m.T)
    m_kit = (z_all @ theta).reshape(n_heroes, n_heroes)
    full_mat = np.clip(m_kit + m_lat, -max_abs_lift, max_abs_lift)
    np.fill_diagonal(full_mat, 0.0)
    full_mat = 0.5 * (full_mat + full_mat.T) if symmetric else 0.5 * (full_mat - full_mat.T)
    mask_off = ~np.eye(n_heroes, dtype=bool)
    lat_std = float(np.std(m_lat[mask_off])) if np.any(mask_off) else 0.0
    return full_mat, lat_std


# ---------------------------------------------------------------------------
# Pure-NumPy Regularized Second-Order Histogram GBDT
# ---------------------------------------------------------------------------


class _HistTree:
    __slots__ = ("feat", "thresh", "left", "right", "val")

    def __init__(
        self,
        feat: int = -1,
        thresh: float = 0.0,
        left: _HistTree | None = None,
        right: _HistTree | None = None,
        val: float = 0.0,
    ) -> None:
        self.feat = feat
        self.thresh = thresh
        self.left = left
        self.right = right
        self.val = val


def _fit_hist_tree(
    x_bin: np.ndarray,
    bin_edges: list[np.ndarray],
    grad: np.ndarray,
    hess: np.ndarray,
    idx: np.ndarray,
    feat_subset: np.ndarray,
    depth: int,
    max_depth: int,
    min_child_w: float,
    reg_lambda: float,
    min_gain: float,
) -> _HistTree:
    g_sum = float(grad[idx].sum())
    h_sum = float(hess[idx].sum())
    leaf_val = -g_sum / (h_sum + reg_lambda)
    if depth >= max_depth or len(idx) < 2:
        return _HistTree(val=leaf_val)

    parent_score = (g_sum * g_sum) / (h_sum + reg_lambda)
    best_gain = min_gain
    best_f = -1
    best_b = -1

    for f in feat_subset:
        bins = x_bin[idx, f]
        n_b = len(bin_edges[f]) + 1
        gh = np.bincount(bins, weights=grad[idx], minlength=n_b)
        hh = np.bincount(bins, weights=hess[idx], minlength=n_b)
        gl = np.cumsum(gh[:-1])
        hl = np.cumsum(hh[:-1])
        gr = g_sum - gl
        hr = h_sum - hl
        valid = (hl >= min_child_w) & (hr >= min_child_w)
        if not np.any(valid):
            continue
        scores = np.where(
            valid,
            (gl * gl) / (hl + reg_lambda) + (gr * gr) / (hr + reg_lambda) - parent_score,
            -np.inf,
        )
        b_opt = int(np.argmax(scores))
        if scores[b_opt] > best_gain:
            best_gain = float(scores[b_opt])
            best_f = int(f)
            best_b = b_opt

    if best_f < 0:
        return _HistTree(val=leaf_val)

    mask_l = x_bin[idx, best_f] <= best_b
    idx_l = idx[mask_l]
    idx_r = idx[~mask_l]
    if len(idx_l) == 0 or len(idx_r) == 0:
        return _HistTree(val=leaf_val)

    return _HistTree(
        feat=best_f,
        thresh=float(bin_edges[best_f][best_b]),
        left=_fit_hist_tree(
            x_bin, bin_edges, grad, hess, idx_l, feat_subset,
            depth + 1, max_depth, min_child_w, reg_lambda, min_gain,
        ),
        right=_fit_hist_tree(
            x_bin, bin_edges, grad, hess, idx_r, feat_subset,
            depth + 1, max_depth, min_child_w, reg_lambda, min_gain,
        ),
        val=leaf_val,
    )


def _predict_hist_tree(node: _HistTree, x: np.ndarray) -> np.ndarray:
    if node.feat < 0 or node.left is None or node.right is None:
        return np.full(len(x), node.val, dtype=np.float64)
    out = np.empty(len(x), dtype=np.float64)
    mask_l = x[:, node.feat] <= node.thresh
    if np.any(mask_l):
        out[mask_l] = _predict_hist_tree(node.left, x[mask_l])
    if np.any(~mask_l):
        out[~mask_l] = _predict_hist_tree(node.right, x[~mask_l])
    return out


@dataclass
class PureNumpyGBDT:
    """Deterministic, fixed-seed pure-NumPy second-order histogram GBDT regressor."""

    n_estimators: int = 90
    learning_rate: float = 0.05
    max_depth: int = 3
    min_child_weight: float = 18.0
    reg_lambda: float = 25.0
    min_gain: float = 1e-6
    subsample: float = 0.8
    colsample: float = 0.7
    max_bins: int = 32
    seed: int = 123

    def fit(
        self, x: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None
    ) -> PureNumpyGBDT:
        n, m = x.shape
        w = np.ones(n, dtype=np.float64) if sample_weight is None else sample_weight.astype(float)
        self.base_ = float(np.sum(w * y) / max(float(w.sum()), 1e-12))
        pred = np.full(n, self.base_, dtype=np.float64)

        qs = np.linspace(0.0, 100.0, self.max_bins + 1)[1:-1]
        self.bin_edges_: list[np.ndarray] = []
        x_bin = np.empty((n, m), dtype=np.int32)
        for j in range(m):
            edges = np.unique(np.percentile(x[:, j], qs))
            if len(edges) == 0:
                edges = np.array([0.0], dtype=np.float64)
            self.bin_edges_.append(edges)
            x_bin[:, j] = np.searchsorted(edges, x[:, j], side="right")

        rng = np.random.default_rng(self.seed)
        self.trees_: list[_HistTree] = []
        n_sub = max(1, int(n * self.subsample))
        n_col = max(1, int(m * self.colsample))

        for _ in range(self.n_estimators):
            grad = w * (pred - y)
            hess = w
            idx = rng.choice(n, size=n_sub, replace=False)
            cols = rng.choice(m, size=n_col, replace=False)
            tree = _fit_hist_tree(
                x_bin, self.bin_edges_, grad, hess, idx, cols,
                0, self.max_depth, self.min_child_weight, self.reg_lambda, self.min_gain,
            )
            self.trees_.append(tree)
            pred += self.learning_rate * _predict_hist_tree(tree, x)
        return self

    def predict(self, x: np.ndarray) -> np.ndarray:
        out = np.full(len(x), self.base_, dtype=np.float64)
        for t in self.trees_:
            out += self.learning_rate * _predict_hist_tree(t, x)
        return out


def compute_graph_svd(
    n_heroes: int,
    train_obs: dict[tuple[int, int], float],
    *,
    symmetric: bool,
    k: int = 8,
) -> tuple[np.ndarray, np.ndarray]:
    """Compute truncated SVD embeddings strictly from the training matchup graph."""
    mat = np.zeros((n_heroes, n_heroes), dtype=np.float64)
    for (a, b), val in train_obs.items():
        mat[a, b] = val
        mat[b, a] = val if symmetric else -val
    u, s, vt = np.linalg.svd(mat, full_matrices=False)
    k_eff = min(k, len(s))
    sk = np.sqrt(np.maximum(s[:k_eff], 0.0))
    gu = np.zeros((n_heroes, k), dtype=np.float64)
    gv = np.zeros((n_heroes, k), dtype=np.float64)
    gu[:, :k_eff] = u[:, :k_eff] * sk[None, :]
    gv[:, :k_eff] = vt[:k_eff, :].T * sk[None, :]
    return gu, gv


def fit_predict_gbdt_matrix(
    feats: RichFeatureBundle,
    train_obs: dict[tuple[int, int], float],
    rel_flags: dict[tuple[int, int], tuple[int, int, int]],
    rel_counter: dict[tuple[int, int], float],
    rel_synergy: dict[tuple[int, int], float],
    *,
    symmetric: bool,
    n_estimators: int = 90,
    max_depth: int = 3,
    learning_rate: float = 0.05,
    reg_lambda: float = 25.0,
    min_child_weight: float = 18.0,
    max_abs_lift: float = 0.15,
    seed: int = 123,
) -> np.ndarray:
    """Fit deterministic symmetric/antisymmetric GBDT on static features + inner-OOF graph SVD.

    Returns full N x N predicted matrix with exact symmetry/antisymmetry and 0 diagonal.
    """
    n = len(feats.hero_ids)
    if n == 0 or not train_obs:
        return np.zeros((n, n), dtype=np.float64)

    gu_full, gv_full = compute_graph_svd(n, train_obs, symmetric=symmetric, k=8)
    tr_keys = sorted(train_obs.keys())
    uniq_tr = sorted({(min(a, b), max(a, b)) for a, b in tr_keys})

    oof_gd = np.zeros(len(tr_keys), dtype=np.float64)
    oof_gc = np.zeros(len(tr_keys), dtype=np.float64)
    if len(uniq_tr) >= 3:
        rng_in = np.random.default_rng(seed)
        inner_chunks = np.array_split(rng_in.permutation(len(uniq_tr)), 3)
        key_pos = {k: i for i, k in enumerate(tr_keys)}
        for ch in inner_chunks:
            hs = {uniq_tr[i] for i in ch.tolist()}
            sub_tr = {
                k: v for k, v in train_obs.items() if (min(k[0], k[1]), max(k[0], k[1])) not in hs
            }
            gu_in, gv_in = compute_graph_svd(n, sub_tr, symmetric=symmetric, k=8)
            for a, b in tr_keys:
                if (min(a, b), max(a, b)) in hs:
                    dot = float(np.dot(gu_in[a], gv_in[b]))
                    denom = float(np.linalg.norm(gu_in[a]) * np.linalg.norm(gv_in[b])) + 1e-9
                    pos = key_pos[(a, b)]
                    oof_gd[pos] = dot
                    oof_gc[pos] = dot / denom

    tr_a = np.array([k[0] for k in tr_keys], dtype=np.int64)
    tr_b = np.array([k[1] for k in tr_keys], dtype=np.int64)
    tr_y = np.array([train_obs[k] for k in tr_keys], dtype=np.float64)
    sgn = 1.0 if symmetric else -1.0

    # Handle tiny synthetic test datasets gracefully by capping min_child_weight.
    eff_min_child = min(min_child_weight, max(1.0, len(tr_y) * 0.25))
    x_tr = build_gbdt_pair_features(
        feats,
        np.concatenate([tr_a, tr_b]),
        np.concatenate([tr_b, tr_a]),
        rel_flags,
        rel_counter,
        rel_synergy,
        gu_full,
        gv_full,
        symmetric=symmetric,
        g_dot_override=np.concatenate([oof_gd, sgn * oof_gd]),
        g_cos_override=np.concatenate([oof_gc, sgn * oof_gc]),
    )
    # Sanity-check expected graph SVD feature offsets remain consistent.
    _gd_off, _gc_off = graph_svd_feature_indices(feats.rich_x_svd.shape[1])
    assert _gd_off < _gc_off < 0

    model = PureNumpyGBDT(
        n_estimators=n_estimators,
        learning_rate=learning_rate,
        max_depth=max_depth,
        min_child_weight=eff_min_child,
        reg_lambda=reg_lambda,
        seed=seed,
    ).fit(x_tr, np.concatenate([tr_y, sgn * tr_y]))

    all_a = np.repeat(np.arange(n, dtype=np.int64), n)
    all_b = np.tile(np.arange(n, dtype=np.int64), n)
    x_ab = build_gbdt_pair_features(
        feats, all_a, all_b, rel_flags, rel_counter, rel_synergy,
        gu_full, gv_full, symmetric=symmetric,
    )
    x_ba = build_gbdt_pair_features(
        feats, all_b, all_a, rel_flags, rel_counter, rel_synergy,
        gu_full, gv_full, symmetric=symmetric,
    )
    preds = 0.5 * (model.predict(x_ab) + sgn * model.predict(x_ba))
    mat = np.clip(preds.reshape(n, n), -max_abs_lift, max_abs_lift)
    np.fill_diagonal(mat, 0.0)
    return 0.5 * (mat + mat.T) if symmetric else 0.5 * (mat - mat.T)

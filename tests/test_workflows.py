"""YAML and structural validation tests for GitHub Actions workflows (F1-S3, F5-S1)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS_DIR = REPO_ROOT / ".github" / "workflows"


def _load_workflow(filename: str) -> dict[str, Any]:
    path = WORKFLOWS_DIR / filename
    assert path.exists(), f"Missing workflow file: {path}"
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    return data


def _get_triggers(workflow: dict[str, Any]) -> dict[str, Any]:
    # PyYAML parses unquoted `on:` as boolean True per YAML 1.1 rules.
    triggers = workflow.get("on") if "on" in workflow else workflow.get(True)
    assert isinstance(triggers, dict)
    return triggers


def _all_step_runs(job: dict[str, Any]) -> str:
    return "\n".join(str(step.get("run", "")) for step in job.get("steps", []))


def test_daily_collect_workflow_removed() -> None:
    assert not (WORKFLOWS_DIR / "daily_collect.yml").exists()


def test_all_workflows_parse_with_yaml_safe_load() -> None:
    yml_files = sorted(WORKFLOWS_DIR.glob("*.yml"))
    names = {p.name for p in yml_files}
    assert {
        "ci.yml",
        "weekly_refresh.yml",
        "weekly_reference_sync.yml",
        "sync_images.yml",
        "seasonal_static_sync.yml",
        "deploy_pages.yml",
    }.issubset(names)

    for path in yml_files:
        parsed = yaml.safe_load(path.read_text(encoding="utf-8"))
        assert isinstance(parsed, dict), f"{path.name} did not parse to a mapping"
        assert "name" in parsed
        _get_triggers(parsed)
        assert isinstance(parsed.get("jobs"), dict) and parsed["jobs"]


def test_weekly_refresh_schedule_inputs_and_flags() -> None:
    wf = _load_workflow("weekly_refresh.yml")
    triggers = _get_triggers(wf)

    schedule = triggers.get("schedule")
    assert isinstance(schedule, list) and len(schedule) >= 1
    cron_expr = str(schedule[0]["cron"])
    cron_parts = cron_expr.split()
    assert len(cron_parts) == 5
    # Weekly schedule specifies a fixed day-of-week (e.g. "0" = Sunday), not daily "*".
    assert cron_parts[4] != "*"

    inputs = triggers["workflow_dispatch"]["inputs"]
    expected_inputs = {
        "ranks": "string",
        "days": "string",
        "auto_static": "boolean",
        "sync_combos": "boolean",
        "sync_matchups": "boolean",
        "matchup_ranks": "string",
        "matchup_days": "string",
        "sync_images": "boolean",
        "force_refresh": "boolean",
    }
    assert set(inputs.keys()) == set(expected_inputs.keys())
    for key, expected_type in expected_inputs.items():
        assert inputs[key]["type"] == expected_type
        assert inputs[key]["description"]

    assert inputs["matchup_ranks"]["default"] == "glory,honor,mythic"
    assert inputs["matchup_days"]["default"] == "30"

    run_script = _all_step_runs(wf["jobs"]["refresh"])
    assert "mlbb-ds discover --force --require hero_rank --verify" in run_script
    assert "mlbb-ds sync-ranks" in run_script
    assert "mlbb-ds sync-images" in run_script
    assert "mlbb-ds sync-matchups" in run_script
    assert "--ranks" in run_script
    assert "--days" in run_script
    assert "--force" in run_script
    assert "--auto-static" in run_script
    assert "--static-combos" in run_script


def test_weekly_reference_sync_has_include_builds_wiring() -> None:
    wf = _load_workflow("weekly_reference_sync.yml")
    dispatch_inputs = _get_triggers(wf)["workflow_dispatch"]["inputs"]
    assert "include_builds" in dispatch_inputs
    assert dispatch_inputs["include_builds"]["type"] == "boolean"
    assert dispatch_inputs["include_builds"]["default"] is True
    run_script = _all_step_runs(wf["jobs"]["reference-sync"])
    assert "--builds" in run_script
    assert "--no-builds" in run_script
    assert "builds_unmapped_items" in run_script


@pytest.mark.parametrize(
    ("filename", "job_id", "runs_analyze"),
    [
        ("weekly_refresh.yml", "refresh", True),
        ("weekly_reference_sync.yml", "reference-sync", False),
        ("sync_images.yml", "sync-images", False),
        ("seasonal_static_sync.yml", "seasonal-sync", True),
    ],
)
def test_data_workflows_concurrency_pipeline_and_workflow_call_outputs(
    filename: str, job_id: str, runs_analyze: bool
) -> None:
    wf = _load_workflow(filename)

    assert wf.get("concurrency") == {
        "group": "repo-data-write",
        "cancel-in-progress": False,
    }
    perms = wf.get("permissions", {})
    assert perms.get("contents") == "write"
    assert perms.get("pages") == "write"
    assert perms.get("id-token") == "write"

    job = wf["jobs"][job_id]
    run_script = _all_step_runs(job)
    assert "mlbb-ds build" in run_script
    if runs_analyze:
        assert "mlbb-ds analyze" in run_script
        assert "--matchup-days" in run_script
        assert "--cv-folds" in run_script
    else:
        assert "mlbb-ds analyze" not in run_script
    assert "mlbb-ds export-web" in run_script

    assert job.get("outputs", {}).get("data_changed") == "${{ steps.commit.outputs.changed }}"
    commit_steps = [s for s in job["steps"] if s.get("id") == "commit"]
    assert len(commit_steps) == 1
    assert "GITHUB_OUTPUT" in commit_steps[0]["run"]
    assert "changed=true" in commit_steps[0]["run"]
    assert "changed=false" in commit_steps[0]["run"]

    deploy_job = wf["jobs"].get("deploy-pages")
    assert isinstance(deploy_job, dict)
    assert deploy_job.get("needs") == job_id
    assert deploy_job.get("if") == f"${{{{ needs.{job_id}.outputs.data_changed == 'true' }}}}"
    assert deploy_job.get("uses") == "./.github/workflows/deploy_pages.yml"


def test_all_boolean_workflow_dispatch_inputs_use_native_bool_defaults() -> None:
    checked_inputs = 0
    for path in sorted(WORKFLOWS_DIR.glob("*.yml")):
        wf = _load_workflow(path.name)
        triggers = _get_triggers(wf)
        dispatch = triggers.get("workflow_dispatch")
        if not isinstance(dispatch, dict):
            continue
        inputs = dispatch.get("inputs") or {}
        for name, spec in inputs.items():
            if spec.get("type") == "boolean" and "default" in spec:
                checked_inputs += 1
                assert isinstance(spec["default"], bool), (
                    f"{path.name}: workflow_dispatch input {name!r} has non-bool "
                    f"default {spec['default']!r} ({type(spec['default']).__name__})"
                )
    assert checked_inputs >= 9


def test_weekly_reference_sync_schedule_and_inputs() -> None:
    wf = _load_workflow("weekly_reference_sync.yml")
    triggers = _get_triggers(wf)
    cron_parts = str(triggers["schedule"][0]["cron"]).split()
    assert len(cron_parts) == 5
    # Wednesday = "3"
    assert cron_parts[4] == "3"
    inputs = triggers["workflow_dispatch"]["inputs"]
    assert set(inputs.keys()) == {
        "include_third_party",
        "include_builds",
        "include_full_builds",
        "sync_icons",
        "force_refresh",
    }
    run_script = _all_step_runs(wf["jobs"]["reference-sync"])
    assert "mlbb-ds discover --force --verify" in run_script
    assert "mlbb-ds sync-reference" in run_script
    assert "--full-builds" in run_script
    assert "--no-full-builds" in run_script
    assert "GITHUB_STEP_SUMMARY" in run_script


def test_seasonal_static_sync_guards_empty_matchup_inputs() -> None:
    wf = _load_workflow("seasonal_static_sync.yml")
    steps = wf["jobs"]["seasonal-sync"]["steps"]
    matchup_steps = [s for s in steps if "mlbb-ds sync-matchups" in str(s.get("run", ""))]
    assert len(matchup_steps) == 1
    run_script = matchup_steps[0]["run"]

    assert "${{ inputs.matchup_ranks }}" in run_script
    assert "${{ inputs.matchup_days }}" in run_script
    assert ":-glory,honor,mythic}" in run_script
    assert ":-30}" in run_script
    assert '--ranks "${{ inputs.matchup_ranks }}"' not in run_script
    assert '--days "${{ inputs.matchup_days }}"' not in run_script

    analyze_steps = [s for s in steps if "mlbb-ds analyze" in str(s.get("run", ""))]
    assert len(analyze_steps) == 1
    assert analyze_steps[0].get("if") == "${{ inputs.sync_matchups == true }}"


def test_deploy_pages_workflow_triggers_permissions_and_steps() -> None:
    wf = _load_workflow("deploy_pages.yml")
    triggers = _get_triggers(wf)

    assert "push" in triggers
    assert "workflow_dispatch" in triggers
    assert "workflow_call" in triggers

    push_cfg = triggers["push"]
    assert push_cfg.get("branches") == ["main"]
    assert {
        "web/**",
        "data/web/**",
        "assets/heroes/**",
        ".github/workflows/deploy_pages.yml",
    }.issubset(set(push_cfg.get("paths", [])))

    assert wf.get("concurrency") == {
        "group": "pages",
        "cancel-in-progress": False,
    }
    assert wf.get("permissions") == {
        "contents": "read",
        "pages": "write",
        "id-token": "write",
    }

    deploy_job = wf["jobs"]["deploy"]
    assert deploy_job.get("runs-on") == "ubuntu-latest"
    env = deploy_job.get("environment")
    assert isinstance(env, dict)
    assert env.get("name") == "github-pages"
    assert env.get("url") == "${{ steps.deployment.outputs.page_url }}"

    steps = deploy_job["steps"]
    checkout_steps = [s for s in steps if str(s.get("uses", "")).startswith("actions/checkout@")]
    assert len(checkout_steps) == 1
    assert checkout_steps[0].get("with", {}).get("ref") == "${{ github.ref }}"

    node_steps = [s for s in steps if str(s.get("uses", "")).startswith("actions/setup-node@")]
    assert len(node_steps) == 1
    assert node_steps[0].get("with") == {
        "node-version": "20",
        "cache": "npm",
        "cache-dependency-path": "web/package-lock.json",
    }

    web_run_steps = [
        s for s in steps if s.get("working-directory") == "web" and "run" in s
    ]
    web_runs = "\n".join(str(s["run"]) for s in web_run_steps)
    assert "npm ci" in web_runs
    assert "npm run build" in web_runs

    uses_list = [str(s.get("uses", "")) for s in steps]
    assert "actions/configure-pages@v5" in uses_list

    upload_steps = [s for s in steps if s.get("uses") == "actions/upload-pages-artifact@v3"]
    assert len(upload_steps) == 1
    assert upload_steps[0].get("with", {}).get("path") == "web/dist"

    deploy_steps = [s for s in steps if s.get("uses") == "actions/deploy-pages@v4"]
    assert len(deploy_steps) == 1
    assert deploy_steps[0].get("id") == "deployment"


def test_ci_workflow_runs_python_and_web_checks() -> None:
    wf = _load_workflow("ci.yml")
    triggers = _get_triggers(wf)
    assert triggers.get("push", {}).get("branches") == ["main"]
    assert triggers.get("pull_request", {}).get("branches") == ["main"]

    assert wf.get("concurrency") == {
        "group": "ci-${{ github.ref }}",
        "cancel-in-progress": True,
    }

    py_job = wf["jobs"]["test"]
    py_runs = _all_step_runs(py_job)
    assert "ruff check src tests" in py_runs
    assert "pytest -v" in py_runs

    web_job = wf["jobs"]["web"]
    assert web_job.get("runs-on") == "ubuntu-latest"
    assert web_job.get("defaults", {}).get("run", {}).get("working-directory") == "web"

    node_steps = [
        s for s in web_job["steps"] if str(s.get("uses", "")).startswith("actions/setup-node@")
    ]
    assert len(node_steps) == 1
    assert node_steps[0].get("with") == {
        "node-version": "20",
        "cache": "npm",
        "cache-dependency-path": "web/package-lock.json",
    }

    web_runs = _all_step_runs(web_job)
    assert "npm ci" in web_runs
    assert "npm run typecheck" in web_runs
    assert "npm test" in web_runs
    assert "npm run build" in web_runs


import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  Flame,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { RefIcon, TalentIcon } from "../components/HeroBuildsSection";
import { loadReferenceCatalog } from "../data/loader";
import {
  EQUIP_CATEGORIES,
  EQUIP_SORTS,
  EQUIP_TIERS,
  filterAndSortEquipment,
  type EquipSort,
} from "../engine/equipmentFilter";
import type {
  ArmorySection,
  ReferenceCatalogBundle,
  ReferenceItem,
} from "../data/types";

interface ArmoryViewProps {
  section: ArmorySection;
  dataBasePath: string;
  appBasePath: string;
  onSelectSection: (section: ArmorySection) => void;
  onOpenBuildLab: () => void;
}

export function ArmoryView({
  section,
  dataBasePath,
  appBasePath,
  onSelectSection,
  onOpenBuildLab,
}: ArmoryViewProps) {
  const [catalog, setCatalog] = useState<ReferenceCatalogBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [itemQuery, setItemQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [tier, setTier] = useState<string>("completed");
  const [sortBy, setSortBy] = useState<EquipSort>("popular");
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loadReferenceCatalog(dataBasePath)
      .then((loaded) => {
        if (!cancelled) {
          setCatalog(loaded);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load armory catalog");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dataBasePath, retryTick]);

  const itemById = useMemo(() => {
    const map = new Map<number, ReferenceItem>();
    for (const it of catalog?.items ?? []) {
      map.set(it.id, it);
    }
    return map;
  }, [catalog]);

  const filteredItems = useMemo(() => {
    if (!catalog) return [];
    return filterAndSortEquipment(catalog.items, {
      query: itemQuery,
      category,
      tier,
      sortBy,
    });
  }, [catalog, itemQuery, category, tier, sortBy]);

  const selectedItem =
    selectedItemId !== null ? itemById.get(selectedItemId) ?? null : null;

  const groupedTalents = useMemo(() => {
    const tiers: Record<number, NonNullable<ReferenceCatalogBundle["talents"]>> = {
      1: [],
      2: [],
      3: [],
    };
    for (const t of catalog?.talents ?? []) {
      if (t.tier >= 1 && t.tier <= 3) {
        tiers[t.tier].push(t);
      }
    }
    return tiers;
  }, [catalog]);

  const sectionTabs: ReadonlyArray<{
    id: ArmorySection;
    label: string;
    href: string;
    count?: number;
  }> = [
    {
      id: "items",
      label: "Items",
      href: `${appBasePath}armory/items/`,
      count: catalog?.items.length,
    },
    {
      id: "spells",
      label: "Spells",
      href: `${appBasePath}armory/spells/`,
      count: catalog?.spells.length,
    },
    {
      id: "emblems",
      label: "Emblems",
      href: `${appBasePath}armory/emblems/`,
      count: catalog ? catalog.emblems.length + catalog.talents.length : undefined,
    },
  ];

  const heading =
    section === "items"
      ? "MLBB Equipment Catalog"
      : section === "spells"
        ? "MLBB Battle Spells"
        : "MLBB Emblems & Talents";

  return (
    <div className="space-y-3">
      {/* Header & Sub-Navigation */}
      <section className="space-y-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#F8FAFC]">
              {heading}
            </h1>
            {catalog?.latest_patch_title && (
              <p className="text-[11px] text-[#94A3B8]">
                Official Moonton + MLBB Wiki (Fandom) · Baseline:{" "}
                <span className="text-[#CBD5E1]">{catalog.latest_patch_title}</span>
              </p>
            )}
          </div>
          <a
            href={`${appBasePath}build/`}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onOpenBuildLab();
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-3 text-xs font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Build Lab</span>
          </a>
        </div>

        <nav
          aria-label="Armory sections"
          className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-1"
        >
          {sectionTabs.map((tab) => {
            const active = section === tab.id;
            return (
              <a
                key={tab.id}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onSelectSection(tab.id);
                }}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#1B2438] text-[#FBBF24] border border-[#2A3650]"
                    : "text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="hidden sm:inline font-mono-nums text-[10px] text-[#94A3B8]">
                    ({tab.count})
                  </span>
                )}
              </a>
            );
          })}
        </nav>
      </section>

      {loading && (
        <div
          aria-busy="true"
          aria-label="Loading armory catalog"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-[#131A2A]" />
          ))}
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FB7185]/40 bg-[#881337]/20 p-3 text-xs text-[#FDA4AF]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Failed to load Armory catalog: {error}</span>
          </span>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#38BDF8] bg-[#131A2A] px-3 font-semibold text-[#38BDF8]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* ITEMS TAB */}
      {!loading && !error && catalog && section === "items" && (
        <section aria-label="Equipment catalog" className="space-y-3">
          <div className="space-y-2 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5 sm:p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_140px_164px]">
              <div className="relative min-w-0">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={itemQuery}
                  onChange={(e) => setItemQuery(e.target.value)}
                  placeholder="Search item, stat, or passive..."
                  aria-label="Search equipment"
                  className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] pl-9 pr-3 text-sm text-[#F8FAFC] placeholder-[#94A3B8]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:contents">
                <select
                  aria-label="Filter equipment tier"
                  value={tier}
                  onChange={(e) => setTier(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs sm:text-sm font-medium text-[#F8FAFC]"
                >
                  {EQUIP_TIERS.map((t) => (
                    <option key={t} value={t}>
                      {t === "all" ? "All Tiers" : t.charAt(0).toUpperCase() + t.slice(1)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort equipment"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as EquipSort)}
                  className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs sm:text-sm font-medium text-[#F8FAFC]"
                >
                  {EQUIP_SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              role="group"
              aria-label="Filter equipment category"
              className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
            >
              {EQUIP_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategory(cat)}
                    className={`min-h-[44px] shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                        : "border-[#2A3650] bg-[#0B0F19] text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {cat === "all" ? "All" : cat}
                  </button>
                );
              })}
            </div>

            <div className="text-[11px] text-[#94A3B8]">
              Showing <strong className="text-[#F8FAFC]">{filteredItems.length}</strong> /{" "}
              {catalog.items.length} items
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-[#2A3650] bg-[#131A2A] p-6 text-center text-sm text-[#94A3B8]">
              No equipment matches your filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedItemId(item.id)}
                  className="flex min-h-[76px] w-full items-start gap-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5 text-left transition-colors hover:border-[#38BDF8] hover:bg-[#1B2438]"
                >
                  <RefIcon
                    localPath={item.icon}
                    iconUrl={item.icon_url}
                    alt={item.name}
                    appBasePath={appBasePath}
                    className="h-11 w-11"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-sm font-bold text-[#F8FAFC]">
                        {item.name}
                      </span>
                      {item.gold !== null && (
                        <span className="shrink-0 font-mono-nums text-xs font-semibold text-[#FBBF24]">
                          {item.gold.toLocaleString("en-US")}g
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#94A3B8]">
                      <span className="rounded border border-[#2A3650] bg-[#0B0F19] px-1.5 py-0.5 font-medium text-[#CBD5E1]">
                        {item.cat}
                      </span>
                      <span className="capitalize">{item.tier}</span>
                      {item.popular_rank != null && (
                        <span className="rounded border border-[#34D399]/40 bg-[#064E3B]/35 px-1.5 py-0.5 font-mono-nums font-semibold text-[#34D399]">
                          #{item.popular_rank}
                          {(item.hero_count ?? 0) > 0 && (
                            <span className="hidden sm:inline"> · {item.hero_count}h</span>
                          )}
                        </span>
                      )}
                    </div>
                    {item.stats && (
                      <p className="truncate font-mono-nums text-[10px] text-[#38BDF8]">
                        {item.stats.split(/\r?\n/).join(" · ")}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Item Detail & Recipe Dialog */}
          <Dialog.Root
            open={selectedItem !== null}
            onOpenChange={(open) => {
              if (!open) setSelectedItemId(null);
            }}
          >
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px]" />
              <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-[#2A3650] bg-[#131A2A] p-4 text-[#F8FAFC] shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[min(520px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border">
                {selectedItem && (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <RefIcon
                          localPath={selectedItem.icon}
                          iconUrl={selectedItem.icon_url}
                          alt={selectedItem.name}
                          appBasePath={appBasePath}
                          className="h-12 w-12"
                        />
                        <div className="min-w-0">
                          <Dialog.Title className="truncate text-base font-bold text-[#F8FAFC]">
                            {selectedItem.name}
                          </Dialog.Title>
                          <Dialog.Description className="text-xs text-[#94A3B8]">
                            {selectedItem.cat} · {selectedItem.tier}
                            {selectedItem.gold !== null && (
                              <span className="ml-1.5 font-mono-nums font-semibold text-[#FBBF24]">
                                {selectedItem.gold.toLocaleString("en-US")}g
                              </span>
                            )}
                            {selectedItem.popular_rank != null && (
                              <span className="ml-1.5 font-mono-nums text-[#34D399]">
                                · Popular #{selectedItem.popular_rank}
                                {(selectedItem.hero_count ?? 0) > 0
                                  ? ` (${selectedItem.hero_count} heroes)`
                                  : ""}
                              </span>
                            )}
                          </Dialog.Description>
                        </div>
                      </div>
                      <Dialog.Close asChild>
                        <button
                          type="button"
                          aria-label="Close item details"
                          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#2A3650] bg-[#1B2438] text-[#94A3B8] hover:text-[#F8FAFC]"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </Dialog.Close>
                    </div>

                    {selectedItem.stats && (
                      <div className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3">
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
                          Stats
                        </div>
                        <p className="whitespace-pre-line font-mono-nums text-xs leading-relaxed text-[#38BDF8]">
                          {selectedItem.stats}
                        </p>
                      </div>
                    )}

                    {selectedItem.passive && (
                      <div className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3">
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
                          Unique Passives / Active
                        </div>
                        <p className="whitespace-pre-line text-xs leading-relaxed text-[#CBD5E1]">
                          {selectedItem.passive}
                        </p>
                      </div>
                    )}

                    {selectedItem.built_from.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#94A3B8]">
                          Built From
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedItem.built_from.map((cid) => {
                            const comp = itemById.get(cid);
                            if (!comp) return null;
                            return (
                              <button
                                key={cid}
                                type="button"
                                onClick={() => setSelectedItemId(cid)}
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2 text-xs text-[#F8FAFC] hover:border-[#38BDF8]"
                              >
                                <RefIcon
                                  localPath={comp.icon}
                                  iconUrl={comp.icon_url}
                                  alt={comp.name}
                                  appBasePath={appBasePath}
                                  className="h-6 w-6"
                                />
                                <span>{comp.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectedItem.builds_into.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#94A3B8]">
                          Builds Into
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedItem.builds_into.map((tid) => {
                            const target = itemById.get(tid);
                            if (!target) return null;
                            return (
                              <button
                                key={tid}
                                type="button"
                                onClick={() => setSelectedItemId(tid)}
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2 text-xs text-[#F8FAFC] hover:border-[#38BDF8]"
                              >
                                <RefIcon
                                  localPath={target.icon}
                                  iconUrl={target.icon_url}
                                  alt={target.name}
                                  appBasePath={appBasePath}
                                  className="h-6 w-6"
                                />
                                <span>{target.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </section>
      )}

      {/* SPELLS TAB */}
      {!loading && !error && catalog && section === "spells" && (
        <section aria-label="Battle spells catalog" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {catalog.spells.map((spell) => (
            <article
              key={spell.id}
              className="flex items-start gap-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3"
            >
              <RefIcon
                localPath={spell.icon}
                iconUrl={spell.icon_url}
                alt={spell.name}
                appBasePath={appBasePath}
                className="h-12 w-12 rounded-full"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#F8FAFC]">
                    <Flame className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                    <span>{spell.name}</span>
                  </h2>
                  <div className="flex items-center gap-1.5 font-mono-nums text-[11px]">
                    {spell.cd !== null && (
                      <span className="rounded border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2 py-0.5 font-semibold text-[#38BDF8]">
                        CD {spell.cd}s
                      </span>
                    )}
                    {spell.unlock_level !== null && (
                      <span className="rounded border border-[#2A3650] bg-[#0B0F19] px-1.5 py-0.5 text-[#94A3B8]">
                        Lv.{spell.unlock_level}
                      </span>
                    )}
                  </div>
                </div>
                <p className="whitespace-pre-line text-xs leading-relaxed text-[#CBD5E1]">
                  {spell.desc}
                </p>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* EMBLEMS & TALENTS TAB */}
      {!loading && !error && catalog && section === "emblems" && (
        <section aria-label="Emblems and talents catalog" className="space-y-4">
          <div className="space-y-2">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#FBBF24]">
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Core Emblems (Level 60) — {catalog.emblems.length}</span>
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.emblems.map((em) => (
                <article
                  key={em.id}
                  className="flex items-start gap-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3"
                >
                  <RefIcon
                    localPath={em.icon}
                    iconUrl={em.icon_url}
                    alt={em.name}
                    appBasePath={appBasePath}
                    className="h-11 w-11 rounded-full"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#F8FAFC]">{em.name}</h3>
                      <span className="font-mono-nums text-[10px] text-[#94A3B8]">
                        Lv.{em.level}
                      </span>
                    </div>
                    <p className="whitespace-pre-line font-mono-nums text-[11px] leading-relaxed text-[#38BDF8]">
                      {em.attr}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>

          {([1, 2, 3] as const).map((tierNum) => {
            const list = groupedTalents[tierNum] ?? [];
            const title =
              tierNum === 1
                ? "Tier 1 — Standard Talents"
                : tierNum === 2
                  ? "Tier 2 — Standard Talents"
                  : "Tier 3 — Core Talents";
            return (
              <div key={tierNum} className="space-y-2">
                <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#CBD5E1]">
                  <Sparkles className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
                  <span>
                    {title} ({list.length})
                  </span>
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((t) => (
                    <article
                      key={t.id}
                      className="flex items-start gap-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3"
                    >
                      <TalentIcon
                        iconUrl={t.icon_url}
                        name={t.name}
                        tier={t.tier}
                        sizeClass="h-9 w-9"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <h3 className="text-xs font-bold text-[#F8FAFC]">{t.name}</h3>
                          <span className="text-[10px] text-[#94A3B8]">{t.origin}</span>
                        </div>
                        <p className="text-[11px] leading-snug text-[#CBD5E1]">{t.desc}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

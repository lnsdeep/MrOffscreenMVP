"""Central configuration, official domain constants, and path layout."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

OFFICIAL_SITE_ORIGIN = "https://www.mobilelegends.com"
OFFICIAL_RANK_URL = f"{OFFICIAL_SITE_ORIGIN}/rank"
OFFICIAL_HERO_URL = f"{OFFICIAL_SITE_ORIGIN}/hero"
OFFICIAL_HERO_DETAIL_URL = f"{OFFICIAL_SITE_ORIGIN}/hero/detail?heroid=1"
OFFICIAL_GMS_HOST = "https://api.gms.moontontech.com"
OFFICIAL_BASEV4_URL = f"{OFFICIAL_GMS_HOST}/api/act/basev4"
DEFAULT_APP_ID = "2669606"
DEFAULT_ACT_ID = "2669607"
FANDOM_API_URL = "https://mobile-legends.fandom.com/api.php"
FANDOM_USER_AGENT = "MrOffscreenMVP-Bot/1.0 (https://github.com/lnsdeep/MrOffscreenMVP)"
FANDOM_REFERENCE_PAGES: dict[str, str] = {
    "equipment_lua": "Module:Equipment/data",
    "battle_spells": "Battle spells",
    "emblems": "Emblems",
}
MLBBCORE_SITE_URL = "https://mlbbcore.com"
MLBBCORE_BUILDS_URL = f"{MLBBCORE_SITE_URL}/assets/data/gms-site/builds.json"
MLBBCORE_USER_AGENT = "MrOffscreenMVP-Bot/1.0 (+https://github.com/lnsdeep/MrOffscreenMVP)"
MLBBHUB_SITE_URL = "https://mlbbhub.com"
MLBBHUB_HERO_URL_TEMPLATE = f"{MLBBHUB_SITE_URL}/heroes/{{slug}}"
MLBBHUB_USER_AGENT = "MrOffscreenMVP-Bot/1.0 (+https://github.com/lnsdeep/MrOffscreenMVP)"

# Fallback rank brackets (live values are dynamically discovered from Moonton CMS).
RANK_TIERS: dict[str, int] = {
    "all": 101,
    "epic": 5,
    "legend": 6,
    "mythic": 7,
    "honor": 8,
    "glory": 9,
}

# Fallback sliding day windows (live values are dynamically discovered from Moonton CMS).
TIMEFRAME_DAYS: tuple[int, ...] = (1, 3, 7, 15, 30)

# Canonical lane names mapped from common official road_sort / lane labels or IDs.
LANE_ALIASES: dict[str, str] = {
    "1": "exp",
    "exp": "exp",
    "exp lane": "exp",
    "2": "mid",
    "mid": "mid",
    "mid lane": "mid",
    "3": "roam",
    "roam": "roam",
    "roaming": "roam",
    "4": "jungle",
    "jungle": "jungle",
    "jungling": "jungle",
    "5": "gold",
    "gold": "gold",
    "gold lane": "gold",
}

DEFAULT_BROWSER_HEADERS: dict[str, str] = {
    "User-Agent": (
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/129.0.0.0 Mobile Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Content-Type": "application/json;charset=UTF-8",
    "Origin": OFFICIAL_SITE_ORIGIN,
    "Referer": f"{OFFICIAL_SITE_ORIGIN}/",
}


@dataclass(frozen=True, slots=True)
class PacingConfig:
    """Rate-limiting, backoff, and circuit-breaker settings to avoid server load spikes."""

    max_concurrency: int = 2
    min_delay_sec: float = 0.6
    max_delay_sec: float = 1.6
    batch_pause_sec: float = 2.0
    timeout_sec: float = 20.0
    max_retries: int = 3
    backoff_base_sec: float = 2.0
    circuit_breaker_threshold: int = 3
    rate_limit_cooldown_sec: float = 30.0


@dataclass(frozen=True, slots=True)
class ProjectPaths:
    """Resolved directory and file paths rooted at the repository directory."""

    root: Path = field(default_factory=lambda: Path.cwd())

    @property
    def cache_dir(self) -> Path:
        return self.root / ".cache"

    @property
    def endpoints_cache_file(self) -> Path:
        return self.cache_dir / "endpoints.json"

    @property
    def endpoints_override_file(self) -> Path:
        return self.root / "config" / "endpoints.override.json"

    @property
    def raw_dir(self) -> Path:
        return self.root / "data" / "raw"

    @property
    def raw_static_dir(self) -> Path:
        return self.raw_dir / "static"

    @property
    def raw_reference_dir(self) -> Path:
        return self.raw_static_dir / "reference"

    @property
    def reference_manifest_file(self) -> Path:
        return self.raw_reference_dir / "sync_manifest.json"

    @property
    def raw_daily_dir(self) -> Path:
        return self.raw_dir / "daily"

    @property
    def raw_matchups_dir(self) -> Path:
        return self.raw_dir / "matchups"

    @property
    def image_manifest_file(self) -> Path:
        return self.raw_static_dir / "image_manifest.json"

    @property
    def processed_dir(self) -> Path:
        return self.root / "data" / "processed"

    @property
    def processed_meta_file(self) -> Path:
        return self.processed_dir / "meta.json"

    @property
    def reference_freshness_file(self) -> Path:
        return self.processed_dir / "reference_freshness.json"

    @property
    def analytics_dir(self) -> Path:
        return self.root / "data" / "analytics"

    @property
    def web_dir(self) -> Path:
        return self.root / "data" / "web"

    @property
    def staging_dir(self) -> Path:
        return self.processed_dir / ".staging"

    @property
    def assets_heroes_dir(self) -> Path:
        return self.root / "assets" / "heroes"

    @property
    def assets_reference_dir(self) -> Path:
        return self.root / "assets" / "reference"

    def ensure_base_dirs(self) -> None:
        """Create standard directories required by Phase 1, Phase 2, and Web Export."""
        for path in (
            self.cache_dir,
            self.raw_static_dir,
            self.raw_reference_dir,
            self.raw_daily_dir,
            self.raw_matchups_dir,
            self.processed_dir,
            self.analytics_dir,
            self.web_dir,
            self.assets_heroes_dir,
            self.assets_reference_dir,
        ):
            path.mkdir(parents=True, exist_ok=True)

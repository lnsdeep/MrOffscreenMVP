"""Scraper subpackage for official endpoint discovery and polite data collection."""

from mlbb_ds.scraper.client import CircuitBreakerOpenError, EndpointStaleError, PoliteGmsClient
from mlbb_ds.scraper.collectors import MatchupCollector, RankTableCollector, StaticCollector
from mlbb_ds.scraper.discovery import EndpointDiscovery

__all__ = [
    "CircuitBreakerOpenError",
    "EndpointDiscovery",
    "EndpointStaleError",
    "MatchupCollector",
    "PoliteGmsClient",
    "RankTableCollector",
    "StaticCollector",
]

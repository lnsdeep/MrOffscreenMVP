"""Forward-compatible Pydantic models and GMS payload unwrapping helpers."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class FlexibleModel(BaseModel):
    """Base schema preserving unknown upstream fields for forward compatibility."""

    model_config = ConfigDict(extra="allow")


class EndpointSpec(FlexibleModel):
    """Definition of a single official Moonton GMS endpoint."""

    url: str
    method: str = "POST"
    headers: dict[str, str] = Field(default_factory=dict)
    payload_template: dict[str, Any] = Field(default_factory=dict)
    description: str = ""


class EndpointRegistry(FlexibleModel):
    """Persisted registry of discovered official GMS endpoints."""

    discovered_at: str
    source: str
    endpoints: dict[str, EndpointSpec] = Field(default_factory=dict)


class GmsResponse(FlexibleModel):
    """Top-level response envelope returned by Moonton GMS endpoints."""

    code: int | None = None
    message: str | None = None
    data: dict[str, Any] | list[Any] | None = None


class CheckpointState(FlexibleModel):
    """Resumable unit-of-work checkpoint stored inside a snapshot directory."""

    snapshot_date: str
    kind: str
    completed_keys: list[str] = Field(default_factory=list)
    failed_keys: dict[str, str] = Field(default_factory=dict)
    updated_at: str = ""


def unwrap_gms_record(record: dict[str, Any]) -> dict[str, Any]:
    """Flatten GMS records that wrap attributes inside a nested ``data`` dict."""
    inner = record.get("data")
    if isinstance(inner, dict):
        merged = {k: v for k, v in record.items() if k != "data"}
        merged.update(inner)
        return merged
    return dict(record)


def extract_records(payload: dict[str, Any]) -> tuple[list[dict[str, Any]], int | None]:
    """Extract normalized record dicts and optional total count from a GMS response."""
    data = payload.get("data")
    if isinstance(data, list):
        records = [unwrap_gms_record(item) for item in data if isinstance(item, dict)]
        return records, len(records)

    if isinstance(data, dict):
        raw_records = data.get("records")
        if not isinstance(raw_records, list):
            raw_records = data.get("list")
        if not isinstance(raw_records, list):
            raw_records = data.get("items")
        if isinstance(raw_records, list):
            records = [unwrap_gms_record(item) for item in raw_records if isinstance(item, dict)]
            total_val = data.get("total")
            total = int(total_val) if isinstance(total_val, (int, float)) else None
            return records, total
        return [unwrap_gms_record(data)], 1

    return [], None

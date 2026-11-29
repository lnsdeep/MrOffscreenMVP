"""YAML and structural validation tests for GitHub Actions workflows (F1-S3)."""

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
        "sync_images.yml",
        "seasonal_static_sync.yml",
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
    assert inputs["matchup_days"]["default"] == "7,30"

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


@pytest.mark.parametrize(
    ("filename", "job_id"),
    [
        ("weekly_refresh.yml", "refresh"),
        ("sync_images.yml", "sync-images"),
        ("seasonal_static_sync.yml", "seasonal-sync"),
    ],
)
def test_data_workflows_concurrency_pipeline_and_workflow_call_outputs(
    filename: str, job_id: str
) -> None:
    wf = _load_workflow(filename)

    assert wf.get("concurrency") == {
        "group": "repo-data-write",
        "cancel-in-progress": False,
    }
    assert wf.get("permissions", {}).get("contents") == "write"

    job = wf["jobs"][job_id]
    run_script = _all_step_runs(job)
    assert "mlbb-ds build" in run_script
    assert "mlbb-ds analyze" in run_script
    assert "mlbb-ds export-web" in run_script

    assert job.get("outputs", {}).get("data_changed") == "${{ steps.commit.outputs.changed }}"
    commit_steps = [s for s in job["steps"] if s.get("id") == "commit"]
    assert len(commit_steps) == 1
    assert "GITHUB_OUTPUT" in commit_steps[0]["run"]
    assert "changed=true" in commit_steps[0]["run"]
    assert "changed=false" in commit_steps[0]["run"]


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


def test_seasonal_static_sync_guards_empty_matchup_inputs() -> None:
    wf = _load_workflow("seasonal_static_sync.yml")
    steps = wf["jobs"]["seasonal-sync"]["steps"]
    matchup_steps = [s for s in steps if "mlbb-ds sync-matchups" in str(s.get("run", ""))]
    assert len(matchup_steps) == 1
    run_script = matchup_steps[0]["run"]

    assert "${{ inputs.matchup_ranks }}" in run_script
    assert "${{ inputs.matchup_days }}" in run_script
    assert ":-glory,honor,mythic}" in run_script
    assert ":-7,30}" in run_script
    assert '--ranks "${{ inputs.matchup_ranks }}"' not in run_script
    assert '--days "${{ inputs.matchup_days }}"' not in run_script


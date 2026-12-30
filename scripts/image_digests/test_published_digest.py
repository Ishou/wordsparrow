"""Unit tests for the choice between a digest already published and a new build."""
from __future__ import annotations

import io
import json
import sys
import zipfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))

import published_digest as published  # noqa: E402

DIGEST = "sha256:" + "a" * 64
NAME = "image-src-game-" + "f" * 32
RUN = {
    "id": 7,
    "event": "push",
    "head_branch": "main",
    "path": ".github/workflows/build-and-push-image.yml",
    "head_repository": {"id": 1},
    "status": "completed",
    "conclusion": "success",
    "head_sha": "c0ffee",
}


def github(runs: list[dict], relation: str = "ahead", text: str = DIGEST, **artifact):
    """What the API answers when each of `runs` has left one artifact."""

    def archive() -> bytes:
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w") as files:
            files.writestr("digest.txt", text)
        return out.getvalue()

    listed = [{"id": 100 + r["id"], "name": NAME, "expired": False, "workflow_run": {"id": r["id"]}, **artifact} for r in runs]
    answers = {
        "repos/o/r": {"id": 1},
        f"repos/o/r/actions/artifacts?name={NAME}&per_page=20": {"artifacts": listed},
        **{f"repos/o/r/actions/runs/{r['id']}": r for r in runs},
        **{f"repos/o/r/compare/{r['head_sha']}...head?per_page=1": {"status": relation} for r in runs},
        **{f"repos/o/r/actions/artifacts/{a['id']}/zip": archive() for a in listed},
    }

    def api(path: str) -> bytes:
        answer = answers[path]
        return answer if isinstance(answer, bytes) else json.dumps(answer).encode()

    return api


def found(api) -> tuple[str | None, list[str]]:
    said: list[str] = []
    return published.find(api, "o/r", NAME, "head", said.append), said


@pytest.mark.parametrize("relation", ["ahead", "identical"])
def test_a_digest_published_by_main_is_taken(relation: str):
    assert found(github([RUN], relation)) == (DIGEST, [])


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ({"event": "pull_request"}, "not from a push"),
        ({"event": "workflow_dispatch"}, "not from a push"),
        ({"head_branch": "feat/x"}, "not from main"),
        ({"path": ".github/workflows/other.yml"}, "not from the build workflow"),
        ({"head_repository": {"id": 2}}, "not from this repository"),
        ({"head_repository": None}, "not from this repository"),
        ({"conclusion": "failure"}, "not a finished, successful run"),
        ({"status": "in_progress", "conclusion": None}, "not a finished, successful run"),
    ],
)
def test_a_run_that_main_did_not_do_is_left_aside(change: dict, reason: str):
    assert found(github([RUN | change])) == (None, [f"Run 7 left aside: {reason}."])


@pytest.mark.parametrize("relation", ["behind", "diverged", "?"])
def test_a_tag_called_main_on_another_commit_is_left_aside(relation: str):
    assert found(github([RUN], relation)) == (None, ["Run 7 left aside: not from a commit of main."])


def test_a_run_left_aside_does_not_hide_a_good_one():
    bad = RUN | {"id": 8, "event": "pull_request"}
    assert found(github([bad, RUN]))[0] == DIGEST


def test_an_expired_artifact_or_one_of_another_name_is_left_aside():
    assert found(github([RUN], expired=True))[0] is None
    assert found(github([RUN], name=NAME + "0"))[0] is None
    assert found(github([]))[0] is None


@pytest.mark.parametrize("text", ["", "latest", DIGEST + "\n", DIGEST[:-1], f"{DIGEST} {DIGEST}"])
def test_anything_but_a_digest_is_refused(text: str):
    with pytest.raises(ValueError):
        found(github([RUN], text=text))


def test_whatever_goes_wrong_means_a_build(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    monkeypatch.setenv("GITHUB_SHA", "head")
    monkeypatch.setattr(published, "gh", github([RUN], text="latest"))
    assert published.main(NAME) is None
    monkeypatch.setattr(published, "gh", lambda path: b"not json")
    assert published.main(NAME) is None
    monkeypatch.setattr(published, "gh", github([RUN]))
    assert published.main(NAME) == DIGEST

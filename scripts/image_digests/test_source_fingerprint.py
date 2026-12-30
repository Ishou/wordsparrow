"""Unit tests for the fingerprint that lets a build reuse a published image."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))

import source_fingerprint as source  # noqa: E402

WORKFLOW = """jobs:
  build:
    steps:
      - name: Checkout
        uses: checkout

      - name: Metadata
        id: meta
        with: {labels: a}

      - name: Build
        id: build
        with: {platforms: linux/amd64}

      - name: Summary
        run: echo
"""

DOCKERFILE = """FROM jdk@sha256:aaa AS build
COPY gradlew settings.gradle.kts ./
COPY gradle ./gradle
COPY game/api/src/ game/api/src
FROM jre@sha256:bbb
COPY --from=build /workspace/game-api-*-all.jar /app/game-api.jar
ADD --chmod=0644 \\
    --checksum=sha256:ccc \\
    https://example.org/agent.jar \\
    /app/otel.jar
"""


def test_only_what_comes_from_the_repository_is_listed():
    assert source.copied_paths(DOCKERFILE) == ["gradlew", "settings.gradle.kts", "gradle", "game/api/src"]


@pytest.mark.parametrize("line", ["COPY game/*/src ./", 'COPY ["a b", "./"]', "COPY $DIR ./", "COPY a #b ./", "ONBUILD COPY a b ./"])
def test_a_copy_that_cannot_be_read_is_refused(line: str):
    with pytest.raises(ValueError):
        source.copied_paths(line)


@pytest.mark.parametrize("text", ["COPY a \\ \t\n  b ./", "COPY a \\\n#note\n  b ./", "COPY a \\\n\n  b ./", "# note \\\nCOPY a b ./"])
def test_a_line_goes_on_as_docker_reads_it(text: str):
    assert source.copied_paths(text) == ["a", "b"]


@pytest.mark.parametrize(
    "line", ["RUN --mount=type=bind,target=/src make", "RUN --mount=target=/src make", "RUN --mount=type=cache,target=/c \\\n --mount=type=bind,source=game,target=/s make"]
)
def test_a_mount_from_the_repository_is_refused(line: str):
    with pytest.raises(ValueError):
        source.copied_paths(line)


def test_a_mount_from_elsewhere_is_not_a_source():
    assert source.copied_paths("RUN --mount=type=cache,target=/c --mount=type=bind,from=build,target=/s make") == []


@pytest.fixture
def repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.chdir(tmp_path)

    def commit(files: dict[str, str], month: str = "2026-12") -> str:
        for name, text in files.items():
            path = tmp_path / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)
        git = ["git", "-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false"]
        subprocess.run([*git, "add", "-A"], check=True)
        subprocess.run([*git, "commit", "-qm", "x"], check=True)
        return source.main("Dockerfile", month)

    subprocess.run(["git", "init", "-q"], check=True)
    commit.first = commit(
        {
            "Dockerfile": DOCKERFILE,
            source.WORKFLOW: WORKFLOW,
            "gradlew": "",
            "settings.gradle.kts": "s",
            "gradle/w": "1",
            "game/api/src/main/A.kt": "a",
            "game/api/src/test/T.kt": "t",
        }
    )
    return commit


@pytest.mark.parametrize(
    "files",
    [{"grid/api/src/main/G.kt": "g"}, {"game/api/openapi.yaml": "o"}, {"game/api/src/test/T.kt": "other"}, {source.WORKFLOW: WORKFLOW.replace("echo", "ls")}],
)
def test_a_change_the_image_does_not_hold_keeps_it(repo, files):
    assert repo(files) == repo.first


@pytest.mark.parametrize(
    "files",
    [
        {"game/api/src/main/A.kt": "b"},
        {"game/api/src/main/B.kt": "a"},
        {"gradle/w": "2"},
        {source.WORKFLOW: WORKFLOW.replace("amd64", "arm64")},
        {source.WORKFLOW: WORKFLOW.replace("labels: a", "labels: b")},
        {"Dockerfile": DOCKERFILE.replace("bbb", "ddd")},
    ],
)
def test_a_change_the_image_holds_makes_another(repo, files):
    assert repo(files) != repo.first


def test_going_back_gives_the_first_one_again(repo):
    repo({"game/api/src/main/A.kt": "b"})
    assert repo({"game/api/src/main/A.kt": "a"}) == repo.first


def test_a_new_month_makes_another(repo):
    assert repo({"README.md": "r"}, month="2027-01") != repo.first


@pytest.mark.parametrize("files", [{".dockerignore": "x"}, {"Dockerfile.dockerignore": "x"}, {source.WORKFLOW: "jobs:"}])
def test_what_would_make_the_fingerprint_wrong_is_refused(repo, files):
    with pytest.raises(ValueError):
        repo(files)

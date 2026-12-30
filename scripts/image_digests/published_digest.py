"""Print the digest an earlier build of main published for a fingerprint, or nothing: then the image is built."""
from __future__ import annotations

import io
import json
import os
import re
import subprocess
import sys
import zipfile
from collections.abc import Callable

WORKFLOW = ".github/workflows/build-and-push-image.yml"
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
Api = Callable[[str], bytes]


def refusal(run: dict, repository_id: int, relation: str) -> str | None:
    """Why what `run` left cannot be trusted. `relation` is that of the present commit of main to the one of the run."""
    checks = {
        "not from a push": run.get("event") == "push",
        "not from main": run.get("head_branch") == "main",
        "not from the build workflow": run.get("path") == WORKFLOW,
        "not from this repository": (run.get("head_repository") or {}).get("id") == repository_id,
        "not a finished, successful run": run.get("status") == "completed" and run.get("conclusion") == "success",
        # A tag called main shows the same branch name, with the workflow of whatever commit it is on.
        "not from a commit of main": relation in ("ahead", "identical"),
    }
    return next((reason for reason, held in checks.items() if not held), None)


def digest_of(archive: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(archive)) as files:
        text = files.read("digest.txt").decode()
    if not DIGEST.fullmatch(text):
        raise ValueError("no digest in the artifact")
    return text


def find(api: Api, repository: str, name: str, head: str, say: Callable[[str], None]) -> str | None:
    base = f"repos/{repository}"
    repository_id = json.loads(api(base))["id"]
    for artifact in json.loads(api(f"{base}/actions/artifacts?name={name}&per_page=20"))["artifacts"]:
        if artifact["name"] != name or artifact["expired"]:
            continue
        run = json.loads(api(f"{base}/actions/runs/{artifact['workflow_run']['id']}"))
        relation = json.loads(api(f"{base}/compare/{run['head_sha']}...{head}?per_page=1"))["status"]
        reason = refusal(run, repository_id, relation)
        if reason is None:
            return digest_of(api(f"{base}/actions/artifacts/{artifact['id']}/zip"))
        say(f"Run {run['id']} left aside: {reason}.")
    return None


def gh(path: str) -> bytes:
    return subprocess.run(["gh", "api", path], check=True, capture_output=True, timeout=30).stdout


def main(name: str) -> str | None:
    def say(text: str) -> None:
        print(text, file=sys.stderr)

    try:
        return find(gh, os.environ["GITHUB_REPOSITORY"], name, os.environ["GITHUB_SHA"], say)
    except Exception as cause:  # noqa: BLE001 - whatever is unclear means a build
        say(f"No answer to trust ({type(cause).__name__}).")
        return None


if __name__ == "__main__":
    print(main(sys.argv[1]) or "", end="")

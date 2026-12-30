"""Print a fingerprint of what makes an image: what its Dockerfile copies, how the workflow builds it, and the month."""
from __future__ import annotations

import hashlib
import re
import subprocess
import sys

TEST_SOURCES = "/src/test/"
WORKFLOW = ".github/workflows/build-and-push-image.yml"
# The steps that set the options and the labels of an image.
BUILD_STEPS = ("meta", "build")


def copied_paths(dockerfile: str) -> list[str]:
    """Sources of every COPY taken from the build context, in order, without repeats."""
    paths: dict[str, None] = {}
    # Comments and blank lines do not end a line that goes on.
    text = re.sub(r"(?m)^[ \t]*(#.*)?\n", "", dockerfile)
    for line in re.sub(r"\\[ \t]*\n", " ", text).splitlines():
        words = line.split()
        for mount in re.findall(r"--mount=(\S+)", line):
            options = dict(o.partition("=")[::2] for o in mount.split(","))
            if options.get("type", "bind") == "bind" and "from" not in options:
                raise ValueError(f"cannot tell what is mounted by: {line.strip()}")
        if words and words[0].upper() == "ONBUILD":
            raise ValueError(f"cannot tell what is built by: {line.strip()}")
        if not words or words[0].upper() not in ("COPY", "ADD"):
            continue
        if any(w.startswith("#") for w in words):
            raise ValueError(f"cannot tell what is copied by: {line.strip()}")
        flags = [w for w in words[1:] if w.startswith("--")]
        sources = [w for w in words[1:] if not w.startswith("--")][:-1]
        if any(f.startswith("--from=") for f in flags):
            continue
        for source in sources:
            if source.startswith(("http://", "https://")):
                continue
            if any(c in source for c in '*?[{$"<'):
                raise ValueError(f"cannot tell what is copied by: {line.strip()}")
            paths[source.removeprefix("./").rstrip("/")] = None
    return list(paths)


def step_text(workflow: str, step_id: str) -> str:
    """The step of the workflow with this id, as written."""
    steps = [s for s in re.split(r"(?m)^(?=      - )", workflow) if re.search(rf"(?m)^        id: {step_id}$", s)]
    if len(steps) != 1:
        raise ValueError(f"{len(steps)} steps with id {step_id} in the workflow")
    return steps[0]


def fingerprint(dockerfile_path: str, dockerfile: str, tree: list[str], build: str, month: str) -> str:
    """`tree` holds the `git ls-tree -r` lines of the copied paths; tests never reach an image."""
    kept = sorted(line for line in tree if TEST_SOURCES not in line.partition("\t")[2])
    return hashlib.sha256("\n".join([month, build, dockerfile_path, dockerfile, *kept]).encode()).hexdigest()[:32]


def ls_tree(path: str) -> list[str]:
    out = subprocess.run(["git", "ls-tree", "-r", "HEAD", "--", path], check=True, capture_output=True, text=True).stdout
    if not out:
        raise ValueError(f"nothing committed at {path}")
    return out.splitlines()


def committed(path: str) -> str:
    return subprocess.run(["git", "show", f"HEAD:{path}"], check=True, capture_output=True, text=True).stdout


def main(dockerfile_path: str, month: str) -> str:
    if not re.fullmatch(r"\d{4}-\d{2}", month):
        raise ValueError(f"not a month: {month}")
    for ignore in (".dockerignore", f"{dockerfile_path}.dockerignore"):
        if subprocess.run(["git", "cat-file", "-e", f"HEAD:{ignore}"], capture_output=True).returncode == 0:
            raise ValueError(f"{ignore} changes what is copied")
    dockerfile, workflow = committed(dockerfile_path), committed(WORKFLOW)
    build = "\n".join(step_text(workflow, step_id) for step_id in BUILD_STEPS)
    tree = [line for path in copied_paths(dockerfile) for line in ls_tree(path)]
    return fingerprint(dockerfile_path, dockerfile, tree, build, month)


if __name__ == "__main__":
    print(main(sys.argv[1], sys.argv[2]))

"""Build the public edition using the Python solver's cost table."""
import json
import os
import re
from pathlib import Path
from shutil import copyfile

from memory_lab import snapshot, ssp

WEB = Path(__file__).resolve().parents[1] / "web"
ASSETS = (
    "app.js", "icons.js", "ssp.js", "browser-planner.js", "book.svg", "logo.svg",
    "style.css", "fonts/dm-sans.woff2", "fonts/lora.woff2",
    "fonts/dm-sans-LICENSE.txt", "fonts/lora-LICENSE.txt",
)


def build(output):
    """Use an explicit list so local logs, models and repository files stay private."""
    expected = {*ASSETS, "index.html", "policy.js", "_headers"}
    if output.exists():
        for path in output.rglob("*"):
            if path.is_symlink() or (path.is_file() and path.relative_to(output).as_posix() not in expected):
                raise ValueError(f"Unexpected file in publish directory: {path}")
    output.mkdir(parents=True, exist_ok=True)
    for asset in ASSETS:
        target = output / asset
        target.parent.mkdir(exist_ok=True)
        copyfile(WEB / asset, target)
    policy = dict(sample=snapshot.read(), grid=ssp.GRID.tolist(), cost=ssp.policy().cost.tolist(),
                  target=ssp.TARGET, base=ssp.BASE, minRecall=ssp.MIN_RECALL,
                  costs=[ssp.RECALL_COST, ssp.FORGET_COST], increment=ssp.LAPSE_INCREMENT)
    data = json.dumps(policy, separators=(",", ":"), allow_nan=False)
    (output / "policy.js").write_text("const memoryPolicy = " + data + ";\n", encoding="utf8")
    html = (WEB / "index.html").read_text(encoding="utf8")
    # Expose only a Git commit ID so a live release can be checked against main.
    revision = os.environ.get("COMMIT_REF", "")
    if re.fullmatch(r"[0-9a-f]{40}", revision):
        html = html.replace("</head>", f'<meta name="git-commit" content="{revision}">\n</head>', 1)
    scripts = '<script defer src="policy.js"></script>\n<script defer src="browser-planner.js"></script>\n'
    anchor = '<script defer src="app.js"></script>'
    if html.count(anchor) != 1:
        raise ValueError("Missing app entry point")
    (output / "index.html").write_text(html.replace(anchor, scripts + anchor), encoding="utf8")
    (output / "_headers").write_text("""/*
  Content-Security-Policy: default-src 'self'; connect-src 'none'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Permissions-Policy: camera=(), microphone=(), geolocation=()
""", encoding="utf8")


if __name__ == "__main__":
    build(Path("dist"))

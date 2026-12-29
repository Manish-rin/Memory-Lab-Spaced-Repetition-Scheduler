# Deploy Memory Lab to Netlify

The [live planner](https://memorylab-manish.netlify.app/) runs as a static website. The current Netlify project is **memorylab-manish**. Production is public and preview deployments require team access. Releases are manual. Pushing to GitHub alone leaves the live site unchanged.

## 1. Build from the repository root

Use the virtual environment from [Quick start](../README.md#quick-start). The release was tested with Python 3.14, Node.js 22 and Netlify CLI 27.33.0. Node.js runs the comparison between the browser and Python planners. The Python build itself needs only [runtime dependencies](../requirements.txt).

```sh
python -m pip install -r requirements-dev.txt
node --version
python -m pytest -q -rs
python -m memory_lab.static_site
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

The [browser comparison test](../tests/test_static_site.py) covers 132 cases across both scheduling methods. If it skips, make sure `node` is on your path. Tests specific to the original MaiMemo sample may skip on a clean clone.

Open [localhost on port 8080](http://127.0.0.1:8080/), run the checks below and stop the preview with **Ctrl+C**. Python’s file server serves the files locally. Netlify applies the generated `_headers` rules after deployment.

## 2. Check the release contents

The [build script](../memory_lab/static_site.py) copies a fixed list of assets and writes the SSP-MMC cost table to `dist/policy.js`. The [browser planner](../web/browser-planner.js) replays each visitor’s reviews and evaluates candidate days on their device.

| Path | Purpose |
| --- | --- |
| `dist/` | Publish this directory. It includes the generated HTML, scripts, policy table, illustrations, styles, fonts, licenses and Netlify headers. |
| `web/` | Source assets shared with FastAPI. Serving this folder directly omits the generated policy and browser entry point. |
| `data/`, `.venv/`, `.netlify/` | Local data, Python environment and Netlify project state. Keep these out of the release and Git. |

Both public scheduling modes use Starter ratings. The live site needs no API keys, database, Python server or raw review files. Its content security policy sets `connect-src 'none'` to block script data connections. The browser still requests site assets from Netlify.

## 3. Publish a draft, then production

Use a Netlify account with deployment access. The examples use pnpm to run a pinned CLI without a global install. Sign in using the [CLI login flow](https://cli.netlify.com/commands/login/) and confirm the destination before publishing. If you maintain a fork, substitute your own Netlify project name.

```sh
pnpm --package=netlify-cli@27.33.0 dlx netlify login
pnpm --package=netlify-cli@27.33.0 dlx netlify sites:list
pnpm --package=netlify-cli@27.33.0 dlx netlify deploy --site memorylab-manish --dir dist --no-build
```

Open the draft URL returned by the CLI and run the checks in step 4. Keep the verified `dist/` directory unchanged. When ready, run the following command to replace the public release.

```sh
pnpm --package=netlify-cli@27.33.0 dlx netlify deploy --site memorylab-manish --dir dist --no-build --prod
```

The [Netlify deploy command](https://cli.netlify.com/commands/deploy/) creates a draft by default. The `--prod` flag updates production and `--no-build` uses the files you already tested. Record the deploy ID alongside the Git commit for future troubleshooting.

## 4. Verify the release

1. Open the draft with team access, then check [production](https://memorylab-manish.netlify.app/) in a signed-out browser after publication. Production should open directly to the planner.
2. With **Serendipity**, **Learning**, difficulty **7/10** and **SSP-MMC**, expect a review in **2 days** with about **87%** recall. Open **See why** and compare another day.
3. Switch to **Recall goal**, enter a new phrase and change its difficulty. Save it, reload, and log a review from **My words**. Repeat at phone width.
4. In the browser’s Network panel, confirm `policy.js` loads, the page response includes `connect-src 'none'` and changing a word sends no request to `/api/forecast`. Remove test words when finished.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| The build reports an unexpected file | Inspect `dist/`. Move any unrelated files out of the publish directory before rebuilding. |
| A forecast fails or requests `/api/forecast` | Rebuild from the project root and publish `dist/`. Verify that `policy.js` and `browser-planner.js` load before `app.js`. |
| Production asks for a login | Verify the address and check that the Netlify team-login rule covers only non-production deployments. |
| A saved word seems missing | Return to the same site address, browser and profile. Draft, production and localhost each have separate storage. |
| A release fails | Review the deploy log, fix the error, rebuild and test a fresh draft. Check the current production URL before retrying. |

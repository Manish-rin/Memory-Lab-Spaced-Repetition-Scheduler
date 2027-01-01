# Deploy Memory Lab to Netlify

The [live planner](https://memorylab-manish.netlify.app/) runs as a static website. The Netlify project **memorylab-manish** is connected to this repository through the Netlify GitHub App. Production is public and preview deployments require team access.

## Continuous deployment

Every push or merge to `main` starts a production build using [netlify.toml](../netlify.toml). Netlify installs [test dependencies](../requirements-test.txt), checks JavaScript syntax, runs the Python suite with the browser comparison, then builds `dist/`. A failed check stops the release and leaves the last successful deployment online.

To verify the release without a Netlify login, compare the two commit IDs below after the build finishes. Netlify supplies [`COMMIT_REF`](https://docs.netlify.com/build/configure-builds/environment-variables/) to the builder, which includes the commit ID in the public HTML. Local builds without that variable omit the tag.

```sh
git ls-remote https://github.com/Manish-rin/Memory-Lab-Spaced-Repetition-Scheduler.git refs/heads/main
curl -fsSL https://memorylab-manish.netlify.app/ | grep 'name="git-commit"'
```

To connect or repair the existing site, open [Continuous deployment](https://app.netlify.com/projects/memorylab-manish/configuration/deploys) and check **Repository**. If disconnected, choose **Link repository**, select GitHub and grant the Netlify GitHub App access to `Manish-rin/Memory-Lab-Spaced-Repetition-Scheduler`. Use the existing project to preserve its URL.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Base directory | Repository root (leave blank) |
| Build command | Read from `netlify.toml` |
| Publish directory | `dist` |
| Build runtimes | Python 3.12 and Node.js 22 |
| Builds and automatic publishing | Enabled |

After a push, open [Netlify deploys](https://app.netlify.com/projects/memorylab-manish/deploys), match the production build to the GitHub commit and wait for it to publish. Verify the live URL in a signed-out browser. See [Netlify’s repository linking guide](https://docs.netlify.com/build/git-workflows/repo-permissions-linking/) if GitHub does not show the repository.

## 1. Build from the repository root

Use the virtual environment from [Quick start](../README.md#quick-start). The release was tested with Python 3.14, Node.js 22 and Netlify CLI 27.33.0. Node.js runs the comparison between the browser and Python planners. The Python build itself needs only [runtime dependencies](../requirements.txt).

```sh
python -m pip install -r requirements-dev.txt
node --version
python -m pytest -q -rs
python -m memory_lab.static_site
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

The [browser comparison test](../tests/test_static_site.py) covers 180 cases across both scheduling methods. If it skips, make sure `node` is on your path. Tests specific to the original MaiMemo sample may skip on a clean clone.

Open [localhost on port 8080](http://127.0.0.1:8080/), run the checks below and stop the preview with **Ctrl+C**. Python’s file server serves the files locally. Netlify applies the generated `_headers` rules after deployment.

## 2. Check the release contents

The [build script](../memory_lab/static_site.py) copies a fixed list of assets and writes the [reviewed model snapshot](data.md#the-model-in-the-planner) and SSP-MMC cost table to `dist/policy.js`. The [browser planner](../web/browser-planner.js) replays each visitor’s reviews and evaluates candidate days on their device.

| Path | Purpose |
| --- | --- |
| `dist/` | Publish this directory. It includes the generated HTML, scripts, policy table, illustrations, styles, fonts, licenses and Netlify headers. |
| `web/` | Source assets shared with FastAPI. Serving this folder directly omits the generated policy and browser entry point. |
| `data/`, `.venv/`, `.netlify/` | Local data, Python environment and Netlify project state. Keep these out of the release and Git. |

Both modes use editable MaiMemo ratings and the same spelling model. The build uses the committed snapshot even if other local tables exist. Follow the [model refresh steps](data.md#refresh-the-public-model) to update it. The live site needs no API keys, database, Python server or raw review files. Its content security policy sets `connect-src 'none'` to block script data connections. The browser still requests site assets from Netlify.

## 3. Optional manual deployment

Use these commands to preview a local build or publish manually during a Git connection outage. The next successful automatic production build replaces a manual release. Use a Netlify account with deployment access. The examples use pnpm to run a pinned CLI without a global install. Sign in using the [CLI login flow](https://cli.netlify.com/commands/login/) and confirm the destination before publishing. If you maintain a fork, substitute your own Netlify project name.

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

1. For a manual draft, open the preview with team access. Check [production](https://memorylab-manish.netlify.app/) in a signed-out browser after publication. Production should open directly to the planner.
2. With **Serendipity**, **Learning**, difficulty **7/10** and **SSP-MMC**, expect a review in **2 days** with about **87%** recall. Open **See why** and compare another day.
3. Switch to **Recall goal** and confirm that the calculation shows 11,616 reviews and a 9.85-day fitted half-life. Enter a new phrase and change its difficulty. Save it, reload, and log a review from **My words**. Repeat at phone width.
4. In the browser’s Network panel, confirm `policy.js` loads, the page response includes `connect-src 'none'` and changing a word sends no request to `/api/forecast`. Remove test words when finished.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| The build reports an unexpected file | Inspect `dist/`. Move any unrelated files out of the publish directory before rebuilding. |
| A forecast fails or requests `/api/forecast` | Rebuild from the project root and publish `dist/`. Verify that `policy.js` and `browser-planner.js` load before `app.js`. |
| Production asks for a login | Verify the address and check that the Netlify team-login rule covers only non-production deployments. |
| A saved word seems missing | Return to the same site address, browser and profile. Draft, production and localhost each have separate storage. |
| No build appears after a push | Check the linked repository, production branch, build status and automatic publishing. Confirm that the commit reached GitHub and does not include a skip marker. |
| A release fails | Review the deploy log, fix the error, rebuild and test a fresh draft. Check the current production URL before retrying. |

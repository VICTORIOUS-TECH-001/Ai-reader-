# Cloudflare Workers Builds troubleshooting

This note explains the production-build failure shown in the supplied screenshot and the repository-side changes made in response. It is not a claim that the Cloudflare deployment has been completed: the dashboard/account side is not accessible from this workspace.

## What the screenshot shows

- `Success: Build command completed` — the Vite build (`npm run build`) succeeded.
- `Executing user deploy command: npx w...` — Workers Builds then ran a Wrangler deploy command.
- `wrangler 3.83.0` — the old Wrangler version pinned in `package.json` at the time.
- `The name in 'wrangler.toml ... must match the name of your Worker` — the deploy step failed.
- `Failed: error occurred while running...` — the overall Workers Build failed.

GitHub Actions / PR checks are a separate CI system. Their success does not validate a Cloudflare Workers Builds deployment.

## Why the error is misleading

In Workers Builds, Cloudflare injects `WRANGLER_CI_MATCH_TAG`, an immutable `script_tag` identifying the connected Worker. Wrangler 3.83.0's `verifyWorkerMatchesCITag()`:

1. Reads `WRANGLER_CI_MATCH_TAG`.
2. Fetches `/accounts/{accountId}/workers/services/{workerName}`, where `workerName` comes from `wrangler.toml`.
3. Compares the Worker's current `default_environment.script.tag` with the injected tag.
4. Throws the same `The name in 'wrangler.toml' ... must match the name of your Worker` message when the Worker is not found (API code `10090`), the account is wrong, or the tags do not match.

So the message can mean any of the following, not only a typo in `name`:

- `wrangler.toml`'s `name` does not match the exact dashboard Worker name.
- The connected Worker was renamed, deleted, or recreated, leaving the build trigger with a stale `WRANGLER_CI_MATCH_TAG`.
- `account_id` points at a different account (this config does not set `account_id`, which is normally correct for Workers Builds).
- A non-production build uses `npx wrangler versions upload` with a tag that belongs to no Worker, instead of the default preview command.
- Wrangler is too old to honour Cloudflare's `WRANGLER_CI_OVERRIDE_NAME`. Wrangler 3.83.0 predates that handling; newer Wrangler 3.x and 4.x use the override to align the config name with the connected Worker.

## Repository-side changes

- Upgraded `wrangler` from `3.83.0` to `4.172.1`. This honours `WRANGLER_CI_OVERRIDE_NAME`, supports the current `wrangler preview` command, and accepts route-pattern arrays in `assets.run_worker_first`.
- Raised `engines.node` to `>=22.12.0`, added `.nvmrc` with `22`, and made GitHub Actions read `.nvmrc`. This matches Wrangler 4's requirement. Cloudflare's current build image defaults to Node 24.22.1 and preinstalls Node 22.23.4, so either satisfies it.
- Added `[assets]` to `wrangler.toml` so a successful Worker deployment also serves the Vite build from `dist/`:
  - `not_found_handling = "single-page-application"` preserves client-side routes.
  - `run_worker_first = ["/api/*", "/api"]` sends API traffic to `worker/index.ts`.
  - `public/_headers` is copied to `dist/_headers` and is supported natively by Workers static assets, so the CSP/security headers still apply.
- Added an empty `[previews]` block. Wrangler 4 requires it for `wrangler preview`; an empty block means Previews inherit production settings.
- Added explicit scripts:
  - `npm run worker:preview` → `wrangler preview --config wrangler.toml`
  - `npm run worker:deploy:ci` → `env -u WRANGLER_CI_MATCH_TAG wrangler deploy --config wrangler.toml`

`worker:deploy:ci` is an **emergency bypass**, not the default. It removes the guard that prevents deploying to a different Worker than the one Cloudflare connected. Use it only after manually confirming the target Worker name and account, and only if reconnecting the Git integration does not refresh a stale tag.

## Cloudflare dashboard checklist

1. Go to **Workers & Pages → your Worker → Settings → Build**.
2. Note the exact **Worker name** and **account**. If it differs from `name = "fire-counsel-ai-reader-api"` in `wrangler.toml`, either:
   - change `wrangler.toml` to the exact dashboard name (recommended), or
   - rely on Wrangler 4's automatic `WRANGLER_CI_OVERRIDE_NAME`; do not keep a permanent unexplained mismatch.
3. If the Worker was renamed, deleted, or recreated, **disconnect and reconnect the Git repository** in Workers Builds. This regenerates `WRANGLER_CI_MATCH_TAG`. This is the primary fix for a stale-tag failure.
4. Confirm build settings:
   - Build command: `npm ci && npm run build` (or `npm run build` if the platform already installs dependencies).
   - Production deploy command: `npx wrangler deploy` (or `npm run worker:deploy`).
   - Non-production/preview deploy command: `npx wrangler preview` (or `npm run worker:preview`). Do not substitute `npx wrangler versions upload` unless you intentionally want Version URLs instead of branch Previews.
   - Node version: `22` or `24`; `.nvmrc` pins `22`.
5. Set Worker secrets with `wrangler secret put NAME` (`DATABASE_URL`, `SYNC_TOKEN`, `ADMIN_TOKEN`, `RAG_CONFIG_KEY`, `ALLOWED_ORIGIN`, `TTS_API_KEY`). External RAG provider API keys are **not** Worker secrets: enter them in `/admin.html` where they are encrypted in Neon. Never put secrets in `VITE_*` variables.
6. Retry the build. If it still fails with the same tag-mismatch message after a clean reconnect, inspect the full Wrangler log with `WRANGLER_LOG=debug` and verify the account ID; only then consider `npm run worker:deploy:ci` as a temporary bypass.

## Verification performed locally

```text
npm run lint                         EXIT 0
npm run typecheck                    EXIT 0
npm test                             26/26 passed
npm run build                        EXIT 0, 1641 modules, dist/index.html + dist/admin.html
npx wrangler deploy --dry-run \
  --outdir /tmp/fc-wrangler-dry-run  EXIT 0, Wrangler 4.172.1, 22 static assets read
npm audit --omit=dev                 0 vulnerabilities
npm audit                            0 vulnerabilities
```

The dry run confirms that Wrangler 4 parses the config, bundles `worker/index.ts` + `worker/rag.ts`, and reads both reader and Admin Studio `dist/` assets. The current `[vars]` default is `AI_PROVIDER = "rag"`. It does **not** authenticate to Cloudflare, call the Workers API, or prove that the dashboard's `WRANGLER_CI_MATCH_TAG` is current. See [RAG_ADMIN_STUDIO.md](RAG_ADMIN_STUDIO.md) for the Neon RAG setup that must accompany this deployment.

## References

- [Workers Builds troubleshooting](https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/)
- [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [Build image / Node versions](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)
- [Workers static assets headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- [Migrate from Pages to Workers](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/)

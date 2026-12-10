# Changed files

Working branch: `arena/92d6f6c1-ai-reader`. Base commit: `245a8ba06a61cd080b8be63b48e842b28590be8a`. Imported baseline commit: `24f889c`.

This list is generated from `git status --short --untracked-files=all` before the implementation commit. After committing, the authoritative diff is `git diff --name-status 245a8ba..HEAD`.

```text
 D src/lib/__tests__/core.test.ts
 M .env.example
 M .gitignore
 M README.md
 M THIRD_PARTY_NOTICES.md
 M index.html
 M package-lock.json
 M package.json
 M src/App.tsx
 M src/components/Logo.tsx
 M src/components/ui.tsx
 M src/lib/ai/manager.ts
 M src/lib/ai/providers.ts
 M src/lib/ai/types.ts
 M src/lib/audio/export.ts
 M src/lib/audio/sync.ts
 M src/lib/audio/wav.ts
 M src/lib/audio/zip.ts
 M src/lib/db/localStore.ts
 M src/lib/db/neonSync.ts
 M src/lib/db/schema.ts
 M src/lib/dict.ts
 M src/lib/docSession.ts
 M src/lib/format.ts
 M src/lib/importDoc.ts
 M src/lib/pdf/pdfEngine.ts
 M src/lib/readera/features.ts
 M src/lib/srs/fsrs.ts
 M src/lib/text/chunker.ts
 M src/lib/text/tokenizer.ts
 M src/lib/tts/engine.ts
 M src/lib/tts/getProvider.ts
 M src/lib/tts/kokoro.ts
 M src/lib/tts/speechSynthesis.ts
 M src/lib/tts/types.ts
 M src/main.tsx
 M src/store/appStore.ts
 M src/styles/index.css
 M src/types.ts
 M src/views/AIView.tsx
 M src/views/LibraryView.tsx
 M src/views/ListenView.tsx
 M src/views/ReaderView.tsx
 M src/views/SettingsView.tsx
 M src/views/StudyView.tsx
 M src/vite-env.d.ts
 M tailwind.config.js
 M tsconfig.json
 M vite.config.ts
 M vitest.config.ts
?? .github/workflows/ci.yml
?? db/migrations/0001_init.sql
?? docs/API_COMPATIBILITY.md
?? docs/ARCHITECTURE.md
?? docs/CHANGED_FILES.md
?? docs/DATA_FLOW.md
?? docs/DEPENDENCY_AUDIT.md
?? docs/FEATURE_INVENTORY.md
?? docs/KNOWN_LIMITATIONS.md
?? docs/MIGRATION_PLAN.md
?? docs/REVIEW_IMPLEMENTATION.md
?? docs/RISK_LIST.md
?? docs/SETUP_DEPLOYMENT.md
?? docs/VERIFICATION.md
?? eslint.config.js
?? public/_headers
?? public/brand/apple-touch-icon.png
?? public/brand/dark-ai-background.jpg
?? public/brand/dark-ai-source.png
?? public/brand/fire-counsel-192.png
?? public/brand/fire-counsel-512.png
?? public/brand/fire-counsel-flame.png
?? public/brand/fire-counsel-logo.png
?? public/manifest.webmanifest
?? public/sw.js
?? scripts/db-init.mjs
?? src/components/ImportButton.tsx
?? src/lib/__tests__/core.test.tsx
?? src/lib/ai/config.ts
?? src/lib/ai/local.ts
?? src/lib/ai/serverProvider.ts
?? src/lib/hash.ts
?? src/views/DashboardView.tsx
?? src/views/DictionaryView.tsx
?? src/views/NotesView.tsx
?? src/views/ResearchView.tsx
?? src/views/SpeedView.tsx
?? tsconfig.worker.json
?? vitest.setup.ts
?? worker/.dev.vars.example
?? worker/index.ts
?? wrangler.toml
```

## Cloudflare Workers Builds follow-up

Additional changes after PR #1, in response to the supplied Workers Builds failure screenshot:

```text
 M .github/workflows/ci.yml
?? .nvmrc
 M README.md
 M THIRD_PARTY_NOTICES.md
 M docs/CHANGED_FILES.md
?? docs/CLOUDFLARE_BUILDS.md
 M docs/DEPENDENCY_AUDIT.md
 M docs/KNOWN_LIMITATIONS.md
 M docs/RISK_LIST.md
 M docs/SETUP_DEPLOYMENT.md
 M docs/VERIFICATION.md
 M package-lock.json
 M package.json
 M wrangler.toml
```

The authoritative diff for the whole branch remains `git diff --name-status 245a8ba..HEAD`.

## Dependency / deprecation-warning cleanup

Additional changes to remove the npm deprecation warnings and GitHub Actions Node 20 annotation shown in the later screenshot:

```text
 M .github/workflows/ci.yml
 M README.md
 M THIRD_PARTY_NOTICES.md
 M docs/CHANGED_FILES.md
 M docs/DEPENDENCY_AUDIT.md
 M docs/VERIFICATION.md
 M package-lock.json
 M package.json
 M src/lib/dict.ts
 M src/lib/pdf/pdfEngine.ts
```

Toolchain: ESLint 10.16.0, typescript-eslint 8.75.0, Vite 7.3.8, Vitest 5.1.2, jsdom 28.1.0; `overrides` for `esbuild@0.28.2` and `formdata-node@6.0.3`; `actions/checkout@v7.0.1` and `actions/setup-node@v7.2.0`.

## Neon RAG + Admin Studio

Additional changes for external-provider RAG backed by Neon, plus the separate administration HTML entry:

```text
 M .env.example
 M README.md
 M THIRD_PARTY_NOTICES.md
 M docs/API_COMPATIBILITY.md
 M docs/ARCHITECTURE.md
 M docs/CLOUDFLARE_BUILDS.md
 M docs/DATA_FLOW.md
 M docs/DEPENDENCY_AUDIT.md
 M docs/FEATURE_INVENTORY.md
 M docs/KNOWN_LIMITATIONS.md
 M docs/MIGRATION_PLAN.md
 M docs/RISK_LIST.md
 M docs/SETUP_DEPLOYMENT.md
 M docs/VERIFICATION.md
 M public/_headers
 M public/sw.js
 M scripts/db-init.mjs
 M src/lib/ai/config.ts
 M src/lib/ai/manager.ts
 M src/lib/ai/providers.ts
 M src/lib/ai/types.ts
 M src/lib/db/neonSync.ts
 M src/lib/readera/features.ts
 M src/store/appStore.ts
 M src/types.ts
 M src/views/AIView.tsx
 M src/views/SettingsView.tsx
 M src/vite-env.d.ts
 M tsconfig.worker.json
 M vite.config.ts
 M worker/.dev.vars.example
 M worker/index.ts
 M wrangler.toml
?? admin.html
?? db/migrations/0002_rag_admin.sql
?? docs/RAG_ADMIN_STUDIO.md
?? src/admin/AdminStudio.tsx
?? src/admin/admin.css
?? src/admin/main.tsx
?? src/lib/__tests__/adminStudio.test.tsx
?? src/lib/__tests__/rag.test.ts
?? src/lib/rag/chunk.ts
?? src/lib/rag/client.ts
?? src/lib/rag/crypto.ts
?? src/lib/rag/prompt.ts
?? src/lib/rag/provider.ts
?? src/lib/rag/providers.ts
?? src/lib/rag/settings.ts
?? src/lib/rag/types.ts
?? worker/db.ts
?? worker/http.ts
?? worker/rag.ts
?? worker/types.ts
```

No new npm packages: RAG and Admin Studio use the existing `@neondatabase/serverless` client, WebCrypto, `fetch`, React and Vite multi-entry builds.

Ignored build/install artifacts: `dist/`, `node_modules/`, `.wrangler/`, local env files.

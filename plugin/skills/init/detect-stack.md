# Detect the framework and tech stack

## Inputs

- The project root (the current working directory; for `init` and `scan` the repo root found in "Gather context").
- No arguments. Use only Read, Glob and Grep. Never run a command.

Conventions used below:

- "has `<path>`" for a file means Glob finds that file at the project root (or at the given path).
- "has `<dir>`" for a directory means the directory exists, and a directory exists when Glob `<dir>/**/*` returns at least one file.
- "has dep `<name>`" means `<name>` is a key of `dependencies` or `devDependencies` in the root `package.json`. When there is no `package.json` (or it cannot be parsed), treat it as `{}`: no deps, no scripts, no engines.
- "first file matching `<pattern>`" means Glob `**/<pattern>` from the project root, ignoring every path that has a segment starting with `.` or named `node_modules`, `dist` or `build`; take the first hit, or none.

## Steps

1. Read `package.json` if it exists. Keep `dependencies`, `devDependencies` (merged as "deps"), `scripts`, `engines.node` and `workspaces`.

2. **Pick the framework.** Check these rules in order and stop at the first one that matches. Each rule gives `framework`, `routeGlobs`, `componentGlobs`, `devUrl`, `runDev`.
   - `runDev` for the Node frameworks is `"npm run dev"` when `package.json` has a `scripts.dev` entry, otherwise `null`. (Angular uses `scripts.start` and `"npm start"` instead.)
   1. **Next.js** — has dep `next`.
      - `appRouter` = Glob `app/**/*` or Glob `src/app/**/*` returns at least one file; `pagesRouter` = Glob `pages/**/*` or Glob `src/pages/**/*` returns at least one file.
      - `framework`: `"next-app"` when `appRouter`, else `"next-pages"`.
      - `routeGlobs`: for `next-app` `["app/**/page.{ts,tsx,js,jsx}", "src/app/**/page.{ts,tsx,js,jsx}"]`; for `next-pages` `["pages/**/*.{ts,tsx,js,jsx}", "src/pages/**/*.{ts,tsx,js,jsx}"]`.
      - `componentGlobs`: `["components/**/*.{ts,tsx,js,jsx}", "src/components/**/*.{ts,tsx,js,jsx}"]`.
      - `devUrl`: `"http://localhost:3000"`. Also set `"hasPagesRouter": true` when both `pagesRouter` and `appRouter` are true, else `false`. (Only this framework has the `hasPagesRouter` field.)
   2. **Remix** — has dep `@remix-run/react` or `@remix-run/node`. `framework` `"remix"`; `routeGlobs` `["app/routes/**/*.{ts,tsx,js,jsx}"]`; `componentGlobs` `["app/components/**/*.{ts,tsx,js,jsx}"]`; `devUrl` `"http://localhost:3000"`.
   3. **SvelteKit** — has dep `@sveltejs/kit`. `framework` `"sveltekit"`; `routeGlobs` `["src/routes/**/+page.svelte"]`; `componentGlobs` `["src/lib/**/*.svelte"]`; `devUrl` `"http://localhost:5173"`.
   4. **Angular** — has dep `@angular/core`. `framework` `"angular"`; `routeGlobs` `["src/**/*-routing.module.ts", "src/**/*.routes.ts", "src/app/app.routes.ts"]`; `componentGlobs` `["src/app/**/*.component.{ts,html}"]`; `devUrl` `"http://localhost:4200"`; `runDev` `"npm start"` when `scripts.start` exists, else `null`.
   5. **Vue 3** — has dep `vue` and has dep `vue-router`. `framework` `"vue-router"`; `routeGlobs` `["src/router/**/*.{ts,js}", "src/routes/**/*.{ts,js}"]`; `componentGlobs` `["src/views/**/*.vue", "src/components/**/*.vue", "src/pages/**/*.vue"]`; `devUrl` `"http://localhost:5173"`.
   6. **Vite + React Router** — has dep `vite` and (has dep `react-router-dom` or `react-router`). `framework` `"vite-react"`; `routeGlobs` `["src/**/{router,routes,App}.{ts,tsx,js,jsx}"]`; `componentGlobs` `["src/**/*.{ts,tsx,js,jsx}"]`; `devUrl` `"http://localhost:5173"`.
   7. **Generic Vite + React** (no router library; routes are found later by looking for Routes JSX) — has dep `vite` and has dep `react`. `framework` `"vite-react"`; `routeGlobs` `["src/**/*.{ts,tsx,js,jsx}"]`; `componentGlobs` `["src/**/*.{ts,tsx,js,jsx}"]`; `devUrl` `"http://localhost:5173"`.
   8. **Blazor (.NET)** — the first file matching `*.csproj` exists and Grep finds `Microsoft.AspNetCore.Components` in it. `framework` `"blazor"`; `routeGlobs` `["**/*.razor"]`; `componentGlobs` `["**/*.razor"]`; `devUrl` `"http://localhost:5000"`; `runDev` `"dotnet run"`.
   9. **Flutter** — has `pubspec.yaml`. `framework` `"flutter-web"`; `routeGlobs` `["lib/**/*.dart"]`; `componentGlobs` `["lib/**/*.dart"]`; `devUrl` `"http://localhost:8080"`; `runDev` `"flutter run -d chrome"`.
   10. **Plain HTML** — the first file matching `*.html` exists (outside `node_modules`). `framework` `"plain"`; `routeGlobs` `["**/*.html"]`; `componentGlobs` `[]`; `devUrl` `"http://localhost:8080"`; `runDev` `"any static file server on port 8080"`.
   11. **Otherwise** — `framework` `"unknown"`, `routeGlobs` `[]`, `componentGlobs` `[]`, `devUrl` `null`, `runDev` `null`.

3. **Build the `stack` block.** Start from this empty object and fill it with the rules below, adding names in the order listed (no duplicates):
   `{ "languages": [], "runtime": null, "packageManager": null, "buildTool": null, "repoType": "single", "uiLibraries": [], "stateManagement": [], "forms": [], "validation": [], "httpClient": [], "styling": [], "testFrameworks": [], "e2eFrameworks": [], "nodeVersion": <engines.node or null> }`

   - **languages**, in this order: `"typescript"` when has dep `typescript` or has `tsconfig.json`; `"javascript"` when has `package.json`; `"dart"` when has `pubspec.yaml`; `"csharp"` when the first file matching `*.csproj` exists (and then also set `runtime` to `"dotnet"` if it is still `null`); `"python"` when has `pyproject.toml` or has `requirements.txt`; `"go"` when has `go.mod`.
   - **runtime**: when has `package.json` and `runtime` is still `null`, `"node"`; then when has `deno.json` or `deno.jsonc`, `"deno"` (overrides); then when has `bun.lockb` or has `bunfig.toml`, `"bun"` (overrides).
   - **packageManager**, first match wins: has `pnpm-lock.yaml` → `"pnpm"`; has `yarn.lock` → `"yarn"`; has `bun.lockb` → `"bun"`; has `package-lock.json` → `"npm"`; otherwise `null`.
   - **repoType**, first match wins: has `nx.json` → `"monorepo-nx"`; has `turbo.json` → `"monorepo-turborepo"`; has `lerna.json` → `"monorepo-lerna"`; has `pnpm-workspace.yaml` → `"monorepo-pnpm"`; `workspaces` in `package.json` is an array or has a `packages` key → `"monorepo-npm-workspaces"`; otherwise `"single"`.
   - **buildTool**, first match wins: dep `vite` → `"vite"`; `webpack` → `"webpack"`; `rollup` → `"rollup"`; `esbuild` → `"esbuild"`; `parcel` → `"parcel"`; `@angular/cli` → `"angular-cli"`; `next` → `"next"`; `@remix-run/dev` → `"remix"`; otherwise `null`.
   - **uiLibraries**, in this order, one entry per dep present: `@mui/material` → `mui`; `@mantine/core` → `mantine`; `@chakra-ui/react` → `chakra`; `antd` → `ant-design`; `@radix-ui/react-dialog` → `radix`; `@headlessui/react` → `headless-ui`; `@nextui-org/react` → `nextui`; `react-bootstrap` → `react-bootstrap`; `vuetify` → `vuetify`; `primevue` → `primevue`; `primeng` → `primeng`; `@angular/material` → `angular-material`; `@ionic/angular` → `ionic`. Then add `shadcn-ui` when has dep `shadcn-ui` or has `components.json`.
   - **styling**, in order: `tailwindcss` → `tailwind`; `styled-components` → `styled-components`; `@emotion/react` → `emotion`; `sass` → `sass`.
   - **stateManagement**, in order: `redux` or `@reduxjs/toolkit` → `redux`; `zustand` → `zustand`; `jotai` → `jotai`; `mobx` → `mobx`; `pinia` → `pinia`; `@ngrx/store` → `ngrx`.
   - **forms**, in order: `react-hook-form` → `react-hook-form`; `formik` → `formik`; `@tanstack/react-form` → `tanstack-form`; `@angular/forms` → `angular-reactive-forms`; `vee-validate` → `vee-validate`.
   - **validation**, in order: `zod`, `yup`, `valibot`, `joi`, `class-validator` (each named after its dep).
   - **httpClient**, in order: `axios` → `axios`; `ky` → `ky`; `@tanstack/react-query` or `@tanstack/query-core` → `tanstack-query`; `swr` → `swr`; `@apollo/client` → `apollo`; `urql` → `urql`.
   - **testFrameworks** (informational — the runner does not reuse these), in order: `jest` → `jest`; `vitest` → `vitest`; `mocha` → `mocha`; `@testing-library/react` → `testing-library-react`; `karma` → `karma`.
   - **e2eFrameworks**, in order: `@playwright/test` → `playwright`; `cypress` → `cypress`; `@web/test-runner` → `web-test-runner`.

4. Combine the framework fields from step 2 with the stack block as `"stack"` and return the result.

## Output

The JSON descriptor (field order as shown; `hasPagesRouter` appears only for the Next.js rule):

```json
{
  "framework": "next-app",
  "routeGlobs": ["app/**/page.{ts,tsx,js,jsx}", "src/app/**/page.{ts,tsx,js,jsx}"],
  "componentGlobs": ["components/**/*.{ts,tsx,js,jsx}", "src/components/**/*.{ts,tsx,js,jsx}"],
  "devUrl": "http://localhost:3000",
  "runDev": "npm run dev",
  "hasPagesRouter": false,
  "stack": {
    "languages": ["typescript", "javascript"],
    "runtime": "node",
    "packageManager": "pnpm",
    "buildTool": "next",
    "repoType": "single",
    "uiLibraries": ["shadcn-ui"],
    "stateManagement": ["zustand"],
    "forms": ["react-hook-form"],
    "validation": ["zod"],
    "httpClient": ["tanstack-query"],
    "styling": ["tailwind"],
    "testFrameworks": ["vitest"],
    "e2eFrameworks": ["playwright"],
    "nodeVersion": ">=20"
  }
}
```

# AGENTS.md

## Deterministic Checks First

- `npm run check` (`typecheck`, `lint`, `test`, `build`) is the authoritative gate for formatting (Allman braces, semicolons, double quotes), `no-explicit-any`, `I`-prefixed interfaces, PascalCase classes/class methods, React Hooks safety, Clean Architecture import boundaries, `packages/contracts` isolation, raw `fetch()` containment, thin route hooks, `components/ui/*` isolation, auth browser-storage bans, raw `setInterval` bans, and non-Lucide icon library bans.
- When a check fails, fix the underlying code or architecture. Never silence checks with `eslint-disable`, `@ts-expect-error`, `as any`, or workaround comments.

## Tech Stack

- **Repository:** Monorepo using npm Workspaces (`apps/*`, `packages/*`), one root `AGENTS.md`, and one root `package-lock.json`. Do not create nested `AGENTS.md` files.
- **Language / runtime:** Strict TypeScript throughout; Node.js 24 and npm for workspace management and scripts.
- **Frontend:** React Router 7 Framework Mode (`ssr: true`), React, TypeScript, shadcn/ui, Tailwind CSS, Lucide icons (`lucide-react`).
- **Rendering:** SSR for public pages; client-side data loading and hydrated SPA-style navigation for authenticated pages. Do not assume `ssr: true` disables SSR per route.
- **Frontend architecture:** Feature-based modular structure with thin route modules (`app/routes/`), feature modules (`app/modules/`), reusable UI components (`app/components/`), API transport (`app/api/`), and service orchestration (`app/services/`).
- **Backend:** Elysia on Node.js 24 (`@elysia/node`), OOP, and Clean Architecture.
- **Persistence:** PostgreSQL with Drizzle ORM and versioned migrations.
- **Shared contracts:** One `packages/contracts` workspace package using Zod schemas and inferred TypeScript types.
- **Authentication:** Email + application password (no OAuth); access JWT in memory and rotating refresh token in an HttpOnly cookie.
- **Testing:** Vitest for unit, API, contract, and real-PostgreSQL integration tests; Playwright for browser E2E.
- **Delivery:** Docker, GitHub Actions CI/CD, and deployment to Google Cloud Platform.

## Engineering Knowledge Base

- Before modifying unfamiliar or high-risk code, check `docs/KNOWLEDGE.md` and load only the matching `docs/knowledge/<domain>.md` files for the touched paths or error symptoms.
- When fixing a non-trivial bug, follow **Executable First** (add a type, lint rule, DB constraint, or test), then update or consolidate the relevant `docs/knowledge/<domain>.md` entry only if the root cause or trap is not obvious from the check alone.

## Design and Engineering References

- Consult [docs/specs/](docs/specs/) for domain rules, architecture, API and UI design, and test coverage. Keep these living references aligned with owner-approved changes.
- Use the relevant [shared guidelines](docs/specs/generics/) when working on these areas:
  - [Styling contract](docs/specs/generics/styling-contract.md) — styling, tokens, shared layouts, responsive behavior, accessibility, themes, and localization.
  - [Lookup table guideline](docs/specs/generics/lookup-table-guideline.md) — server-backed record pickers, eligibility, lookup permissions.
  - [Filter and search guideline](docs/specs/generics/filter-search-guideline.md) — collection queries, filtering, sorting, pagination, and backend QueryBuilder boundaries.

## General Engineering Rules

- Keep changes strictly within the requested scope. Inspect related code, contracts, tests, and existing patterns before editing; reuse existing abstractions where appropriate.
- Avoid duplicated types, dead code, speculative abstractions, and unrelated refactors. Keep each module focused and small.
- Do not introduce a new library, service, or architectural layer when the existing stack can meet the requirement.
- Prefer reusable, testable implementations over duplicated logic. Preserve existing behavior unless the requested change explicitly modifies it.
- **Unlinted naming & UI rules:** Use `PascalCase` for React components and `camelCase` for ordinary functions, variables, and properties. Use `lucide-react` exclusively for application UI icons—never use emojis or substitute other icon libraries; adapt reference icons to Lucide equivalents.
- **Secrets & config hygiene:** Never commit credentials, real tokens, `.env` files containing secrets, private keys, recovery credentials, or production/personal data. Document configuration through safe `.env.example` files.

## Frontend Rules — `apps/web`

- Follow React Router 7 Framework Mode conventions; keep route wrappers in `app/routes/` thin and place feature logic, feature state, form behavior, and field mapping under `app/modules/`.
- Keep HTTP transport in `app/api/` and UI-facing request orchestration in `app/services/`.
- Treat `app/components/ui/` (shadcn/ui) as unmodified base primitives; compose or wrap them in shared or feature components for feature-specific behavior.
- Style with Tailwind CSS only; avoid introducing another styling system and reuse shared components before creating new ones.
- Include subtle interaction motion for hover/focus feedback, sidebar/drawer changes, and dialog/tab transitions per the UI spec and styling contract. Use Tailwind transitions by default; use `motion/react` only when justified. Respect reduced motion and never delay actions or server-confirmed results.
- Define `I`-prefixed TypeScript interfaces for component props.
- Use Zod schemas from `packages/contracts` for shared API data and form validation; do not maintain conflicting frontend DTO copies.
- Keep authenticated pages client-data-driven with appropriate loading and hydration fallbacks, and prevent sensitive data from leaking into public SSR output.
- Provide meaningful loading, empty, validation, and error states. Display human-readable labels/codes instead of raw database IDs when practical.

## Backend Rules — `apps/api`

- Preserve Clean Architecture direction (`Presentations -> Applications -> Domains`, with `Infrastructures` implementing `Domains` ports) and layer responsibilities:
  - **Domains:** entities, value objects, business rules, domain errors, and port/repository contracts.
  - **Applications:** use cases and orchestration through Domain ports; keep HTTP and SQL concerns outside services.
  - **Infrastructures:** Drizzle schema, migrations, database connections, and repository/adapter implementations; do not put domain decisions in repositories.
  - **Presentations:** thin Elysia routes/controllers, authentication middleware, Zod request/response validation, and exception-to-HTTP mapping.
- Enforce authentication, role/record authorization, ownership restrictions, and all workflow transitions server-side; never trust UI visibility or client-supplied identities.
- Use database transactions for related state changes and audit records. Handle concurrent decisions, stale updates, and retries atomically without duplicate or partial effects.
- Use descriptive names and aliases for joined query fields; avoid ambiguous abbreviations.
- Change Drizzle schema only through intentional, reviewed schema changes with migrations. Never casually edit generated migration files or overwrite existing data.
- Hash application passwords securely. Rotate and revoke refresh tokens properly; never expose refresh tokens to browser JavaScript.

## Shared Contract Rules — `packages/contracts`

- Define shared HTTP request/response and validation schemas once in Zod; infer TypeScript types from them.
- Both `apps/web` and `apps/api` must consume the same workspace contracts without circular dependencies.
- Shared validation covers transport shape and constraints only; domain authorization and state rules belong in backend `Domains` and `Applications`.
- Treat breaking contract changes as coordinated updates across frontend, backend, and tests in the same reviewed change.

## Testing & Verification

- Use [the feature map](docs/feature-map.md) to run targeted verification for each touched flow.
- Follow its `STANDARD` or `HIGH` review checklist and report evidence paths.
- Write or update meaningful automated tests for changed behavior, business rules, authorization, persistence, and error cases. Never remove, skip, or weaken tests to make a change appear successful.
- Run applicable typecheck, lint, build, and tests before reporting completion; report exact results, failures, and skipped checks accurately.
- Keep PRs scoped and reviewable. Coordinate changes to shared contracts, migrations, workspace configuration, and lockfiles.

## Branch Workflow

- Develop on `feature/<name>`, `chore/<name>`, or `fix/<name>`. Open a PR to integrate changes into `dev`, then a release PR from `dev` to `main`.
- Require owner review and passing CI gates (`npm run check`, PostgreSQL integration tests, and Playwright E2E) before merging into either branch. Never push directly to `dev` or `main`.

```text
feature/<name> | chore/<name> | fix/<name>
  -> PR -> dev
  -> PR -> main
```

## Scoped Atomic Commit Convention

Every manually authored commit MUST use a single-line subject: `<type>(<scope>): <short message>`.

| Approved type | Intended change |
|---|---|
| `feat` | New application or API behavior |
| `fix` | Defect correction, including regressions and hotfixes |
| `docs` | Documentation or contract wording |
| `chore` | Dependencies and general non-feature maintenance |
| `refactor` | Behavior-preserving internal restructuring |
| `test` | Tests without changing product behavior |
| `perf` | Performance optimization without intended behavior change |
| `ci` | CI/CD pipelines and automation configuration |
| `revert` | Revert a prior commit or bounded change |

**Mandatory commit boundaries:**

1. **No bulk commits:** Split unrelated changes by purpose and scope. Each commit should be independently understandable and, where feasible, reversible.
2. **One coherent intent per commit:** One feature or fix may span Domain, Application, Infrastructure, Presentation, UI, and its tests if it implements a single cohesive behavior. Exclude unrelated formatting, refactors, bug fixes, or generated artifacts not produced by the change.
3. **Meaningful scope:** Use a stable lowercase kebab-case subsystem name (e.g., `auth`, `workflow`, `requests`, `approvals`, `database`, `contracts`, `api`, `ui`, `deps`, `pipeline`, `release`, `docs`). Never use catch-all scopes (`all`, `misc`, `core`).
4. **Subject wording:** English, imperative mood (e.g., `add`, `prevent`, `extract`, `document`, `configure`), max 72 characters total, no trailing period, and no vague umbrella wording.
5. **Deliberate staging:** Review diffs and stage only files/hunks belonging to the commit intent (`git add -p`, inspect `git diff --cached`). Never commit secrets, local `.env` files, private keys, recovery credentials, personal/customer data, or generated dumps.
6. **Tests with behavior:** Include directly related tests/fixtures with implementation and fix commits when practical. Use `test(<scope>)` for test-only changes, `fix(<scope>)` with a regression test for behavior-changing fixes, and `ci(<scope>)` for pipeline-only changes.
7. **Exhaustive types & reverts:** Use ONLY the 9 approved types above (`style` and `build` are not approved; request an owner decision if none fits). `revert(...)` commits must identify the reverted commit(s) in the body when possible.
8. **Merge and release operations:** Git-generated merge commits, immutable release tag annotations, and automated version metadata are tooling records, not exceptions for manually authored commits. Commit wording never authorizes or triggers production publication.
9. **Efficient review:** Group related scoped commits in one PR when they serve the same purpose.
10. **Authorization:** This convention governs wording only; it never authorizes committing, amending, rebasing, pushing, or publishing. Always obtain separate explicit user authorization first.

import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  {
    ignores: [
      "**/build/**",
      "**/dist/**",
      "**/.react-router/**",
      "**/node_modules/**",
      "artifacts/**",
      "**/coverage/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // 1. Base formatting, type safety, and naming conventions
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "brace-style": ["error", "allman"],
      semi: ["error", "always"],
      quotes: ["error", "double", { avoidEscape: true }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/naming-convention": [
        "error",
        {
          selector: "interface",
          format: ["PascalCase"],
          custom: {
            regex: "^I[A-Z]",
            match: true,
          },
        },
        {
          selector: "class",
          format: ["PascalCase"],
        },
        {
          selector: "classMethod",
          format: ["PascalCase"],
        },
      ],
    },
  },

  // 2. Shared contracts isolation (packages/contracts)
  {
    files: ["packages/contracts/**/*.ts"],
    ignores: ["**/*.test.ts", "**/*.spec.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-dom*",
                "react-router*",
                "elysia",
                "elysia/*",
                "@elysia/*",
                "drizzle-orm",
                "drizzle-orm/*",
                "pg",
                "pg/*",
                "**/apps/*",
              ],
              message:
                "Shared contracts in packages/contracts must remain framework- and app-agnostic. Keep only Zod schemas and inferred TypeScript types here; move runtime or framework logic into apps/api or apps/web.",
            },
          ],
        },
      ],
    },
  },

  // 3. Backend Clean Architecture: Domain layer
  {
    files: ["apps/api/src/Domains/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "elysia",
                "elysia/*",
                "@elysia/*",
                "drizzle-orm",
                "drizzle-orm/*",
                "pg",
                "pg/*",
                "**/Applications/**",
                "**/Infrastructures/**",
                "**/Presentations/**",
              ],
              message:
                "Domain layer must not depend on HTTP frameworks, database libraries, or outer layers. Define port interfaces in apps/api/src/Domains/<Context>/Ports.ts and implement them in Infrastructures.",
            },
          ],
        },
      ],
    },
  },

  // 4. Backend Clean Architecture: Application layer
  {
    files: ["apps/api/src/Applications/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "elysia",
                "elysia/*",
                "@elysia/*",
                "drizzle-orm",
                "drizzle-orm/*",
                "pg",
                "pg/*",
                "**/Infrastructures/**",
                "**/Presentations/**",
              ],
              message:
                "Application services must orchestrate through Domain ports only. Inject repository or infrastructure implementations via Domain interfaces instead of importing Elysia, Drizzle, or Infrastructures directly.",
            },
          ],
        },
      ],
    },
  },

  // 5. Backend Clean Architecture: Infrastructure layer
  {
    files: ["apps/api/src/Infrastructures/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "elysia",
                "elysia/*",
                "@elysia/*",
                "**/Applications/**",
                "**/Presentations/**",
              ],
              message:
                "Infrastructure layer must not depend on Presentation or Application layers. Implement Domain port interfaces from apps/api/src/Domains/ and wire dependencies in apps/api/src/Presentations/composition.ts.",
            },
          ],
        },
      ],
    },
  },

  // 6. Backend Clean Architecture: Presentation layer (excluding composition root)
  {
    files: ["apps/api/src/Presentations/**/*.ts"],
    ignores: [
      "apps/api/src/Presentations/composition.ts",
      "apps/api/src/Presentations/createApplication.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "drizzle-orm",
                "drizzle-orm/*",
                "pg",
                "pg/*",
                "**/Infrastructures/Database/**",
              ],
              message:
                "Presentation routes and guards must not access Drizzle or database repositories directly. Call Application services injected from apps/api/src/Presentations/composition.ts instead.",
            },
          ],
        },
      ],
    },
  },

  // 7. Frontend: centralize HTTP transport and enforce Lucide icons
  {
    files: ["apps/web/app/**/*.{ts,tsx}"],
    ignores: [
      "apps/web/app/api/**/*.ts",
      "**/*.test.{ts,tsx}",
      "**/*.spec.{ts,tsx}",
    ],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "fetch",
          message:
            "Do not call raw fetch() outside the API transport layer. Add a typed request function in apps/web/app/api/ and call it through apps/web/app/services/.",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react-icons",
                "react-icons/*",
                "@heroicons/*",
                "@tabler/icons*",
                "phosphor-react*",
                "@phosphor-icons/*",
              ],
              message:
                "Use Lucide icons from lucide-react only, as required by the styling contract.",
            },
          ],
        },
      ],
    },
  },

  // 8. Frontend: keep route wrappers thin
  {
    files: ["apps/web/app/routes/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react",
              importNames: ["useEffect", "useState", "useReducer"],
              message:
                "Keep React Router route files thin. Move stateful UI logic and effects into a feature module under apps/web/app/modules/ and export only the route wrapper here.",
            },
          ],
        },
      ],
    },
  },

  // 9. Frontend: keep base shadcn/ui primitives free of feature coupling
  {
    files: ["apps/web/app/components/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "~/modules/**",
                "~/services/**",
                "~/api/**",
                "@workflow/contracts",
              ],
              message:
                "Base UI primitives in apps/web/app/components/ui/ must stay feature-agnostic. Compose or wrap them in apps/web/app/components/<group>/ or apps/web/app/modules/<feature>/ instead.",
            },
          ],
        },
      ],
    },
  },

  // 10. Frontend: prohibit browser storage for auth tokens
  {
    files: [
      "apps/web/app/api/**/*.ts",
      "apps/web/app/modules/auth/**/*.{ts,tsx}",
    ],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "localStorage",
          message:
            "Do not store tokens or auth sessions in localStorage. Use the in-memory tokenStore and HttpOnly refresh cookies.",
        },
        {
          name: "sessionStorage",
          message:
            "Do not store tokens or auth sessions in sessionStorage. Use the in-memory tokenStore and HttpOnly refresh cookies.",
        },
      ],
    },
  },

  // 11. Frontend: ban raw polling intervals in UI/feature modules
  {
    files: [
      "apps/web/app/modules/**/*.{ts,tsx}",
      "apps/web/app/components/**/*.{ts,tsx}",
    ],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "setInterval",
          message:
            "Do not create raw setInterval timers in feature or UI modules. Use a shared visibility-aware poller helper under apps/web/app/lib/ with deterministic cleanup.",
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "window",
          property: "setInterval",
          message:
            "Do not call window.setInterval directly in feature or UI modules. Use a shared visibility-aware poller helper under apps/web/app/lib/ with deterministic cleanup.",
        },
      ],
    },
  },
  // Frontend: React Hooks + effect/ref safety rules (v7+)
  {
    ...reactHooks.configs.flat.recommended,
    files: ["apps/web/**/*.{ts,tsx}"],
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      "react-hooks/exhaustive-deps": "error",
    },
  },
);

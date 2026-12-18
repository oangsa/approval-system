import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

const testFiles = ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"];
const iconRestriction = {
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
};
const messages = {
  fetch: "Use the typed transport in apps/web/app/api/ for HTTP requests.",
  localStorage: "Keep auth tokens in memory and HttpOnly cookies.",
  sessionStorage: "Keep auth tokens in memory and HttpOnly cookies.",
  setInterval:
    "Use the shared visibility-aware poller under apps/web/app/lib/.",
};

function browserRules(names) {
  return {
    "no-restricted-globals": [
      "error",
      ...names.map((name) => ({ name, message: messages[name] })),
    ],
    "no-restricted-properties": [
      "error",
      ...names.flatMap((property) =>
        ["window", "globalThis"].map((object) => ({
          object,
          property,
          message: messages[property],
        })),
      ),
    ],
  };
}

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
                "**/Applications",
                "**/Applications/**",
                "**/Infrastructures",
                "**/Infrastructures/**",
                "**/Presentations",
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
                "**/Infrastructures",
                "**/Infrastructures/**",
                "**/Presentations",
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
                "**/Applications",
                "**/Applications/**",
                "**/Presentations",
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
                "**/Infrastructures/Database",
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
      ...browserRules(["fetch"]),
      "no-restricted-imports": [
        "error",
        {
          patterns: [iconRestriction],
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
          patterns: [iconRestriction],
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
            iconRestriction,
            {
              group: [
                ...["modules", "services", "api"].flatMap((folder) => [
                  `**/${folder}`,
                  `**/${folder}/**`,
                ]),
                "@workflow/contracts/**",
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

  // 10. Storage restrictions apply even inside the transport layer.
  {
    files: ["apps/web/app/api/**/*.ts"],
    ignores: testFiles,
    rules: browserRules(["localStorage", "sessionStorage"]),
  },

  {
    files: ["apps/web/app/api/**/*.tsx"],
    ignores: testFiles,
    rules: browserRules(["fetch", "localStorage", "sessionStorage"]),
  },
  // 11. Flat config replaces whole rule options on overlaps.
  {
    files: [
      "apps/web/app/modules/**/*.{ts,tsx}",
      "apps/web/app/components/**/*.{ts,tsx}",
    ],
    ignores: testFiles,
    rules: browserRules(["fetch", "setInterval"]),
  },
  {
    files: ["apps/web/app/modules/auth/**/*.{ts,tsx}"],
    ignores: testFiles,
    rules: browserRules([
      "fetch",
      "setInterval",
      "localStorage",
      "sessionStorage",
    ]),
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

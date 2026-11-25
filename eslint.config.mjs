import base from "@abinest/eslint-config";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import pluginVue from "eslint-plugin-vue";
import tseslint from "typescript-eslint";
import vueParser from "vue-eslint-parser";

const PANEL_FILES = [
  "src/ui.ts",
  "src/**/*.vue",
  "src/locales/**/*.ts",
  "src/usePoll*.ts",
  "src/vue-shims.d.ts",
];

/** Plugin ESLint config: shared base for the server entry, Vue rules for the panel entry. */
export default tseslint.config(
  {
    ignores: [
      "eslint.config.mjs",
      "dist/**",
      "src/generated/**",
      "prisma.config.ts",
      "tests/**",
      "scripts/**",
    ],
  },
  ...base,
  ...pluginVue.configs["flat/recommended"],
  {
    name: "plugin/server-entry",
    files: ["src/**/*.ts"],
    rules: {
      // Handlers and start() stay async so storage or other awaits can be added without churn.
      "@typescript-eslint/require-await": "off",
    },
  },
  {
    name: "plugin/panel-entry",
    files: PANEL_FILES,
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tseslint.parser,
        // The server tsconfig excludes the panel entry, which has its own DOM-aware project.
        projectService: false,
        project: ["./tsconfig.ui.json"],
        extraFileExtensions: [".vue"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "vue/multi-word-component-names": "off",
      "vue/component-api-style": ["error", ["script-setup"]],
      "vue/block-order": ["error", { order: ["script", "template", "style"] }],
    },
  },
  // Prettier last so it overrides Vue's stylistic rules.
  prettierRecommended,
);

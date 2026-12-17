import tseslint from "typescript-eslint";
import nextPlugin from "@next/eslint-plugin-next";

export default tseslint.config(
  { ignores: ["**/.next/**", "**/dist/**", "**/node_modules/**"] },
  ...tseslint.configs.recommended,
  {
    files: ["client/src/**/*.ts", "client/src/**/*.tsx", "server/src/**/*.ts"],
    plugins: { "@next/next": nextPlugin },
    settings: { next: { rootDir: "./client" } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      ...nextPlugin.configs.recommended.rules,
    },
  },
);

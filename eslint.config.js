import eslint from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/coverage/**", "**/.local/**"] },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    // Sprint 07 · offline anatomy pipeline (Node scripts + one page rendered in headless Chromium).
    files: ["tools/**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly", URL: "readonly", Buffer: "readonly", document: "readonly", window: "readonly" } },
  },
  {
    ...reactHooks.configs.flat.recommended,
    files: ["apps/web/src/**/*.{ts,tsx}"],
  },
);

import eslint from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/coverage/**", "**/.local/**"] },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    ...reactHooks.configs.flat.recommended,
    files: ["apps/web/src/**/*.{ts,tsx}"],
  },
);

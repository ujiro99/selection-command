import rootConfig from "../../eslint.config.mjs"
import reactHooks from "eslint-plugin-react-hooks"
import reactRefresh from "eslint-plugin-react-refresh"
import tseslint from "typescript-eslint"

export default tseslint.config(...rootConfig, {
  files: ["**/*.{ts,tsx}"],
  plugins: {
    "react-hooks": reactHooks,
    "react-refresh": reactRefresh,
  },
  rules: {
    // Keep the classic hook rules only. The React Compiler rules added to the
    // recommended preset in v7 would require refactoring existing components.
    "react-hooks/rules-of-hooks": "error",
    "react-hooks/exhaustive-deps": "warn",
    "react-refresh/only-export-components": [
      "warn",
      { allowConstantExport: true },
    ],
  },
},
{
  // A <button> without a type submits the form it is in, also when Enter is
  // pressed in one of its fields (#705). Use <Button>, which defaults to
  // type="button", or set the type.
  // The option page; its settings were in a <form> until #705.
  files: ["src/components/option/**/*.tsx", "src/components/ui/**/*.tsx"],
  ignores: ["src/**/__tests__/**"],
  rules: {
    "no-restricted-syntax": [
      "error",
      {
        selector:
          "JSXOpeningElement[name.name='button']:not(:has(JSXAttribute[name.name='type']))",
        message:
          'Set the type of a <button> (e.g. type="button"), or use <Button>.',
      },
    ],
  },
},
{
  // Playwright fixtures use a `use` callback that conflicts with React hooks rules
  files: ["e2e/**/*.{ts,tsx}"],
  rules: {
    "react-hooks/rules-of-hooks": "off",
  },
})

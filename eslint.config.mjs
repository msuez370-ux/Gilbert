// Analyse de sécurité du code serveur (Node/Express)
import security from "eslint-plugin-security";
import globals from "globals";

export default [
  {
    files: ["server.js", "src/**/*.js"],
    languageOptions: { ecmaVersion: 2023, sourceType: "commonjs", globals: globals.node },
    plugins: { security },
    rules: {
      ...security.configs.recommended.rules,
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error"
    }
  }
];

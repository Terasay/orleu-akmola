import js from '@eslint/js'
import ts from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
export default [
  { ignores: ['dist/**', 'supabase/functions/**', 'test-results/**', 'playwright-report/**'] },
  js.configs.recommended, ...ts.configs.recommended,
  { files: ['**/*.{ts,tsx,js}'], languageOptions: { globals: {...globals.browser,...globals.node} }, plugins: {'react-hooks':hooks}, rules: hooks.configs.recommended.rules }
]

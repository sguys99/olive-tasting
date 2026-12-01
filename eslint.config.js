import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  // 앱 코드가 아닌 폴더 (빌드 산출물, 시안, 원본 자료, 에이전트 스킬)
  globalIgnores([
    'dist',
    'coverage',
    'design',
    'reference',
    'refs',
    'img',
    'apps-script',
    '.agents',
    '.claude',
    '.codex',
    '.impeccable',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended, reactHooks.configs.flat.recommended],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
    },
  },
])

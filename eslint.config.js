// ESLint 9 平铺配置：JS/MJS 用 @eslint/js recommended，TS 用 typescript-eslint recommended。
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import globals from 'globals'

export default tseslint.config(
  { ignores: ['**/dist/**', 'node_modules/**', 'demo-project/**', '.devshim/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    // 全局约定：`_` 前缀 = 有意未使用的参数/变量（如 apply(_config)、mock 里的 _s/_t/_o）。
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['**/*.mjs', '**/*.js'],
    languageOptions: { sourceType: 'module', globals: globals.node },
  },
  {
    files: ['**/*.ts'],
    rules: {
      // adapter 边界对宿主对象用 any 透传（见 adapter/index.ts 说明），不报 no-explicit-any。
      '@typescript-eslint/no-explicit-any': 'off',
      // 约定：无参工具仍声明空 args 接口（如 BootstrapArgs {}），允许空接口。
      '@typescript-eslint/no-empty-object-type': ['error', { allowInterfaces: 'always' }],
    },
  },
)

// Configuración de ESLint (formato "flat" de ESLint 9). Revisa los .js y .jsx del sitio, de api/ y de las
// pruebas, salvo el código de terceros (src/vendor). `npm run lint` no permite avisos.
import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import { reactRefresh } from 'eslint-plugin-react-refresh';
import globals from 'globals';

export default [
    { ignores: ['dist', 'node_modules', '.tmp', 'src/vendor'] },
    js.configs.recommended,
    react.configs.flat.recommended,
    react.configs.flat['jsx-runtime'],
    reactHooks.configs.flat.recommended,
    {
        files: ['**/*.{js,jsx}'],
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            globals: { ...globals.browser, ...globals.node }
        },
        settings: { react: { version: 'detect' } },
        plugins: { 'react-refresh': reactRefresh.plugin },
        rules: {
            'react/prop-types': 'off',
            'react-refresh/only-export-components': ['warn', { allowConstantExport: true }]
        }
    }
];

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [react()],
    build: {
        sourcemap: false,
        rolldownOptions: {
            output: {
                // React en un archivo propio: cambia poco y el navegador lo mantiene en caché.
                codeSplitting: {
                    groups: [{ name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ }]
                }
            }
        }
    },
    test: {
        include: ['src/**/*.test.js', 'api/**/*.test.js', 'scripts/**/*.test.js']
    }
});

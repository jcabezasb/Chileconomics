import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [react()],
    build: {
        sourcemap: false,
        rolldownOptions: {
            output: {
                // Librerías grandes en archivos propios: cambian poco y el navegador las mantiene en caché.
                // Con la misma prioridad gana el primer grupo: por eso "map" va antes que "charts" (d3-geo).
                codeSplitting: {
                    groups: [
                        { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
                        {
                            name: 'map',
                            test: /[\\/]node_modules[\\/].*(react-simple-maps|topojson|d3-geo|d3-zoom|d3-selection|d3-drag|d3-dispatch|d3-transition)/
                        },
                        {
                            name: 'charts',
                            test: /[\\/]node_modules[\\/].*(recharts|victory-vendor|d3-|lodash|eventemitter3|react-smooth|decimal\.js)/
                        }
                    ]
                }
            }
        }
    },
    test: {
        include: ['src/**/*.test.js', 'api/**/*.test.js', 'scripts/**/*.test.js']
    }
});

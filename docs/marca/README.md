# Marca: logo CE

Logo de Chileconomics: **C** de Chile y **E** de Economics. La E son tres barras que crecen (corta,
media y larga), sin palo vertical: se lee como letra y como gráfico. La última va en el verde del sitio.

- Todo se dibuja con formas simples (un arco y tres rectángulos), así que no depende de fuentes instaladas.
- En el sitio es el componente `src/app/linea/Logo.jsx`, que toma los colores del tema.

## Colores

Los mismos de `src/styles/variables.css`.

| Modo   | Fondo     | Letras    | Barra verde |
| ------ | --------- | --------- | ----------- |
| Oscuro | `#08090a` | `#ececec` | `#3dffb0`   |
| Claro  | `#fafafa` | `#0a0a0a` | `#00a86b`   |

## Archivos

| Archivo                                  | Uso                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `logo-oscuro.svg`, `logo-claro.svg`       | Logo cuadrado con fondo. Vectorial: sirve para cualquier tamaño.    |
| `simbolo-para-fondo-*.svg`               | Solo las letras, sin fondo, para poner sobre otra imagen o video.   |
| `logo-*-2048.png`                        | Logo cuadrado de 2048 × 2048 px (redes sociales, presentaciones).   |
| `simbolo-para-fondo-*-4000.png`          | Letras sin fondo (PNG transparente) de 4000 px de ancho.            |
| `video-4k-*.png`                         | Cuadro de video 4K (3840 × 2160) con el logo centrado.              |

El ícono del sitio (`public/favicon.svg`) es el mismo logo y cambia solo entre claro y oscuro según
el tema del sistema del visitante. La imagen que sale al compartir el link es `public/og-image.png`.

Para cualquier tamaño nuevo conviene partir de los `.svg`: al ser vectoriales no pierden calidad.

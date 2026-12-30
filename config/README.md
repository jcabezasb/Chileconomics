# Configuración

Todo lo que se puede querer cambiar **sin tocar el código** vive en esta carpeta, en archivos YAML
(texto con formato `clave: valor`, fácil de leer y de revisar en un Pull Request). Los scripts de
`python/` los leen con `python/config.py`.

| Archivo | Qué hay | Quién lo usa |
|---|---|---|
| `fuentes.yaml` | Dirección de cada fuente, tiempo de espera, reintentos, tolerancias de las sumas, fechas de inicio y el aviso de fuentes atrasadas | Los importadores (`sync_bcch_data.py`, `import_*.py`) y `revisar_fuentes.py` |
| `series/bcch.yaml` | Series del Banco Central: código, frecuencia y textos del catálogo (nacionales, regionales, IED por región y expectativas) | `bcch_shared.py` y `catalogo.py` |
| `series/mercados_eeuu.yaml` | Textos del catálogo de las series de EE.UU. | `catalogo.py` |
| `series/banco_mundial.yaml` | Indicadores del Banco Mundial que se bajan para todos los países (código y textos del catálogo) | `import_banco_mundial.py`, `catalogo.py`, `construir_gold.py` |
| `series/tablas.yaml` | Textos del catálogo de las tablas (IED por país, proyecciones) | `catalogo.py` |
| `dipres.yaml` | Partidas de finanzas públicas: de qué fila del Excel de la DIPRES sale cada una | `import_dipres.py` y `catalogo.py` |
| `paquetes.yaml` | Qué series lleva cada sección del sitio en su archivo de gold (`paquetes/<sección>.json`) y desde qué fecha | `construir_gold.py` |
| `semaforo.yaml` | Criterios y umbrales del semáforo, y cuántos meses de historia guarda | `semaforo.py` |
| `modelos.yaml` | Modelos de series de tiempo (ejercicio académico), por variable: indicador, muestra, horizontes, bandas y los modelos que compiten, con las reglas de su búsqueda automática (prueba de raíz unitaria, rezagos máximos, criterio) | `python/modelos/` |
| `calidad.yaml` | Umbrales de los avisos de datos: días máximos sin dato nuevo por frecuencia, recortes, revisiones masivas y saltos (cuántas desviaciones de lo habitual en cada serie, y cómo se mide) | `calidad.py`, `saltos.py` |
| `biblioteca.yaml` | Temas y tipos de documento permitidos en las fichas de `biblioteca/`, y la serie que el chat grafica con cada tema | `biblioteca.py` |
| `expedientes.yaml` | Asistente: para cada indicador que más se pregunta, cómo se nombra, sus partes y los datos que lo acompañan, y las palabras que lo descartan (otra serie u otro país); y los meses base de las canastas del IPC | `construir_gold.py` |
| `lago.yaml` | Sección Lago de datos: de qué fuente viene cada tabla, de qué tablas sale, textos de las que no están en el catálogo de series, temas que las juntan, qué es cada columna y la dirección del repositorio de donde se bajan | `publicar_lago.py` |
| `casen.yaml` | Microdatos de la CASEN 1990-2024: dirección de la base de cada edición (unificada desde 2006; complementaria de ingresos antes) y columnas que se guardan, con los nombres que tienen en cada año; metodología de los indicadores de desigualdad y cifras oficiales para validarlos | `python/casen/extraer.py` (se corre a mano, issue #79), `python/casen/indicadores.py` |

## Qué NO va aquí

- **Credenciales y claves** (Banco Central, OpenRouter, Redis): van en `.env` en tu computador (copia
  `.env.example`) y como *secrets* en GitHub y Vercel. Nunca en el repositorio.
- **Fórmulas**: los cálculos (inflación, variaciones, % del PIB) son código y están en
  `python/calculos.py`, con pruebas. Los indicadores que se publican se definen en
  `python/construir_gold.py`.
- **Constantes de la interfaz** (alturas de filas, colores, textos de botones): están junto al componente
  que las usa, con nombre propio (`const ROW_HEIGHT = 34`).

## Cómo comprobar un cambio

```bash
python -m pytest python/tests     # test_config.py revisa que cada archivo esté completo y sea coherente
npm run construir-gold            # rehace public/data/gold con la configuración nueva
npm run lago:publicar             # si cambió lago.yaml: rehace el índice de la sección Lago de datos
npm run modelos                   # si cambió modelos.yaml: estima las variables afectadas (pip install -r requirements-modelos.txt)
```

Si un archivo tiene un error de formato, el script termina con un mensaje que dice cuál
(`config/semaforo.yaml no es un YAML válido: ...`).

**Ojo con los códigos que parecen números**: en YAML, `08` sin comillas puede leerse como número. Los
códigos van entre comillas (`codigo_pib: "08"`); la prueba de configuración lo revisa en las regiones.

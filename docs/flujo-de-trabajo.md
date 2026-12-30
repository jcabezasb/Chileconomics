# Flujo de trabajo y CI/CD

Las reglas para trabajar en el repositorio con un agente de IA (Claude, Codex, Cursor, Copilot,
Gemini) están en `AGENTS.md`, en la raíz: es el único archivo de instrucciones y todos lo leen.

## Las dos ramas importantes

- **`main`** es producción: lo que está en `main` es lo que se ve en chileconomics.cl.
- **Las demás ramas** son espacios de trabajo. Se puede romper cualquier cosa ahí sin afectar el sitio.

## El ciclo de un cambio

```bash
git switch main && git pull           # 1. partir de lo último (el robot sube datos varias veces al día)
git switch -c mejora-algo             # 2. rama nueva para el cambio
npm run dev                           # 3. trabajar y probar en http://localhost:5173
npm run lint && npm test              # 4. revisar antes de subir (y si tocaste Python:
                                      #    ruff check python && python -m pytest)
                                      #    si se ve en el sitio: npm run build && npm run test:navegador
git add -A && git commit -m "..."     # 5. guardar el cambio
git push -u origin mejora-algo        # 6. subir la rama
```

Al subir la rama, **Vercel** publica una vista previa en una URL propia, distinta de chileconomics.cl.
Solo la puede ver quien tenga sesión en la cuenta de Vercel. La URL aparece en GitHub junto al
commit (el check "Vercel") y en el panel de Vercel.

Después:

7. **Abrir un *Pull Request*** de la rama hacia `main` en GitHub. Desde ahí, cada push a la rama corre el
   **CI** (`.github/workflows/ci.yml`): lint (ESLint en el frontend, `ruff` en Python), pruebas de
   frontend y de Python, compilación y una prueba que abre cada página en un navegador. Antes del Pull
   Request se puede correr a mano: *Actions → CI → Run workflow*. En una sola página muestra el CI,
   la vista previa y la revisión de **CodeRabbit** (`.coderabbit.yaml`), que comenta posibles problemas:
   se corrige lo que sea real en la misma rama y se explica lo que no. La revisión se pide con el
   comentario `@coderabbitai review`, y el PR tiene que llevar menos de 100 archivos (sin contar los
   de datos): sobre ese límite no lo revisa.
8. **Merge**, cuando el CI y CodeRabbit están en verde y la vista previa se ve bien. Lo aprueba el
   dueño del sitio, porque publica en producción: Vercel actualiza chileconomics.cl en ~1 minuto.
   Después, revisar en el sitio que el cambio funcione.

## Qué es CI/CD

- **CI, integración continua**: cada cambio se revisa automáticamente antes de llegar a `main`. Si algo se rompe,
  se nota en minutos y en la rama, no en producción.
- **CD, despliegue continuo**: publicar no requiere pasos manuales. `main` siempre se publica en
  producción y cada rama tiene su vista previa.

En este proyecto:

| Qué | Dónde | Cuándo |
|---|---|---|
| Lint, pruebas, build y prueba en el navegador | GitHub Actions (`ci.yml`) | Cada push a un Pull Request o a `main`, una vez al día (por los commits de datos del robot, que no lo activan) y a mano |
| Actualizaciones de dependencias | Dependabot (`.github/dependabot.yml`) | Un Pull Request agrupado por semana (npm y pip) y por mes (Actions) |
| Vista previa | Vercel | Cada push a una rama que no sea `main` |
| Producción | Vercel | Cada push a `main` |
| Datos (Banco Central, DIPRES, FMI, EE.UU.) | GitHub Actions (`data-sync.yml`) | Siete veces al día (ver los horarios en el archivo), al hacer merge a `main` y a mano (*Actions → Data Sync → Run workflow*) |
| Modelos de series de tiempo (#56) | GitHub Actions (`modelos.yml`) | Después de cada sincronización (pero solo estima si una de sus variables tiene datos nuevos), al cambiar en `main` su configuración o su código, y a mano (*Actions → Modelos → Run workflow*) |

La sincronización de datos hace commit en `main` solo si algo cambió (un dato, o el día en que se revisó
cada fuente), y ese commit dispara la publicación. Las credenciales del Banco Central están como *secrets* del repositorio
(`BCCH_USER`, `BCCH_PASSWORD`).

Los modelos de series de tiempo son un proceso aparte: la sincronización publica los datos sin esperarlos
y después `modelos.yml` revisa si alguna de sus variables tiene un dato nuevo o un dato pasado corregido
(o un cambio de código o de configuración que aún no se publicó, o si hay que borrar el archivo de una
variable retirada). Si no hay nada pendiente, termina ahí (pasa casi siempre: la inflación cambia una vez al mes); si hay, estima
esas variables con el gold nuevo (con sus propias dependencias, `requirements-modelos.txt`). También hace
commit solo si un modelo cambió. Si una variable no se puede
estimar, queda su archivo anterior y la corrida queda en rojo. Como los dos flujos publican en `main`,
cada uno reintenta el push hasta 3 veces si el otro publicó justo antes.

## Agregar una serie nueva

1. Agregarla en `config/series/bcch.yaml`, en `nacionales` (o en las plantillas si es regional): código del
   Banco Central, frecuencia y textos del catálogo, todo en la misma entrada. El código se busca con
   `python python/buscar_series.py palabras del título` (o *Actions → Buscar series BCCh*).
2. `npm run catalogo:documento` regenera `docs/catalogo.md` con la serie nueva; después
   `python -m pytest python/tests` revisa que la entrada esté completa (`test_config.py`) y que el
   documento esté al día.
3. Agregar su clave en `src/data/seriesKeys.js` y usarla desde el componente.
4. Bajar los datos: `npm run sync-data`, `npm run construir-gold` y otra vez `npm run catalogo:documento`
   en local (con el entorno de Python activo; el mismo orden que la sincronización automática), o hacer
   merge y esperar la sincronización automática.
5. `npm test` confirma que la clave existe en el JSON.

## Dónde se cambia cada cosa

Lo que se puede querer ajustar sin tocar el código está en la carpeta `config/` (ver `config/README.md`):
direcciones y tolerancias de cada fuente (`fuentes.yaml`), series (`series/`), partidas de la DIPRES
(`dipres.yaml`) y umbrales del semáforo (`semaforo.yaml`). Las credenciales van en `.env`
(ver `.env.example`), nunca en el repositorio.

## Finanzas públicas (DIPRES)

La DIPRES publica el informe de ejecución del Gobierno Central unas tres o cuatro semanas después
de cada trimestre. Cada sincronización busca el Excel "Informes de Ejecución Presupuestaria" más
reciente en https://www.dipres.gob.cl/598/w3-propertyvalue-15492.html y lo importa: reemplaza los
meses de ese año y deja los demás. Mientras no haya un informe nuevo, los datos quedan iguales.

El importador revisa que cada partida sea igual a la suma de sus componentes. Si la DIPRES cambia
el formato del Excel, termina con un error que dice qué fila no encontró o qué suma no cuadra, y no
toca el archivo de datos (en *Actions → Data Sync* el paso "Descargar todas las fuentes" queda con
aviso). En ese caso se puede importar a mano un archivo descargado, con el entorno de Python activo:
`npm run import-dipres -- ~/Descargas/archivo.xlsx` (se pueden pasar varios, por ejemplo para
corregir años anteriores).

## Si algo sale mal

- **CI en rojo**: abrir el run en *Actions* y ver qué paso falló; correr el mismo comando en local
  (`npm run lint`, `npm test`, `npm run build`, `npm run test:navegador`).
- **Producción rota después de un merge**: en Vercel, *Deployments*, elegir la publicación anterior
  y usar *Promote to Production* (vuelve atrás en segundos). Después corregir con calma en una rama.
- **Issue "Avisos de datos" abierto**: lo abre la sincronización cuando una serie está atrasada, perdió
  datos o tuvo un salto raro (ver `config/calidad.yaml`). Cada aviso dice qué serie y por qué. Si es
  normal (por ejemplo, una serie que el Banco Central dejó de publicar), se ajusta el umbral o se agrega
  una excepción en `config/calidad.yaml`; el issue se cierra solo en la corrida siguiente sin avisos.
  `npm run calidad` arma un informe nuevo en local: los recortes y revisiones solo cuentan los cambios
  detectados ese mismo día, así que para ver el aviso de una corrida pasada hay que mirar el issue o el
  resumen de esa corrida en *Actions*.
- **Los datos no se actualizan**: revisar el run de *Data Sync* en *Actions*. Si dice "Demasiadas
  series fallaron", la API del Banco Central o las credenciales tuvieron un problema; el sitio sigue
  mostrando los últimos datos buenos.

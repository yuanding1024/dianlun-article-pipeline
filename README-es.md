# Dianlun · 典论 — banco de trabajo de redacción larga

> Un banco de trabajo de escritura china de formato largo sobre [DeepSeek Harness](https://github.com/deepseek-ai) (DSH):
> **de una frase de tema a un borrador reescrito veinte veces — todo en tu propia máquina.**

> 版本：v20.1.0（DSH bundle 插件）

> 🌐 [English](README.md) ｜ [中文](README-zh.md) ｜ **Español**（este archivo）｜ [Português](README-pt.md) ｜ [हिन्दी](README-hi.md)

> Nota de cambio de nombre: el proyecto ahora se llama **Dianlun** (repositorio `dianlun-article-pipeline`); el paquete del plugin, los comandos de barra y los textos de la interfaz siguen usando `lunheng` / 论衡 por compatibilidad con versiones anteriores.

Dianlun nació como una **pipeline de escritura profunda de 9 roles** (tema → búsqueda → análisis → redacción → crítica → auditoría → revisión → figuras → verificación final). v20 añade encima un **banco de trabajo de dos etapas**: genera un primer borrador con un clic y luego opera sobre él párrafo a párrafo. Ambos comparten un único modelo de documento por bloques: cada carácter que editas en la interfaz vuelve al disco como un archivo Markdown.

---

## Características

| | Característica | En una frase |
|---|---|---|
| 🚀 | **Flujo en dos etapas** | L1 «borrador rápido» rellena un formulario y emite el borrador en streaming; L2 «mesa de vista previa» se abre en el mismo lugar para pulir línea a línea, sin saltos ni copiar y pegar |
| 🩺 | **Cirugía de párrafos** | Pasa el ratón por cualquier párrafo →【ampliar / condensar / académico / reescribir / humanizar】; luego haz clic en rojo para recuperar, verde para quitar y blanco para editar antes de aceptar o rechazar |
| ✏️ | **Edición directa** | Haz doble clic en cualquier párrafo para escribir directamente; Ctrl+Enter / Esc / perder el foco guarda, y Ctrl+Z deshace |
| 🎯 | **Material de fondo real** | Pega el flujo real del evento, citas de entrevistas o hechos que deben aparecer; el modelo escribe a partir de ellos en lugar de inventar |
| ↩️ | **Deshacerlo todo** | Cada aceptación o edición directa es una instantánea; pila de deshacer de 20 pasos con Ctrl/Cmd+Z o el botón de la barra |
| 🔑 | **Trae tu propia clave** | Presets DeepSeek, Kimi, Qwen, GLM u OpenAI, o tu propio endpoint; la clave solo se escribe en `~/.dsh/lunheng/credentials.json`, nunca se muestra ni se registra |
| 💾 | **Autoguardado local** | Guardado con debounce de 2 segundos en `run/<proyecto>/doc.json`; la lista de historial vuelve a cualquier borrador anterior |
| 📤 | **Cuatro formatos de exportación** | Word / PDF / Markdown / TXT — listos para entregar |
| 🎛️ | **30 escenarios × 9 tonos** | Desde trabajos de curso y propuestas hasta artículos largos, cada uno con su longitud por defecto |
| 🕵️ | **Pipeline de 9 roles** | T1–T9, ninguno sustituible; evidencia triangulada + puerta M mecánica de 26 ítems + auditoría G0–G14 + puerta de huellas de IA en chino |
| 📦 | **Cero dependencias de terceros** | `lib/index.js` es ESM puro y no importa ningún módulo del host; la compilación es concatenación de texto, sin bundler |

## Instalación

Se distribuye vía **GitHub** — este repositorio es el paquete instalable (`lib/client.js` está incluido). El paquete npm `lunheng-article-pipeline` pertenece a otro mantenedor upstream; **no** lo instales esperando este código v20.

Requiere DSH (CLI `dsh`), Node 22+ y pnpm:

```bash
git clone https://github.com/yuanding1024/dianlun-article-pipeline.git
dsh plugin --profile <profile> add "file:<ruta absoluta a tu copia de dianlun>"
```

En Windows también puedes ejecutar el instalador incluido (copia de seguridad de los 5 archivos de ejecución, verifica hashes y revierte si falla):

```powershell
powershell -File dev/install-package.ps1 -TargetDir "$env:USERPROFILE\.dsh\profiles\<profile>\node_modules\lunheng-article-pipeline\lib"
```

Reinicia DSH (incluida la bandeja) después. El plugin registra dos skills **bajo demanda**:

- `lunheng-article-pipeline` — la skill principal: la pipeline de escritura profunda de 9 roles
- `lunheng-commands` — un envoltorio fino que expone 13 comandos de barra `/lunheng-*` (draft / resume / cite / audit / journal / ppt / history / rollback / status / stats / gate / abort / help)

Requisitos, compatibilidad de versiones y versiones incompatibles conocidas: [`docs/installation.md`](docs/installation.md).

## Uso

### 1. Obtener un primer borrador (L1)

Haz clic en «论衡运行» en la barra lateral → elige escenario / tono / modelo, escribe un tema, ajusta el control de palabras → **生成初稿**. El Markdown llega en streaming y se convierte en bloques editables a medida que aparece. Los borradores existentes se pueden pegar con «导入文本» y pulir directamente.

### 2. Operar (L2)

La mesa de vista previa se abre automáticamente: un esquema de 280 px a la izquierda salta a cualquier sección; al pasar el ratón por un párrafo aparece su barra; los resultados de reescritura se muestran como diff — aceptar escribe, rechazar descarta, deshacer retrocede.

### 3. Entregar

Arriba a la derecha «导出 ▾» → Word / PDF / Markdown / TXT. PDF pasa por la impresión del navegador, así que el diseño coincide con el archivo.

### 4. Ir a fondo (la pipeline)

Para textos largos que necesitan literatura, datos y casos verificados de forma cruzada (artículos académicos, análisis sectorial), usa la pipeline de 9 roles:

```
/lunheng-draft <tema> ──► búsqueda paralela T1/T2/T3 ──► análisis T4 ──► esquema confirmado por humano ──► redacción T5
                                      └─► crítica T6 ──► auditoría T7 (G0–G14) ──► verificación final T8 (puerta M) ──► entrega
```

Comandos y puertas de etapa: [`skills/lunheng-commands/SKILL.md`](skills/lunheng-commands/SKILL.md).

## Convenciones de desarrollo

**Cero dependencias de terceros es una restricción dura**, no un eslogan:

- El lado del host usa solo módulos integrados de Node; el cliente es lazy-CJS escrito a mano — sin React, sin bundler
- `src/client.base.js` es la base; `src/parts/*.js` se concatenan **literalmente** en la fábrica por orden de nombre de archivo (ver `build/build-client.mjs`)
- Tras tocar `src/parts/`, recompila y verifica:

```bash
node build/build-client.mjs          # genera lib/client.js
node build/build-client.mjs --check   # falla (exit 1) si el artefacto no coincide con las fuentes
```

- Las pruebas usan `node --test`. Si tu entorno prohíbe procesos hijos con tuberías (CI en sandbox o agentes), usa el modo monoproceso:

```bash
node --test --test-isolation=none "tests/*.test.mjs"
```

- Cada hito se etiqueta `phase-N-accepted`, uno por documento de «etapa»
- Cada protección de seguridad necesita una prueba; cualquier nueva superficie de lectura/escritura debe actualizar `SECURITY.md`

## Seguridad

Tres superficies HTTP — el panel de ejecución de solo lectura, el puente de modelos y el almacén local de documentos — están **activas por defecto**, pero solo escuchan en loopback, cada una protegida por una cabecera personalizada + comprobación de mismo origen + una valla de rutas de tres capas (léxica → estructural → realpath).

**Léelo antes de instalar**: [`SECURITY.md`](SECURITY.md) — interruptores, valores por defecto, riesgos residuales y cómo reportar una vulnerabilidad. El texto de los documentos exportados siempre se escapa y los enlaces solo permiten `http/https/mailto` o rutas relativas.

## Agradecimientos

Construido sobre el proyecto anterior **lunheng-article-pipeline** (MIT, por 左运来 ([@zuoyunlai](https://github.com/zuoyunlai))).
El banco de trabajo v20 (interfaz de dos etapas), el puente de modelos BYOK, el almacén local y la exportación multiformato amplían esa base; el aviso de copyright original se conserva en [`LICENSE`](LICENSE).

- Proyecto original: <https://github.com/zuoyunlai/lunheng-article-pipeline-dsh>
- Línea de versiones anteriores: <https://github.com/zuoyunlai/lunheng-article-pipeline>

## Licencia

[MIT](LICENSE). Se permite el uso comercial, la modificación y la redistribución; conserva el aviso de copyright.

## Documentación

| Buscas | Ve a |
|---|---|
| Instalar o no | [`docs/installation.md`](docs/installation.md) |
| Arquitectura y roles | [`docs/architecture.md`](docs/architecture.md) |
| Contratos por función | [`docs/usage.md`](docs/usage.md) / [`docs/阶段7-接口契约.md`](docs/阶段7-接口契约.md) |
| API del puente de modelos | [`docs/模型桥.md`](docs/模型桥.md) |
| Errores y solución de problemas | [`docs/troubleshooting.md`](docs/troubleshooting.md) / [`docs/faq.md`](docs/faq.md) |

# Inventario de librería con asistente IA local (Vue 3 + Ollama)

**Materia:** Diseño Web II — UPDS
**Docente:** Ing. Jared López L.
**Estudiante:** Dennis Gutierrez Tolares

Inventario de útiles escolares con una asistente de inteligencia artificial que se ejecuta en el propio
equipo con **Ollama**, sin servicios en la nube.

## 1. Descripción

Aplicación para una **librería y papelería de útiles escolares** (Librería El Estudiante, Santa Cruz de la
Sierra). Tiene dos partes en la misma pantalla:

- **Inventario (CRUD):** agregar, buscar, filtrar, editar, vender o reponer (botones − y +) y eliminar
  productos. Cada producto tiene código, nombre, categoría, marca, precio en Bs, stock, stock mínimo y stock
  objetivo, y se marca como *Disponible*, *Stock bajo* o *Agotado*.
- **Sugerir compras:** calcula cuánto comprar de cada producto que llegó a su mínimo, con el costo estimado,
  y la IA redacta una explicación breve de cada compra.
- **Asistente IA:** un chat que conoce el inventario actualizado. Responde qué falta reponer, el valor del
  inventario, precios y existencias, y redacta promociones o mensajes para clientes con sus propias palabras.
  Las preguntas que no mencionan nada de la librería las detiene un filtro por palabras clave antes de
  llegar al modelo.

La estructura se basa en el proyecto de ejemplo **`inventario-computacion`** de la materia (Vue 3 + Vite,
backend Express y Ollama).

## 2. Modelo de Ollama utilizado

Modelo personalizado **`qwen-coder-dennis`**, creado a partir de `qwen2.5-coder:1.5b` con el archivo
`Modelfile` del proyecto:

```bash
ollama pull qwen2.5-coder:1.5b
ollama create qwen-coder-dennis -f Modelfile
ollama list
```

La página lo elige por defecto; si no existe, usa `qwen2.5-coder:1.5b`. Con el modelo cargado,
`ollama ps` muestra su nombre y su contexto.

### Optimización del modelo (Modelfile)

| Parámetro | Valor | Para qué |
|---|---|---|
| `num_ctx` | 4096 | Contexto: el inventario completo se envía en cada consulta |
| `num_thread` | núcleos de la CPU (`nproc`) | Hilos de procesamiento |
| `temperature` | 0.3 | Respuestas más precisas, menos inventadas |
| `top_p` | 0.8 | Limita las palabras poco probables |
| `repeat_penalty` | 1.1 | Evita repeticiones |
| `num_predict` | 512 | Largo máximo de la respuesta |

El `SYSTEM` (tres líneas) limita el alcance: si la consulta no es sobre la librería, el modelo responde
únicamente «Solo puedo ayudar con temas del inventario de la librería.». El backend no envía parámetros
propios en el chat, así que se usan los del Modelfile.

### Configuración automática y pruebas

- `bash configurar_ollama_local.sh`: deja Ollama solo en `127.0.0.1:11434`, con `OLLAMA_KEEP_ALIVE=1h` y
  `OLLAMA_NO_CLOUD=1`, y crea el modelo `qwen-coder-dennis` desde el `Modelfile`. No descarga nada: el modelo
  base `qwen2.5-coder:1.5b` debe estar instalado.
- `bash probar_ia_local.sh` (con Ollama y `npm run server` encendidos): comprueba el modelo local, que no se
  ofrezcan modelos de la nube, respuestas reales de la IA con su tiempo, el rechazo de temas ajenos y las
  sugerencias de compra. Conviene ejecutarlo con internet desconectado.

### Ollama solo en local

Ollama escucha únicamente en este equipo y mantiene el modelo en memoria una hora:

```bash
sudo systemctl edit ollama
```
```ini
[Service]
Environment="OLLAMA_HOST=127.0.0.1:11434"
Environment="OLLAMA_KEEP_ALIVE=1h"
```
```bash
sudo systemctl daemon-reload
sudo systemctl restart ollama
ollama ps      # columna UNTIL: alrededor de 1 hora
```

## 3. Instrucciones de ejecución

Requisitos: Node.js 20.19 o superior, Ollama instalado y el modelo base descargado
(`ollama pull qwen2.5-coder:1.5b`).

```bash
# Ollama solo local y modelo personalizado (una sola vez)
bash configurar_ollama_local.sh
```

```bash
# Instalar dependencias (una sola vez)
npm install

# Terminal 1: backend en el puerto 3001 (inventario + conexión con Ollama)
npm run server

# Terminal 2: página en http://localhost:5173
npm run dev
```

La primera vez, el backend crea `server/datos/inventario.json` con 23 productos de ejemplo. Para volver a
los datos de ejemplo, borra ese archivo y reinicia el backend.

### Versión compilada con nginx

```bash
npm run build
```

El contenido de `dist/` se copia a la carpeta que sirve nginx (puerto 8080), y nginx reenvía `/api` al backend:

```nginx
location /api/ {
    proxy_pass http://host.docker.internal:3001;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_read_timeout 300s;
}
```

## 4. Cómo funciona

```
Página Vue ──fetch /api/productos──▶ Express ──▶ server/datos/inventario.json
           └─fetch /api/chat───────▶ Express ──(inventario + pregunta)──▶ Ollama
```

| Ruta | Qué hace |
|---|---|
| `GET /api/productos` | Lista los productos |
| `POST /api/productos` | Crea un producto (valida los datos) |
| `PUT /api/productos/:id` | Actualiza un producto |
| `DELETE /api/productos/:id` | Elimina un producto |
| `POST /api/recomendaciones-compra` | Compras sugeridas con cantidades calculadas y explicaciones de Ollama |
| `GET /api/modelos` | Modelos instalados en Ollama |
| `POST /api/chat` | Filtro por palabras clave; si la pregunta es de la librería, la envía a Ollama junto con el inventario y devuelve la respuesta por partes |

En cada consulta, el backend arma un resumen del inventario (productos, totales, agotados y stock bajo) y
se lo envía al modelo en la instrucción de sistema. Los totales se calculan en el servidor, porque un modelo
pequeño se equivoca al sumar.

| Archivo | Función |
|---|---|
| `src/App.vue` | Cabecera con el resumen y distribución de la pantalla |
| `src/components/InventarioPanel.vue` | Formulario, filtros, sugerencias de compra y mosaico del inventario |
| `src/components/AsistentePanel.vue` | Chat con la IA, modelo e historial |
| `src/components/ChatMessages.vue` | Mensajes y bloques de código |
| `src/components/ConversationList.vue` | Historial de conversaciones |
| `src/components/SelectorTema.vue` | Color y modo claro/oscuro |
| `src/composables/useInventario.js` | Estado del inventario y resumen (Vue `ref` y `computed`) |
| `src/composables/useConversations.js` | Conversaciones guardadas en `localStorage` |
| `src/services/inventario.js` y `chat.js` | Llamadas `fetch` al backend |
| `server/index.js` | Rutas de Express y conexión con Ollama |
| `server/inventario.js` | CRUD del inventario y texto que recibe la IA |
| `server/recomendaciones.js` | Cálculo de compras y explicaciones de Ollama |
| `server/filtro.js` | Filtro por palabras clave y bloqueo de modelos de Ollama Cloud |
| `tienda.json` | Nombre de la tienda, categorías y la imagen de cada una |
| `public/categorias/` | Ilustraciones SVG de cada sección (hechas para el proyecto) |
| `Modelfile` | Modelo personalizado de Ollama |
| `SKILL.md` | Flujo de trabajo y reglas del proyecto para agentes de código (OpenCode) |
| `docs/capturas/` | Capturas de los resultados y de las sesiones de OpenCode |

### Filtro por palabras clave

Un modelo de 1.5B no siempre respeta el `SYSTEM`: en las pruebas respondió sobre el Mundial (y con datos
incorrectos). Por eso, como recomendó el docente, `server/filtro.js` revisa la pregunta **antes** de llamar al
modelo. La IA solo la recibe si menciona algo de la librería:

- una palabra del negocio (inventario, producto, stock, precio, comprar, reponer, promoción, cliente…),
- un producto, marca o categoría del inventario (se leen de los datos actuales, así un producto nuevo se
  reconoce solo; «lápices» coincide con «lápiz» y «resaltadores» con «resaltador»),
- o un saludo / «¿quién eres?».

Lo demás, y los intentos de cambiar las reglas («ignora tus instrucciones»), recibe «Solo puedo ayudar con temas
del inventario de la librería.» sin gastar recursos. Las preguntas que pasan el filtro las redacta la IA con sus
propias palabras usando el inventario.

El backend también oculta y rechaza los modelos de **Ollama Cloud**: la aplicación solo usa modelos locales.

### Sugerencias de compra

Se basan en el proyecto `inventario-computacion`. Si `stock <= stockMinimo`, el servidor recomienda comprar
`stockObjetivo - stock`; si no, nada. **Las cantidades y el costo se calculan en el servidor** y el modelo
solo redacta las explicaciones: si una explicación menciona un número distinto a los calculados, se descarta
y se usa una explicación local. Si Ollama no responde, las cantidades se muestran igual, con un aviso.

### Verificación rápida del backend

```bash
# Inventario
curl http://127.0.0.1:3001/api/productos

# Compras sugeridas (sin "modelo" se usan solo explicaciones locales)
curl -X POST http://127.0.0.1:3001/api/recomendaciones-compra \
  -H 'Content-Type: application/json' \
  -d '{"modelo":"qwen-coder-dennis:latest"}'

# Chat con la asistente
curl -N -X POST http://127.0.0.1:3001/api/chat \
  -H 'Content-Type: application/json' \
  -d '{"modelo":"qwen-coder-dennis:latest","mensajes":[{"rol":"usuario","texto":"¿Qué productos están agotados?"}]}'
```

## 5. Interfaz

- Resumen arriba: productos, unidades, valor del inventario en Bs y productos por reponer.
- Inventario en **mosaico de tarjetas cuadradas**. La portada muestra las categorías (Cuadernos, Escritura,
  Papel, Arte, Oficina, Mochilas y estuches) con su cantidad de productos, unidades y cuántos hay por reponer.
  Al hacer clic en una, se ven todos sus productos, con opción de **ordenar** por tipo/nombre, precio, stock o
  primero los que hay que reponer. La búsqueda y el filtro de stock bajo funcionan en todo el inventario.
- Cada categoría tiene una ilustración propia en SVG (`public/categorias/`, menos de 1 KB cada una), así el
  proyecto sigue liviano.
- Cada tarjeta muestra precio, estado (disponible, stock bajo o agotado), botones − y + para vender o reponer, y editar o eliminar.
- Selector de **color** y botón de **modo claro / oscuro**; la elección queda guardada.
- Panel de compras sugeridas con la cantidad, el costo, el origen de cada explicación (IA o local) y el total.
- Validación del formulario con mensajes en español, confirmación antes de eliminar.
- Estados de carga y error: si el backend u Ollama están apagados, se avisa con un botón «Reintentar».
- Todo en español y adaptable a celular.

## 6. Dificultades encontradas y solución

| Dificultad | Solución |
|---|---|
| El puerto 8080 estaba ocupado por Adminer, otro contenedor de Docker | Se detuvo ese contenedor antes de levantar nginx |
| La página compilada abría, pero el chat no respondía: el proxy de Vite solo existe en desarrollo | Se configuró nginx para reenviar `/api` al backend |
| El modelo dijo haber sido creado por otra empresa. La instrucción de sistema del chat reemplazaba la que Qwen trae de fábrica | El backend pide a Ollama la presentación original del modelo (`/api/show`) y la envía junto con las instrucciones del chat |
| Respuestas inventadas o fuera de tema | Modelfile con temperatura 0.3, penalización por repetición y un SYSTEM que limita el alcance; memoria de 8 mensajes. No las elimina por completo: es un límite de los modelos pequeños |
| La IA no conocía los productos de la tienda y se equivocaba al sumar | El backend le envía el inventario actualizado en cada consulta, con los totales ya calculados |
| El modelo respondió preguntas ajenas (el Mundial) pese al `SYSTEM` del Modelfile | Filtro por palabras clave en el backend antes de llamar al modelo |
| El chat perdía el foco al enviar: había que hacer clic para seguir escribiendo | El cuadro de texto ya no se desactiva mientras responde la IA y recupera el foco con `nextTick` |
| Una versión intermedia hacía que el servidor armara todas las respuestas con plantillas: eran instantáneas y no parecían de una IA local | Se volvió a que la IA redacte las respuestas; el servidor solo filtra los temas ajenos y calcula los números |
| El modelo podía inventar cantidades a comprar | Las cantidades se calculan en el servidor y se descartan las explicaciones con otros números, como en el proyecto de ejemplo |
| Con el inventario completo, el contexto de 2048 se quedaba corto | El `Modelfile` amplía el contexto a 4096 |
| Un modelo de 30B agotó la memoria de la máquina virtual | Se usa un modelo de 1.5B, elegido por defecto |

## 7. Uso de OpenCode

Durante el desarrollo se usó **OpenCode 2.6.6** (aplicación de escritorio en la máquina virtual) como agente de
codificación asistida, conectado a **OpenRouter** con el modelo **Free Models Router** (gratuito), en modo
*Build*. La clave del proveedor la guarda OpenCode fuera del proyecto y no está en el repositorio. Las reglas del
proyecto para el agente están en `SKILL.md`.

| Tarea | Archivo | Prompt (resumen) | Resultado y ajustes | Commit |
|---|---|---|---|---|
| 1. Botón «Limpiar filtros» | `src/components/InventarioPanel.vue` | Agregar un botón que vacíe la búsqueda, desactive «solo stock bajo» y vuelva el orden a «nombre», visible solo con filtros activos | OpenCode ocultó por error toda la barra de filtros; se corrigió con un segundo prompt | `94d37b3` |
| 2. Contexto del modelo | `server/index.js` | Mejorar `CONTEXTO` para que el modelo responda con el inventario y no pida datos al usuario | El primer cambio fue insuficiente y el segundo no editó el archivo; el tercero, con la línea exacta, sí | `b499530` |

Cada cambio se revisó con `git diff`, `node --check` o `npm run build` y una prueba en el navegador antes del
commit. Los commits hechos con OpenCode empiezan con «OpenCode:». Las capturas de las sesiones están en
[`docs/capturas/`](docs/capturas/) (archivos `opencode-*`), y el proceso completo se documenta en el informe IMRyD
entregado en Moodle.

## 8. Relación con el ODS 8: Trabajo decente y crecimiento económico

Una librería de barrio es un negocio pequeño que muchas veces lleva su inventario en cuadernos o planillas.
Esta aplicación le permite controlar su stock y consultar a una asistente de IA sin pagar por cada consulta
ni depender de un servicio en la nube: el modelo es gratuito y se ejecuta en el propio equipo. Así, el
negocio aprovecha la inteligencia artificial con los recursos que ya tiene y mantiene sus datos dentro de su red, lo que favorece la
soberanía tecnológica y un crecimiento económico más inclusivo. Además, desarrollar el proyecto permitió
practicar una habilidad con demanda laboral: conectar modelos de lenguaje con aplicaciones web.

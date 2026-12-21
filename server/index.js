import express from 'express'
import { actualizar, crear, eliminar, inventarioParaIA, listar, tienda } from './inventario.js'
import { sugerirCompras } from './recomendaciones.js'
import { FUERA_DE_TEMA, esModeloRemoto, esTemaAjeno } from './filtro.js'

const HOST = '0.0.0.0'
const PORT = Number(process.env.PORT) || 3001
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434'
const OLLAMA_TIMEOUT_MS = 120_000
const MAX_MENSAJES = 8 // últimos mensajes que se envían al modelo (memoria)
const MAX_TEXTO = 4000 // caracteres máximos por mensaje

// Datos de la tienda que acompañan al inventario en cada consulta.
// El alcance, la respuesta fija y los parámetros (temperatura, contexto, etc.) están en el Modelfile.
const CONTEXTO = `Datos de ${tienda.nombre} (${tienda.ciudad}, Bolivia). Precios en ${tienda.moneda}.\nEstos son los datos actuales del inventario: responde solo con ellos y nunca le pidas datos al usuario.`

/**
 * El SYSTEM del Modelfile (quién es y qué temas atiende) se pierde si enviamos otra
 * instrucción de sistema: Ollama la reemplaza. Por eso lo pedimos a Ollama (/api/show)
 * y lo enviamos primero, seguido del inventario.
 */
async function obtenerPresentacion(modelo) {
  const basica = `Eres ${modelo}, un modelo de lenguaje.`

  try {
    const response = await fetch(`${OLLAMA_URL}/api/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelo }),
      signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) return basica

    const data = await response.json()
    return String(data?.system ?? '').trim() || basica
  } catch {
    return basica
  }
}

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '256kb' }))

/**
 * Convierte bytes a un texto corto en GB (ej. "1.0 GB").
 */
function formatearTamano(bytes) {
  const numero = Number(bytes)
  if (!Number.isFinite(numero) || numero <= 0) return ''
  return `${(numero / 1_000_000_000).toFixed(1)} GB`
}

/**
 * Solo conserva los mensajes válidos: rol "usuario" o "asistente" y texto no vacío.
 */
function normalizarMensajes(mensajes) {
  if (!Array.isArray(mensajes)) return []

  return mensajes
    .filter((m) => m && typeof m === 'object')
    .map((m) => ({
      rol: m.rol === 'asistente' ? 'asistente' : 'usuario',
      texto: String(m.texto ?? '').trim().slice(0, MAX_TEXTO),
    }))
    .filter((m) => m.texto)
    .filter(
      (m) =>
        m.rol === 'usuario' ||
        (!m.texto.startsWith('⚠️') && m.texto !== '(Respuesta detenida)'),
    )
    .slice(-MAX_MENSAJES)
}

/**
 * Título local: las primeras palabras del mensaje.
 */
function tituloLocal(texto) {
  const limpio = String(texto ?? '').replace(/\s+/g, ' ').trim()
  if (!limpio) return 'Nueva conversación'
  return limpio.length > 40 ? `${limpio.slice(0, 40)}…` : limpio
}

/**
 * Lista de modelos instalados en Ollama.
 */
app.get('/api/modelos', async (_req, res) => {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) {
      throw new Error(`Ollama respondió con estado ${response.status}.`)
    }

    const data = await response.json()
    // Solo modelos instalados en este equipo (se ocultan los de Ollama Cloud)
    const modelos = (Array.isArray(data?.models) ? data.models : [])
      .filter((m) => !esModeloRemoto(m))
      .map((m) => ({
      nombre: String(m.name),
      tamano: formatearTamano(m.size),
      parametros: String(m.details?.parameter_size ?? ''),
    }))

    res.json({ modelos })
  } catch (error) {
    console.warn('No se pudo obtener la lista de modelos:', error.message)
    res.status(503).json({
      modelos: [],
      error: 'No se pudo contactar con Ollama. Verifica que esté encendido (ollama list).',
    })
  }
})

/**
 * Chat: envía la conversación a Ollama y devuelve la respuesta por partes.
 * Cada línea de la respuesta es un JSON: {"texto":"..."} y al final {"fin":true}.
 */
app.post('/api/chat', async (req, res) => {
  const modelo = String(req.body?.modelo ?? '').trim().slice(0, 100)
  const mensajes = normalizarMensajes(req.body?.mensajes)

  if (!modelo) {
    res.status(400).json({ error: 'Debes elegir un modelo.' })
    return
  }
  if (mensajes.length === 0 || mensajes[mensajes.length - 1].rol !== 'usuario') {
    res.status(400).json({ error: 'La conversación debe terminar con un mensaje del usuario.' })
    return
  }
  if (esModeloRemoto(modelo)) {
    res.status(400).json({ error: 'Solo se permiten modelos locales de Ollama.' })
    return
  }

  // Filtro por palabras clave: lo claramente ajeno no llega al modelo
  if (esTemaAjeno(mensajes[mensajes.length - 1].texto)) {
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
    res.end(`${JSON.stringify({ texto: FUERA_DE_TEMA })}\n${JSON.stringify({ fin: true })}\n`)
    return
  }

  const presentacion = await obtenerPresentacion(modelo)

  // Si el navegador cancela (botón "Detener"), también cancelamos la petición a Ollama
  const cancelar = new AbortController()
  res.on('close', () => {
    if (!res.writableFinished) cancelar.abort()
  })

  let response
  try {
    response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo,
        stream: true,
        messages: [
          {
            role: 'system',
            content: `${presentacion}\n\n${CONTEXTO}\n${inventarioParaIA()}`,
          },
          ...mensajes.map((m) => ({
            role: m.rol === 'asistente' ? 'assistant' : 'user',
            content: m.texto,
          })),
        ],
      }),
      signal: AbortSignal.any([cancelar.signal, AbortSignal.timeout(OLLAMA_TIMEOUT_MS)]),
    })
  } catch (error) {
    console.warn('No se pudo contactar con Ollama:', error.message)
    res.status(503).json({
      error: 'No se pudo contactar con Ollama. Verifica que esté encendido.',
    })
    return
  }

  if (!response.ok) {
    res.status(502).json({ error: `Ollama respondió con estado ${response.status}.` })
    return
  }

  // Reenviamos la respuesta al navegador a medida que llega
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pendiente = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      pendiente += decoder.decode(value, { stream: true })
      const lineas = pendiente.split('\n')
      pendiente = lineas.pop() // la última línea puede estar incompleta

      for (const linea of lineas) {
        if (!linea.trim()) continue
        try {
          const parte = JSON.parse(linea)
          const texto = parte?.message?.content
          if (texto) res.write(`${JSON.stringify({ texto })}\n`)
        } catch {
          // línea inválida: se ignora
        }
      }
    }
    res.end(`${JSON.stringify({ fin: true })}\n`)
  } catch (error) {
    if (cancelar.signal.aborted) return // el usuario detuvo la respuesta
    console.warn('La respuesta de Ollama se interrumpió:', error.message)
    res.end(`${JSON.stringify({ error: 'La respuesta se interrumpió.' })}\n`)
  }
})

// ---------- Inventario (CRUD) ----------

app.get('/api/tienda', (_req, res) => {
  res.json(tienda)
})

app.get('/api/productos', (_req, res) => {
  res.json({ productos: listar() })
})

app.post('/api/productos', (req, res) => {
  const { producto, error } = crear(req.body)
  if (error) {
    res.status(400).json({ error })
    return
  }
  res.status(201).json({ producto })
})

app.put('/api/productos/:id', (req, res) => {
  const { producto, error, noExiste } = actualizar(Number(req.params.id), req.body)
  if (noExiste) {
    res.status(404).json({ error: 'El producto ya no existe.' })
    return
  }
  if (error) {
    res.status(400).json({ error })
    return
  }
  res.json({ producto })
})

app.delete('/api/productos/:id', (req, res) => {
  if (!eliminar(Number(req.params.id))) {
    res.status(404).json({ error: 'El producto ya no existe.' })
    return
  }
  res.json({ ok: true })
})

/**
 * Sugerencias de compra: cantidades calculadas aquí y explicadas por Ollama.
 * Body opcional: { "modelo": "qwen-coder-dennis:latest" }
 */
app.post('/api/recomendaciones-compra', async (req, res) => {
  const modelo = String(req.body?.modelo ?? '').trim().slice(0, 100)
  // Con un modelo de la nube no se llama a la IA: se usan explicaciones locales
  res.json(await sugerirCompras(esModeloRemoto(modelo) ? '' : modelo))
})

/**
 * Título de la conversación: las primeras palabras del mensaje del usuario.
 */
app.post('/api/titulo', (req, res) => {
  res.json({ titulo: tituloLocal(req.body?.texto) })
})

app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'El cuerpo de la solicitud no es JSON válido.' })
    return
  }

  console.error('Error no controlado:', error)
  res.status(500).json({ error: 'Error interno del servidor.' })
})

app.listen(PORT, HOST, () => {
  console.log(`API de ${tienda.nombre}: http://${HOST}:${PORT}/api`)
  console.log(`Ollama configurado en ${OLLAMA_URL}`)
})

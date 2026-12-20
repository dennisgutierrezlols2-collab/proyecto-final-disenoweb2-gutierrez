import { cantidadAComprar, listar } from './inventario.js'

/**
 * Sugerencias de compra (basado en el proyecto inventario-computacion).
 * El servidor calcula las cantidades; Ollama solo redacta una explicación breve.
 * Si Ollama falla, se usan explicaciones locales y las cantidades se muestran igual.
 */

const OLLAMA_CHAT_URL = `${process.env.OLLAMA_URL || 'http://127.0.0.1:11434'}/api/chat`
const OLLAMA_TIMEOUT_MS = 90_000
const MAX_EXPLICACIONES_MODELO = 6 // un modelo pequeño se pierde con muchas a la vez
const MAX_EXPLICACION = 280

function explicacionLocal(r) {
  if (r.stock === 0) {
    return `Está agotado; comprar ${r.cantidad} unidades lleva el inventario al objetivo de ${r.stockObjetivo}.`
  }
  return `Quedan ${r.stock} unidades (mínimo ${r.stockMinimo}); comprar ${r.cantidad} lleva el inventario al objetivo de ${r.stockObjetivo}.`
}

function limpiarExplicacion(valor) {
  return String(valor ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_EXPLICACION)
}

function extraerJSON(texto) {
  const inicio = texto.indexOf('{')
  const fin = texto.lastIndexOf('}')
  if (inicio === -1 || fin <= inicio) return null

  try {
    return JSON.parse(texto.slice(inicio, fin + 1))
  } catch {
    return null
  }
}

/**
 * Rechaza explicaciones con números distintos a los calculados
 * (o a los que ya forman parte del nombre, como "100 hojas").
 */
function explicacionCoherente(explicacion, r) {
  const permitidos = new Set(
    [...(r.nombre.match(/\d+/g) ?? []), r.stock, r.stockMinimo, r.stockObjetivo, r.cantidad].map(
      (numero) => String(Number(numero)),
    ),
  )

  return (explicacion.match(/\d+/g) ?? []).every((numero) => permitidos.has(String(Number(numero))))
}

async function explicarConOllama(modelo, recomendaciones) {
  const paraModelo = recomendaciones.slice(0, MAX_EXPLICACIONES_MODELO)
  const porCodigo = new Map(paraModelo.map((r) => [r.codigo, r]))

  const response = await fetch(OLLAMA_CHAT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: modelo,
      stream: false,
      options: { temperature: 0, num_predict: 400 },
      messages: [
        {
          role: 'system',
          content:
            'Eres la asistente de inventario de una librería y papelería. Recibirás compras ya calculadas. ' +
            'Escribe una explicación breve en español (máximo 20 palabras) para cada una, mencionando el stock ' +
            'actual, el mínimo y el objetivo. No cambies, recalcules ni propongas otras cantidades. ' +
            'Responde únicamente con JSON válido con la forma ' +
            '{"explicaciones":[{"codigo":"<codigo>","explicacion":"<texto>"}]}.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            compras: paraModelo.map((r) => ({
              codigo: r.codigo,
              nombre: r.nombre,
              stock: r.stock,
              stockMinimo: r.stockMinimo,
              stockObjetivo: r.stockObjetivo,
              cantidad: r.cantidad,
            })),
          }),
        },
      ],
    }),
    signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
  })

  if (!response.ok) throw new Error(`Ollama respondió con estado ${response.status}.`)

  const data = await response.json()
  const contenido = data?.message?.content
  if (typeof contenido !== 'string' || !contenido.trim()) {
    throw new Error('Ollama devolvió una respuesta vacía.')
  }

  const parsed = extraerJSON(contenido)
  if (!parsed || !Array.isArray(parsed.explicaciones)) {
    throw new Error('La respuesta de Ollama no tiene el formato esperado.')
  }

  const porId = new Map()
  for (const item of parsed.explicaciones) {
    const r = porCodigo.get(String(item?.codigo ?? ''))
    if (!r) continue
    const explicacion = limpiarExplicacion(item.explicacion)
    if (explicacion && explicacionCoherente(explicacion, r)) porId.set(r.codigo, explicacion)
  }
  return porId
}

async function sugerirCompras(modelo) {
  // Primero los agotados, luego los que tienen menos stock
  const recomendaciones = listar()
    .map((p) => ({ ...p, cantidad: cantidadAComprar(p) }))
    .filter((p) => p.cantidad > 0)
    .sort((a, b) => a.stock - b.stock)
    .map((p) => ({
      codigo: p.codigo,
      nombre: p.nombre,
      stock: p.stock,
      stockMinimo: p.stockMinimo,
      stockObjetivo: p.stockObjetivo,
      cantidad: p.cantidad,
      costo: Math.round(p.cantidad * p.precio * 100) / 100,
    }))
    .map((r) => ({ ...r, explicacion: explicacionLocal(r) }))

  let costoTotal = 0
  for (const r of recomendaciones) costoTotal += r.costo
  const resumen = {
    productos: recomendaciones.length,
    unidades: recomendaciones.reduce((total, r) => total + r.cantidad, 0),
    costo: Math.round(costoTotal * 100) / 100,
  }

  if (recomendaciones.length === 0 || !modelo) {
    return { recomendaciones, resumen, motor: 'local', modelo: null, aviso: null }
  }

  try {
    const porId = await explicarConOllama(modelo, recomendaciones)
    const usadas = porId.size > 0
    return {
      recomendaciones: recomendaciones.map((r) => ({
        ...r,
        explicacion: porId.get(r.codigo) ?? r.explicacion,
        motor: porId.has(r.codigo) ? 'ollama' : 'local',
      })),
      resumen,
      motor: usadas ? 'ollama' : 'local',
      modelo: usadas ? modelo : null,
      aviso: usadas
        ? porId.size < recomendaciones.length
          ? 'Algunas explicaciones son locales: el modelo no las escribió o mencionó cantidades distintas a las calculadas.'
          : null
        : 'Ollama no devolvió explicaciones utilizables; se muestran explicaciones locales.',
    }
  } catch (error) {
    console.warn('No se pudieron obtener explicaciones de Ollama:', error.message)
    return {
      recomendaciones,
      resumen,
      motor: 'local',
      modelo: null,
      aviso: 'No se pudo contactar con Ollama; se muestran las cantidades calculadas con explicaciones locales.',
    }
  }
}

export { sugerirCompras }

/**
 * CRUD del inventario contra el backend local (npm run server).
 */

const AVISO_BACKEND =
  'No se pudo contactar con el backend local. Inicia el servidor con «npm run server».'

async function pedir(url, opciones = {}) {
  let response
  try {
    response = await fetch(url, {
      ...opciones,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch {
    throw new Error(AVISO_BACKEND)
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    if (data?.error) throw new Error(data.error)
    if (response.status >= 500) throw new Error(AVISO_BACKEND)
    throw new Error(`El backend respondió con estado ${response.status}.`)
  }
  return data
}

async function obtenerProductos() {
  const data = await pedir('/api/productos')
  return Array.isArray(data?.productos) ? data.productos : []
}

async function crearProducto(producto) {
  const data = await pedir('/api/productos', { method: 'POST', body: JSON.stringify(producto) })
  return data.producto
}

async function actualizarProducto(id, producto) {
  const data = await pedir(`/api/productos/${id}`, { method: 'PUT', body: JSON.stringify(producto) })
  return data.producto
}

async function eliminarProducto(id) {
  await pedir(`/api/productos/${id}`, { method: 'DELETE' })
}

/**
 * Pide al backend las compras sugeridas. El modelo solo redacta las explicaciones.
 */
async function solicitarRecomendaciones(modelo) {
  return pedir('/api/recomendaciones-compra', { method: 'POST', body: JSON.stringify({ modelo }) })
}

export { actualizarProducto, crearProducto, eliminarProducto, obtenerProductos, solicitarRecomendaciones }

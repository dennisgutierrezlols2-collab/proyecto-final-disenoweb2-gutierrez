import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { productosIniciales } from './productosIniciales.js'

// Datos de la tienda (nombre, moneda y categorías), compartidos con la página
const tienda = JSON.parse(readFileSync(new URL('../tienda.json', import.meta.url), 'utf8'))

// El inventario se guarda en un archivo JSON dentro de server/datos
const CARPETA = new URL('./datos/', import.meta.url)
const ARCHIVO = new URL('./datos/inventario.json', import.meta.url)

const MAX_NOMBRE = 80
const MAX_MARCA = 40

let productos = cargar()

/**
 * Lee el archivo; si no existe, crea el inventario de ejemplo.
 */
function cargar() {
  try {
    if (existsSync(ARCHIVO)) {
      const lista = JSON.parse(readFileSync(ARCHIVO, 'utf8'))
      if (Array.isArray(lista)) return lista.map(completar)
    }
  } catch (error) {
    console.warn('No se pudo leer el inventario, se usan los datos de ejemplo:', error.message)
  }

  const lista = productosIniciales.map((p, i) => ({
    id: i + 1,
    codigo: codigoDe(i + 1),
    ...p,
    actualizado: Date.now(),
  }))
  guardar(lista)
  return lista
}

/**
 * Escribe primero un archivo temporal y luego lo renombra,
 * así el inventario nunca queda a medio guardar.
 */
function guardar(lista) {
  mkdirSync(CARPETA, { recursive: true })
  const temporal = new URL('./datos/inventario.tmp', import.meta.url)
  writeFileSync(temporal, JSON.stringify(lista, null, 2))
  renameSync(temporal, ARCHIVO)
}

/**
 * Los productos guardados antes de existir el stock objetivo
 * reciben uno por defecto: el doble del mínimo (o el stock actual, si es mayor).
 */
function completar(producto) {
  if (Number.isInteger(producto.stockObjetivo) && producto.stockObjetivo >= producto.stockMinimo) {
    return producto
  }
  return { ...producto, stockObjetivo: Math.max(producto.stockMinimo * 2, producto.stock) }
}

/**
 * Cuántas unidades comprar: si el stock llegó al mínimo, hasta completar el objetivo.
 */
function cantidadAComprar(producto) {
  if (producto.stock > producto.stockMinimo) return 0
  return Math.max(0, producto.stockObjetivo - producto.stock)
}

function codigoDe(id) {
  return `P-${String(id).padStart(3, '0')}`
}

function estadoDe(producto) {
  if (producto.stock === 0) return 'Agotado'
  if (producto.stock <= producto.stockMinimo) return 'Stock bajo'
  return 'Disponible'
}

/**
 * Revisa los datos del formulario. Devuelve { datos } o { error }.
 */
function validar(entrada = {}) {
  const nombre = String(entrada.nombre ?? '').replace(/\s+/g, ' ').trim()
  const categoria = String(entrada.categoria ?? '').trim()
  const marca = String(entrada.marca ?? '').replace(/\s+/g, ' ').trim()
  const precio = Number(entrada.precio)
  const stock = Number(entrada.stock)
  const stockMinimo = Number(entrada.stockMinimo)
  const stockObjetivo = Number(entrada.stockObjetivo)

  if (!nombre) return { error: 'Escribe el nombre del producto.' }
  if (nombre.length > MAX_NOMBRE) return { error: `El nombre admite hasta ${MAX_NOMBRE} caracteres.` }
  if (!tienda.categorias.includes(categoria)) return { error: 'Elige una categoría válida.' }
  if (marca.length > MAX_MARCA) return { error: `La marca admite hasta ${MAX_MARCA} caracteres.` }
  if (!Number.isFinite(precio) || precio < 0 || precio > 100000) return { error: 'El precio debe ser un número entre 0 y 100000.' }
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) return { error: 'El stock debe ser un número entero entre 0 y 100000.' }
  if (!Number.isInteger(stockMinimo) || stockMinimo < 0 || stockMinimo > 100000) return { error: 'El stock mínimo debe ser un número entero entre 0 y 100000.' }
  if (!Number.isInteger(stockObjetivo) || stockObjetivo > 100000) return { error: 'El stock objetivo debe ser un número entero de hasta 100000.' }
  if (stockObjetivo < stockMinimo) return { error: 'El stock objetivo no puede ser menor que el stock mínimo.' }

  const repetido = productos.some(
    (p) => p.nombre.toLowerCase() === nombre.toLowerCase() && p.id !== Number(entrada.id),
  )
  if (repetido) return { error: 'Ya existe un producto con ese nombre.' }

  return {
    datos: { nombre, categoria, marca, precio: Math.round(precio * 100) / 100, stock, stockMinimo, stockObjetivo },
  }
}

// ---------- CRUD ----------

function listar() {
  return productos
}

function crear(entrada) {
  const { datos, error } = validar(entrada)
  if (error) return { error }

  let mayor = 0
  for (const p of productos) {
    if (p.id > mayor) mayor = p.id
  }
  const nuevo = { id: mayor + 1, codigo: codigoDe(mayor + 1), ...datos, actualizado: Date.now() }
  productos = [...productos, nuevo]
  guardar(productos)
  return { producto: nuevo }
}

function actualizar(id, entrada) {
  const actual = productos.find((p) => p.id === id)
  if (!actual) return { noExiste: true }

  const { datos, error } = validar({ ...entrada, id })
  if (error) return { error }

  const producto = { ...actual, ...datos, actualizado: Date.now() }
  productos = productos.map((p) => (p.id === id ? producto : p))
  guardar(productos)
  return { producto }
}

function eliminar(id) {
  const existe = productos.some((p) => p.id === id)
  if (!existe) return false

  productos = productos.filter((p) => p.id !== id)
  guardar(productos)
  return true
}

// ---------- Texto para la IA ----------

function precioTexto(valor) {
  const numero = Number.isInteger(valor) ? String(valor) : valor.toFixed(2)
  return `${tienda.moneda} ${numero}`
}

/**
 * Resume el inventario en texto para que el modelo lo lea en cada consulta.
 * Los totales se calculan aquí: un modelo pequeño se equivoca al sumar.
 */
function inventarioParaIA() {
  let unidades = 0
  let valor = 0
  const bajos = []
  const agotados = []
  const compras = []

  const lineas = productos.map((p) => {
    unidades += p.stock
    valor += p.precio * p.stock
    const estado = estadoDe(p)
    if (estado === 'Agotado') agotados.push(p.nombre)
    if (estado === 'Stock bajo') bajos.push(`${p.nombre} (quedan ${p.stock}, mínimo ${p.stockMinimo})`)
    const comprar = cantidadAComprar(p)
    if (comprar > 0) compras.push(`${p.nombre}: comprar ${comprar}`)
    return `${p.codigo} | ${p.nombre} | ${p.categoria} | ${p.marca || '-'} | ${precioTexto(p.precio)} | stock ${p.stock} | mínimo ${p.stockMinimo} | objetivo ${p.stockObjetivo} | ${estado}`
  })

  return [
    'INVENTARIO ACTUAL (código | producto | categoría | marca | precio | stock | stock mínimo | stock objetivo | estado):',
    ...lineas,
    '',
    'RESUMEN:',
    `- Productos distintos: ${productos.length}`,
    `- Unidades en total: ${unidades}`,
    `- Valor del inventario: ${precioTexto(Math.round(valor * 100) / 100)}`,
    `- Agotados: ${agotados.length ? agotados.join('; ') : 'ninguno'}`,
    `- Con stock bajo: ${bajos.length ? bajos.join('; ') : 'ninguno'}`,
    `- Compras sugeridas (hasta el stock objetivo): ${compras.length ? compras.join('; ') : 'ninguna'}`,
  ].join('\n')
}

export { actualizar, cantidadAComprar, crear, eliminar, inventarioParaIA, listar, precioTexto, tienda }

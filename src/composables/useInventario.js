import { computed, ref } from 'vue'
import {
  actualizarProducto,
  crearProducto,
  eliminarProducto,
  obtenerProductos,
} from '../services/inventario'

// Estado compartido: la cabecera y el panel del inventario usan la misma lista
const productos = ref([])
const cargando = ref(false)
const errorCarga = ref('')

function estadoDe(producto) {
  if (producto.stock === 0) return 'agotado'
  if (producto.stock <= producto.stockMinimo) return 'bajo'
  return 'ok'
}

const resumen = computed(() => {
  let unidades = 0
  let valor = 0
  let alertas = 0

  for (const p of productos.value) {
    unidades += p.stock
    valor += p.precio * p.stock
    if (estadoDe(p) !== 'ok') alertas += 1
  }

  return { productos: productos.value.length, unidades, valor, alertas }
})

async function cargarProductos() {
  cargando.value = true
  errorCarga.value = ''
  try {
    productos.value = await obtenerProductos()
  } catch (error) {
    errorCarga.value = error.message
  } finally {
    cargando.value = false
  }
}

async function guardarProducto(datos, id = null) {
  if (id) {
    const actualizado = await actualizarProducto(id, datos)
    productos.value = productos.value.map((p) => (p.id === id ? actualizado : p))
    return actualizado
  }
  const nuevo = await crearProducto(datos)
  productos.value = [...productos.value, nuevo]
  return nuevo
}

async function quitarProducto(id) {
  await eliminarProducto(id)
  productos.value = productos.value.filter((p) => p.id !== id)
}

export { cargando, cargarProductos, errorCarga, estadoDe, guardarProducto, productos, quitarProducto, resumen }

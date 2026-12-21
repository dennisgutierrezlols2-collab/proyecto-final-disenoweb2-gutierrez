<script setup>
import { computed, onMounted, ref } from 'vue'
import tienda from '../../tienda.json'
import {
  cargando,
  cargarProductos,
  errorCarga,
  estadoDe,
  guardarProducto,
  productos,
  quitarProducto,
} from '../composables/useInventario'
import { solicitarRecomendaciones } from '../services/inventario'
import { formatPrice } from '../utils/format'

const props = defineProps({
  modelo: { type: String, default: '' },
})
const emit = defineEmits(['aviso'])

const ESTADOS = {
  ok: 'Disponible',
  bajo: 'Stock bajo',
  agotado: 'Agotado',
}

function formularioVacio() {
  return { nombre: '', categoria: '', marca: '', precio: '', stock: '', stockMinimo: '', stockObjetivo: '' }
}

// ---------- Formulario ----------
const formularioAbierto = ref(false)
const editandoId = ref(null)
const formulario = ref(formularioVacio())
const errores = ref({})
const guardando = ref(false)

// ---------- Navegación por categorías ----------
// Vacío = se muestran las categorías; con valor = los productos de esa categoría
const categoriaActiva = ref('')
const busqueda = ref('')
const soloAlertas = ref(false)
const orden = ref('nombre')

const ORDENES = [
  { id: 'nombre', texto: 'Tipo / nombre (A-Z)' },
  { id: 'precio-asc', texto: 'Precio: menor a mayor' },
  { id: 'precio-desc', texto: 'Precio: mayor a menor' },
  { id: 'stock', texto: 'Stock: menor primero' },
  { id: 'estado', texto: 'Por reponer primero' },
]

const PRIORIDAD_ESTADO = { agotado: 0, bajo: 1, ok: 2 }

function imagenDe(categoria) {
  return `/categorias/${tienda.imagenes[categoria]}`
}

function comparar(a, b) {
  if (orden.value === 'precio-asc') return a.precio - b.precio
  if (orden.value === 'precio-desc') return b.precio - a.precio
  if (orden.value === 'stock') return a.stock - b.stock
  if (orden.value === 'estado') {
    const diferencia = PRIORIDAD_ESTADO[estadoDe(a)] - PRIORIDAD_ESTADO[estadoDe(b)]
    if (diferencia !== 0) return diferencia
  }
  return a.nombre.localeCompare(b.nombre, 'es')
}

// Portada: las categorías, mientras no se busque ni se filtre
const verCategorias = computed(
  () => !categoriaActiva.value && !busqueda.value.trim() && !soloAlertas.value,
)

// ¿Hay algún filtro activo en la barra (búsqueda, alertas u orden)?
const filtrosActivos = computed(
  () => busqueda.value.trim() !== '' || soloAlertas.value || orden.value !== 'nombre',
)

// Resumen de cada categoría para las tarjetas de la portada
const categorias = computed(() =>
  tienda.categorias.map((categoria) => {
    let total = 0
    let unidades = 0
    let alertas = 0
    for (const p of productos.value) {
      if (p.categoria !== categoria) continue
      total += 1
      unidades += p.stock
      if (estadoDe(p) !== 'ok') alertas += 1
    }
    return { categoria, imagen: imagenDe(categoria), total, unidades, alertas }
  }),
)

const productosFiltrados = computed(() => {
  const texto = busqueda.value.trim().toLowerCase()

  return productos.value
    .filter((p) => {
      if (categoriaActiva.value && p.categoria !== categoriaActiva.value) return false
      if (soloAlertas.value && estadoDe(p) === 'ok') return false
      if (!texto) return true
      return [p.nombre, p.marca, p.codigo].some((valor) =>
        String(valor ?? '').toLowerCase().includes(texto),
      )
    })
    .sort(comparar)
})

const tituloLista = computed(() => {
  if (categoriaActiva.value) return categoriaActiva.value
  if (busqueda.value.trim()) return 'Resultados de la búsqueda'
  return 'Productos por reponer'
})

function abrirCategoria(categoria) {
  categoriaActiva.value = categoria
  busqueda.value = ''
}

function volverACategorias() {
  categoriaActiva.value = ''
  busqueda.value = ''
  soloAlertas.value = false
}

// Limpiar los filtros de la barra: búsqueda, alertas y orden
function limpiarFiltros() {
  busqueda.value = ''
  soloAlertas.value = false
  orden.value = 'nombre'
}

function abrirNuevo() {
  editandoId.value = null
  // Si estamos dentro de una categoría, el producto nuevo empieza en ella
  formulario.value = { ...formularioVacio(), categoria: categoriaActiva.value }
  errores.value = {}
  formularioAbierto.value = true
}

function abrirEditar(producto) {
  editandoId.value = producto.id
  formulario.value = {
    nombre: producto.nombre,
    categoria: producto.categoria,
    marca: producto.marca,
    precio: producto.precio,
    stock: producto.stock,
    stockMinimo: producto.stockMinimo,
    stockObjetivo: producto.stockObjetivo,
  }
  errores.value = {}
  formularioAbierto.value = true
}

function cerrarFormulario() {
  formularioAbierto.value = false
  editandoId.value = null
  errores.value = {}
}

// Validación en la página; el servidor vuelve a validar
function validar() {
  const f = formulario.value
  const nuevos = {}
  const esEntero = (v) => v !== '' && Number.isInteger(Number(v)) && Number(v) >= 0

  if (!String(f.nombre).trim()) nuevos.nombre = 'Escribe el nombre del producto.'
  const nombre = String(f.nombre).trim().toLowerCase()
  const repetido = productos.value.some(
    (p) => p.nombre.toLowerCase() === nombre && p.id !== editandoId.value,
  )
  if (nombre && repetido) nuevos.nombre = 'Ya existe un producto con ese nombre.'
  if (!f.categoria) nuevos.categoria = 'Elige una categoría.'
  if (f.precio === '' || !(Number(f.precio) >= 0)) nuevos.precio = 'Precio no válido.'
  if (!esEntero(f.stock)) nuevos.stock = 'Debe ser un número entero.'
  if (!esEntero(f.stockMinimo)) nuevos.stockMinimo = 'Debe ser un número entero.'
  if (!esEntero(f.stockObjetivo)) nuevos.stockObjetivo = 'Debe ser un número entero.'
  else if (esEntero(f.stockMinimo) && Number(f.stockObjetivo) < Number(f.stockMinimo)) {
    nuevos.stockObjetivo = 'No puede ser menor que el mínimo.'
  }

  errores.value = nuevos
  return Object.keys(nuevos).length === 0
}

async function guardar() {
  if (!validar()) return

  guardando.value = true
  const f = formulario.value
  const datos = {
    nombre: f.nombre,
    categoria: f.categoria,
    marca: f.marca,
    precio: Number(f.precio),
    stock: Number(f.stock),
    stockMinimo: Number(f.stockMinimo),
    stockObjetivo: Number(f.stockObjetivo),
  }

  try {
    const producto = await guardarProducto(datos, editandoId.value)
    emit('aviso', editandoId.value ? `«${producto.nombre}» se actualizó.` : `«${producto.nombre}» se agregó al inventario.`)
    cerrarFormulario()
  } catch (error) {
    emit('aviso', error.message, 'danger')
  } finally {
    guardando.value = false
  }
}

// Botones − y +: vender o reponer una unidad
async function cambiarStock(producto, cambio) {
  const stock = producto.stock + cambio
  if (stock < 0) return

  try {
    await guardarProducto({ ...producto, stock }, producto.id)
  } catch (error) {
    emit('aviso', error.message, 'danger')
  }
}

async function eliminar(producto) {
  const confirmado = window.confirm(
    `¿Eliminar «${producto.nombre}» del inventario? Esta acción no se puede deshacer.`,
  )
  if (!confirmado) return

  try {
    await quitarProducto(producto.id)
    if (editandoId.value === producto.id) cerrarFormulario()
    emit('aviso', `«${producto.nombre}» se eliminó.`, 'danger')
  } catch (error) {
    emit('aviso', error.message, 'danger')
  }
}

// ---------- Sugerencias de compra ----------
const sugerencias = ref(null)
const sugerenciasCargando = ref(false)
const sugerenciasError = ref('')

async function sugerirCompras() {
  sugerenciasCargando.value = true
  sugerenciasError.value = ''

  try {
    sugerencias.value = await solicitarRecomendaciones(props.modelo)
  } catch (error) {
    sugerencias.value = null
    sugerenciasError.value = error.message
  } finally {
    sugerenciasCargando.value = false
  }
}

function cerrarSugerencias() {
  sugerencias.value = null
  sugerenciasError.value = ''
}

onMounted(cargarProductos)
</script>

<template>
  <section class="card inventario-card" aria-labelledby="inventario-title">
    <div class="inventario-header">
      <h2 id="inventario-title">
        Inventario
        <span class="count">{{ productos.length }}</span>
      </h2>
      <div class="header-acciones">
        <button
          type="button"
          class="btn btn--ghost btn--sm"
          :disabled="sugerenciasCargando || productos.length === 0"
          @click="sugerirCompras"
        >
          {{ sugerenciasCargando ? 'Calculando…' : 'Sugerir compras' }}
        </button>
        <button type="button" class="btn btn--sm" @click="abrirNuevo">+ Agregar producto</button>
      </div>
    </div>

    <!-- Sugerencias de compra -->
    <div v-if="sugerenciasError" class="notification notification--danger" role="alert">
      {{ sugerenciasError }}
    </div>

    <section v-if="sugerencias" class="sugerencias" aria-labelledby="sugerencias-title">
      <div class="sugerencias-header">
        <div>
          <h3 id="sugerencias-title">Compras sugeridas</h3>
          <p class="card-hint">
            Cantidades calculadas hasta el stock objetivo.
            {{ sugerencias.motor === 'ollama' ? `Explicaciones de ${sugerencias.modelo}.` : 'Explicaciones locales.' }}
          </p>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" @click="cerrarSugerencias">Cerrar</button>
      </div>

      <p v-if="sugerencias.aviso" class="notification notification--info">{{ sugerencias.aviso }}</p>

      <p v-if="sugerencias.recomendaciones.length === 0" class="vacio">
        No hace falta comprar nada: ningún producto llegó a su stock mínimo.
      </p>

      <template v-else>
        <ul class="sugerencias-lista">
          <li v-for="r in sugerencias.recomendaciones" :key="r.codigo">
            <div class="sugerencia-dato">
              <span class="nombre">{{ r.nombre }}</span>
              <span class="detalle">
                <span class="origen" :class="{ 'origen--ia': r.motor === 'ollama' }">{{ r.motor === 'ollama' ? 'IA' : 'Local' }}</span>
                {{ r.explicacion }}
              </span>
            </div>
            <div class="sugerencia-cantidad">
              <strong>+{{ r.cantidad }}</strong>
              <span class="detalle">{{ formatPrice(r.costo) }}</span>
            </div>
          </li>
        </ul>
        <p class="sugerencias-total">
          {{ sugerencias.resumen.productos }} productos · {{ sugerencias.resumen.unidades }} unidades ·
          costo estimado <strong>{{ formatPrice(sugerencias.resumen.costo) }}</strong>
        </p>
      </template>
    </section>

    <!-- Formulario para crear o editar -->
    <form v-if="formularioAbierto" class="formulario" novalidate @submit.prevent="guardar">
      <h3>{{ editandoId ? 'Editar producto' : 'Nuevo producto' }}</h3>

      <div class="campos">
        <div class="field campo-ancho" :class="{ 'field--invalid': errores.nombre }">
          <label for="f-nombre">Nombre</label>
          <input id="f-nombre" v-model="formulario.nombre" maxlength="80" placeholder="Ej.: Cuaderno espiral 100 hojas" />
          <span v-if="errores.nombre" class="error">{{ errores.nombre }}</span>
        </div>

        <div class="field" :class="{ 'field--invalid': errores.categoria }">
          <label for="f-categoria">Categoría</label>
          <select id="f-categoria" v-model="formulario.categoria">
            <option value="" disabled>Elige…</option>
            <option v-for="c in tienda.categorias" :key="c" :value="c">{{ c }}</option>
          </select>
          <span v-if="errores.categoria" class="error">{{ errores.categoria }}</span>
        </div>

        <div class="field">
          <label for="f-marca">Marca</label>
          <input id="f-marca" v-model="formulario.marca" maxlength="40" placeholder="Opcional" />
        </div>

        <div class="field" :class="{ 'field--invalid': errores.precio }">
          <label for="f-precio">Precio (Bs)</label>
          <input id="f-precio" v-model="formulario.precio" type="number" min="0" step="0.5" inputmode="decimal" />
          <span v-if="errores.precio" class="error">{{ errores.precio }}</span>
        </div>

        <div class="field" :class="{ 'field--invalid': errores.stock }">
          <label for="f-stock">Stock</label>
          <input id="f-stock" v-model="formulario.stock" type="number" min="0" step="1" inputmode="numeric" />
          <span v-if="errores.stock" class="error">{{ errores.stock }}</span>
        </div>

        <div class="field" :class="{ 'field--invalid': errores.stockMinimo }">
          <label for="f-minimo">Stock mínimo</label>
          <input id="f-minimo" v-model="formulario.stockMinimo" type="number" min="0" step="1" inputmode="numeric" />
          <span v-if="errores.stockMinimo" class="error">{{ errores.stockMinimo }}</span>
        </div>

        <div class="field" :class="{ 'field--invalid': errores.stockObjetivo }">
          <label for="f-objetivo">Stock objetivo</label>
          <input id="f-objetivo" v-model="formulario.stockObjetivo" type="number" min="0" step="1" inputmode="numeric" />
          <span v-if="errores.stockObjetivo" class="error">{{ errores.stockObjetivo }}</span>
        </div>
      </div>

      <div class="formulario-acciones">
        <button type="button" class="btn btn--ghost" @click="cerrarFormulario">Cancelar</button>
        <button type="submit" class="btn" :disabled="guardando">
          {{ guardando ? 'Guardando…' : editandoId ? 'Guardar cambios' : 'Agregar' }}
        </button>
      </div>
    </form>

    <!-- Búsqueda y filtros -->
    <div class="filtros">
      <div class="field">
        <label for="buscar-producto">Buscar</label>
        <input
          id="buscar-producto"
          v-model="busqueda"
          type="search"
          :placeholder="categoriaActiva ? `Buscar en ${categoriaActiva}` : 'Buscar en todo el inventario'"
        />
      </div>
      <div v-if="!verCategorias" class="field">
        <label for="ordenar">Ordenar por</label>
        <select id="ordenar" v-model="orden">
          <option v-for="o in ORDENES" :key="o.id" :value="o.id">{{ o.texto }}</option>
        </select>
      </div>
      <button type="button" class="btn btn--ghost btn--sm" @click="limpiarFiltros" v-if="filtrosActivos">Limpiar filtros</button>

      <label class="check">
        <input v-model="soloAlertas" type="checkbox" />
        Solo stock bajo o agotado
      </label>
    </div>

    <div v-if="errorCarga" class="notification notification--info" role="alert">
      {{ errorCarga }}
      <button type="button" class="btn btn--ghost btn--sm" @click="cargarProductos">Reintentar</button>
    </div>

    <p v-else-if="cargando && productos.length === 0" class="vacio">Cargando inventario…</p>

    <!-- Portada: mosaico de categorías -->
    <ul v-else-if="verCategorias" class="mosaico">
      <li v-for="c in categorias" :key="c.categoria">
        <button type="button" class="tarjeta tarjeta-categoria" @click="abrirCategoria(c.categoria)">
          <div class="tarjeta-imagen">
            <img :src="c.imagen" alt="" width="64" height="64" />
          </div>
          <span class="nombre">{{ c.categoria }}</span>
          <span class="detalle">{{ c.total === 1 ? '1 producto' : `${c.total} productos` }} · {{ c.unidades }} unidades</span>
          <span class="estado" :class="c.alertas > 0 ? 'estado--bajo' : 'estado--ok'">
            {{ c.alertas > 0 ? `${c.alertas} por reponer` : 'Todo en orden' }}
          </span>
        </button>
      </li>
    </ul>

    <!-- Productos de una categoría o resultados -->
    <template v-else>
      <div class="lista-header">
        <button type="button" class="btn btn--ghost btn--sm" @click="volverACategorias">← Categorías</button>
        <h3 class="lista-titulo">
          <img v-if="categoriaActiva" :src="imagenDe(categoriaActiva)" alt="" width="26" height="26" />
          {{ tituloLista }}
          <span class="count">{{ productosFiltrados.length }}</span>
        </h3>
      </div>

      <p v-if="productosFiltrados.length === 0" class="vacio">
        {{ categoriaActiva && !busqueda.trim() && !soloAlertas ? 'Aún no hay productos en esta categoría.' : 'Ningún producto coincide con la búsqueda.' }}
      </p>

      <ul v-else class="mosaico">
        <li v-for="p in productosFiltrados" :key="p.id" class="tarjeta" :class="`tarjeta--${estadoDe(p)}`">
          <div class="tarjeta-imagen">
            <img :src="imagenDe(p.categoria)" :alt="p.categoria" width="46" height="46" loading="lazy" />
          </div>

          <div class="tarjeta-cuerpo">
            <span class="nombre" :title="p.nombre">{{ p.nombre }}</span>
            <span class="detalle">{{ p.codigo }}{{ p.marca ? ` · ${p.marca}` : '' }}</span>
            <div class="precio-fila">
              <span class="precio">{{ formatPrice(p.precio) }}</span>
              <span class="estado" :class="`estado--${estadoDe(p)}`">{{ ESTADOS[estadoDe(p)] }}</span>
            </div>
          </div>

          <div class="tarjeta-pie">
            <div class="tarjeta-stock">
              <div class="stock">
                <button type="button" class="mini" :disabled="p.stock === 0" :aria-label="`Quitar una unidad de ${p.nombre}`" @click="cambiarStock(p, -1)">−</button>
                <span>{{ p.stock }}</span>
                <button type="button" class="mini" :aria-label="`Agregar una unidad de ${p.nombre}`" @click="cambiarStock(p, 1)">+</button>
              </div>
              <div class="acciones">
                <button type="button" class="mini" title="Editar" :aria-label="`Editar ${p.nombre}`" @click="abrirEditar(p)">✎</button>
                <button type="button" class="mini mini--peligro" title="Eliminar" :aria-label="`Eliminar ${p.nombre}`" @click="eliminar(p)">✕</button>
              </div>
            </div>
            <span class="detalle">mín. {{ p.stockMinimo }} · objetivo {{ p.stockObjetivo }}</span>
          </div>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.inventario-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.header-acciones {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.sugerencias {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 1rem;
  border: 1px solid var(--border);
  border-left: 4px solid var(--accent);
  border-radius: 12px;
  background: var(--surface-alt);
}

.sugerencias-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.sugerencias h3 {
  font-size: 1rem;
}

.sugerencias-lista {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 320px;
  overflow-y: auto;
}

.sugerencias-lista li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.55rem 0.7rem;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
}

.sugerencia-dato {
  min-width: 0;
}

.sugerencia-cantidad {
  text-align: right;
  white-space: nowrap;
}

.sugerencia-cantidad strong {
  display: block;
  font-size: 1.05rem;
  color: var(--accent);
}

.origen {
  display: inline-block;
  margin-right: 0.3rem;
  padding: 0 0.4rem;
  border-radius: 999px;
  font-size: 0.66rem;
  font-weight: 700;
  color: var(--text);
  background: var(--surface-alt);
  border: 1px solid var(--border);
}

.origen--ia {
  color: var(--accent);
  background: var(--accent-bg);
  border-color: var(--accent-border);
}

.sugerencias-total {
  font-size: 0.88rem;
  text-align: right;
}

.count {
  display: inline-block;
  margin-left: 0.35rem;
  padding: 0.05rem 0.5rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-bg);
}

.formulario {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  padding: 1rem;
  border: 1px solid var(--accent-border);
  border-radius: 12px;
  background: var(--accent-bg);
}

.formulario h3 {
  font-size: 1rem;
}

.campos {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}

.campo-ancho {
  grid-column: 1 / -1;
}

.formulario-acciones {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem;
}

.filtros .field {
  flex: 1 1 200px;
}

.check {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding-bottom: 0.55rem;
  font-size: 0.85rem;
  color: var(--text-h);
  cursor: pointer;
}

.check input {
  width: 1rem;
  height: 1rem;
  accent-color: var(--accent);
}

.vacio {
  padding: 2rem 1rem;
  text-align: center;
  border: 1px dashed var(--border);
  border-radius: 12px;
  background: var(--surface-alt);
  font-size: 0.9rem;
}

.lista-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.lista-titulo {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 1rem;
}

/* Mosaico de tarjetas cuadradas */
.mosaico {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
  gap: 0.75rem;
}

.tarjeta {
  aspect-ratio: 1 / 1;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.55rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  transition:
    border-color 0.15s ease,
    transform 0.15s ease;
}

/* Tarjeta de categoría (portada): todo el cuadro es un botón */
.tarjeta-categoria {
  width: 100%;
  height: 100%;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  text-align: center;
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.tarjeta-categoria .tarjeta-imagen {
  width: 100%;
  padding: 0.7rem 0;
}

.tarjeta-categoria .nombre {
  font-size: 1rem;
}

.tarjeta-categoria:focus-visible {
  outline: 3px solid var(--accent-border);
  outline-offset: 2px;
}

.tarjeta:hover {
  border-color: var(--accent-border);
  transform: translateY(-2px);
}

.tarjeta--bajo {
  border-color: color-mix(in srgb, var(--warning) 45%, transparent);
}

.tarjeta--agotado {
  border-color: color-mix(in srgb, var(--danger) 45%, transparent);
}

.tarjeta-imagen {
  display: grid;
  place-items: center;
  padding: 0.3rem 0;
  border-radius: 10px;
  background: var(--accent-bg);
}

.tarjeta--agotado .tarjeta-imagen img {
  opacity: 0.45;
}

.tarjeta-cuerpo {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tarjeta .nombre {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 0.85rem;
  line-height: 1.25;
}

.precio {
  white-space: nowrap;
  font-weight: 700;
  color: var(--accent);
  font-size: 0.95rem;
}

.precio-fila {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
}

.tarjeta-pie {
  margin-top: auto;
}

.tarjeta-stock {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
}

.tarjeta-pie .detalle {
  margin-top: 0.2rem;
}

.nombre {
  display: block;
  font-weight: 600;
  color: var(--text-h);
}

.detalle {
  display: block;
  font-size: 0.74rem;
}

.stock {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-weight: 700;
  color: var(--text-h);
  font-variant-numeric: tabular-nums;
}

.stock span {
  min-width: 2ch;
  text-align: center;
}

.mini {
  width: 1.6rem;
  height: 1.6rem;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface);
  color: var(--text-h);
  font-weight: 700;
  cursor: pointer;
}

.mini:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.mini:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.estado {
  display: inline-block;
  padding: 0.1rem 0.55rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  white-space: nowrap;
}

.estado--ok {
  color: var(--success);
  background: var(--success-bg);
}

.estado--bajo {
  color: var(--warning);
  background: var(--warning-bg);
}

.estado--agotado {
  color: var(--danger);
  background: var(--danger-bg);
}

.acciones {
  display: flex;
  gap: 0.25rem;
}

.mini--peligro {
  color: var(--danger);
}

.mini--peligro:hover:not(:disabled) {
  border-color: var(--danger);
  color: var(--danger);
}

@media (max-width: 700px) {
  .campos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sugerencias-lista li {
    align-items: flex-start;
  }

  .check {
    padding-bottom: 0;
  }

  .mosaico {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .tarjeta {
    aspect-ratio: auto;
  }
}
</style>

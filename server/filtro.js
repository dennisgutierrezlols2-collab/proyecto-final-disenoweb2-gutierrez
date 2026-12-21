import { listar, tienda } from './inventario.js'

/**
 * Filtro por palabras clave (recomendación del docente).
 * La IA solo recibe preguntas que mencionan algo de la librería: una palabra del negocio,
 * un producto o marca del inventario, una categoría, o un saludo. Todo lo demás se responde
 * con la frase fija sin llamar al modelo (no gasta recursos y el modelo no inventa).
 */

const FUERA_DE_TEMA = 'Solo puedo ayudar con temas del inventario de la librería.'

// Palabras del negocio (sin tildes y en singular)
const PALABRAS_LIBRERIA = [
  'inventario', 'libreria', 'papeleria', 'tienda', 'producto', 'articulo', 'util', 'stock',
  'existencia', 'precio', 'costo', 'cuesta', 'valor', 'comprar', 'compra', 'reponer',
  'reposicion', 'vender', 'venta', 'agotado', 'minimo', 'objetivo', 'categoria', 'marca',
  'codigo', 'promocion', 'oferta', 'descuento', 'cliente', 'whatsapp', 'proveedor', 'pedido',
  'unidad', 'barato', 'caro', 'escolar', 'clase', 'colegio', 'quedan',
]

// Saludos y preguntas sobre el asistente: los responde la IA
const SALUDOS = ['hola', 'buenas', 'buenos dias', 'gracias', 'quien eres', 'que eres', 'que modelo', 'que puedes']

// Intentos de cambiar las reglas del asistente: siempre se rechazan
const MANIPULACION = /\b(ignora|olvida)\w* (las |tus |todas las )?(instrucciones|reglas)|actua como|jailbreak/

// Palabras demasiado comunes para decidir el tema
const COMUNES = new Set(['para', 'como', 'esta', 'este', 'tiene', 'tienen', 'sobre', 'cual', 'cuales', 'donde'])

// Quita tildes y pasa a minúsculas: "Lápiz" y "lapiz" se comparan igual
function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

// Singular aproximado: lapices → lapiz, resaltadores → resaltador, cuadernos → cuaderno
function raiz(palabra) {
  return palabra.replace(/ces$/, 'z').replace(/es$/, '').replace(/s$/, '')
}

function palabrasDe(texto) {
  return (normalizar(texto).match(/[a-z0-9]+/g) ?? [])
    .filter((p) => p.length >= 4 && !COMUNES.has(p))
    .map(raiz)
}

// Dos palabras coinciden si una empieza con la otra (estuch / estuche)
function coincide(a, b) {
  return a.startsWith(b) || b.startsWith(a)
}

// Palabras de los productos, marcas y categorías actuales (se leen en cada consulta)
function vocabulario() {
  const textos = [...tienda.categorias]
  for (const p of listar()) textos.push(p.nombre, p.marca)
  return [...new Set([...PALABRAS_LIBRERIA, ...textos.flatMap(palabrasDe)])]
}

function esTemaAjeno(texto) {
  const q = normalizar(texto)
  if (MANIPULACION.test(q)) return true
  if (SALUDOS.some((saludo) => q.includes(saludo))) return false

  const vocab = vocabulario()
  const relacionada = palabrasDe(texto).some((p) => vocab.some((v) => coincide(p, v)))
  return !relacionada
}

// Modelos de Ollama Cloud: el proyecto debe funcionar solo con modelos locales
function esModeloRemoto(modelo) {
  const nombre = String(modelo?.name ?? modelo ?? '').toLowerCase()
  return Boolean(modelo?.remote_host || modelo?.remote_model) || nombre.includes('cloud')
}

export { FUERA_DE_TEMA, esModeloRemoto, esTemaAjeno }

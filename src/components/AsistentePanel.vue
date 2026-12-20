<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import ChatMessages from './ChatMessages.vue'
import ConversationList from './ConversationList.vue'
import {
  addConversation,
  conversations,
  findConversation,
  removeConversation,
  updateConversation,
} from '../composables/useConversations'
import { enviarMensaje, generarTitulo, obtenerModelos } from '../services/chat'

// Modelo personalizado (creado con el Modelfile); si no existe, se usa el de clase
const MODELOS_PREFERIDOS = ['qwen-coder-dennis:latest', 'qwen2.5-coder:1.5b']

const selectedModel = defineModel({ type: String, default: '' })
const emit = defineEmits(['aviso'])

const models = ref([])
const modelsLoading = ref(true)
const modelsError = ref('')

const activeId = ref(null)
const draft = ref('')
const sending = ref(false)
const historialAbierto = ref(false)
// Cuadro de texto del mensaje: se usa para devolverle el foco
const mensajeInput = ref(null)

let controller = null

const activeConversation = computed(() =>
  activeId.value ? findConversation(activeId.value) : null,
)

const activeMessages = computed(() => activeConversation.value?.mensajes ?? [])

// Más recientes primero
const sortedConversations = computed(() =>
  [...conversations.value].sort((a, b) => b.actualizado - a.actualizado),
)

const canSend = computed(
  () => !sending.value && Boolean(selectedModel.value) && Boolean(draft.value.trim()),
)

async function loadModels() {
  modelsLoading.value = true
  modelsError.value = ''

  try {
    models.value = await obtenerModelos()
    if (!selectedModel.value && models.value.length > 0) {
      let elegido = models.value[0].nombre
      for (const nombre of [...MODELOS_PREFERIDOS].reverse()) {
        if (models.value.some((model) => model.nombre === nombre)) elegido = nombre
      }
      selectedModel.value = elegido
    }
    if (models.value.length === 0) {
      modelsError.value = 'Ollama no tiene modelos. Descarga uno con «ollama pull qwen2.5-coder:1.5b».'
    }
  } catch (error) {
    models.value = []
    modelsError.value = error?.message || 'No se pudo obtener la lista de modelos.'
  } finally {
    modelsLoading.value = false
  }
}

function handleNew() {
  activeId.value = null
  draft.value = ''
  enfocarMensaje()
}

function handleOpen(conversation) {
  activeId.value = conversation.id
  historialAbierto.value = false
  // Si el modelo de esa conversación sigue instalado, lo elegimos
  if (models.value.some((model) => model.nombre === conversation.modelo)) {
    selectedModel.value = conversation.modelo
  }
}

function handleRemove(conversation) {
  const confirmed = window.confirm(
    `¿Eliminar «${conversation.titulo}»? Esta acción no se puede deshacer.`,
  )
  if (!confirmed) return

  removeConversation(conversation.id)
  if (activeId.value === conversation.id) {
    activeId.value = null
  }
  emit('aviso', `«${conversation.titulo}» se eliminó.`, 'danger')
}

// Deja el cursor en el cuadro de texto para seguir escribiendo
async function enfocarMensaje() {
  await nextTick()
  mensajeInput.value?.focus()
}

function handleSuggest(idea) {
  draft.value = idea
  enfocarMensaje()
}

function handleKeydown(event) {
  // Enter envía; Shift + Enter hace un salto de línea
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    if (canSend.value) handleSend()
  }
}

async function handleSend() {
  const texto = draft.value.trim()
  if (!texto || !selectedModel.value || sending.value) return

  // Si no hay conversación abierta, creamos una nueva
  let conversation = activeConversation.value
  if (!conversation) {
    conversation = addConversation(selectedModel.value)
    activeId.value = conversation.id
    conversation = findConversation(conversation.id)
  }

  const esPrimerMensaje = conversation.mensajes.length === 0
  const historial = [...conversation.mensajes, { rol: 'usuario', texto }]

  conversation.mensajes.push({ rol: 'usuario', texto })
  conversation.mensajes.push({ rol: 'asistente', texto: '' })
  const respuesta = conversation.mensajes[conversation.mensajes.length - 1]
  updateConversation(conversation.id, { modelo: selectedModel.value })
  draft.value = ''

  if (esPrimerMensaje) {
    generarTitulo(selectedModel.value, texto).then((titulo) => {
      if (titulo) updateConversation(conversation.id, { titulo })
    })
  }

  sending.value = true
  controller = new AbortController()

  try {
    await enviarMensaje({
      modelo: selectedModel.value,
      mensajes: historial,
      senal: controller.signal,
      alRecibir: (parte) => {
        respuesta.texto += parte
      },
    })
    if (controller.signal.aborted && !respuesta.texto) {
      respuesta.texto = '(Respuesta detenida)'
    }
  } catch (error) {
    respuesta.texto = `⚠️ ${error?.message || 'No se pudo obtener la respuesta.'}`
    emit('aviso', error?.message || 'No se pudo obtener la respuesta.', 'danger')
  } finally {
    sending.value = false
    controller = null
    updateConversation(conversation.id, {})
    enfocarMensaje()
  }
}

function handleStop() {
  if (controller) controller.abort()
}

onMounted(loadModels)

onBeforeUnmount(() => {
  if (controller) controller.abort()
})
</script>

<template>
  <section class="card chat-card" aria-labelledby="chat-title">
    <div class="chat-header">
      <div class="chat-titulo">
        <h2 id="chat-title">Asistente IA</h2>
        <p class="card-hint">{{ activeConversation?.titulo || 'Nueva conversación' }}</p>
      </div>

      <div class="field model-field">
        <label for="modelo">Modelo</label>
        <select id="modelo" v-model="selectedModel" :disabled="sending || modelsLoading">
          <option v-if="modelsLoading" value="">Cargando…</option>
          <option v-else-if="models.length === 0" value="">Sin modelos</option>
          <option v-for="model in models" :key="model.nombre" :value="model.nombre">
            {{ model.nombre }}{{ model.parametros ? ` · ${model.parametros}` : '' }}
          </option>
        </select>
      </div>
    </div>

    <div class="chat-tools">
      <button type="button" class="btn btn--sm" :disabled="sending" @click="handleNew">
        Nueva conversación
      </button>
      <button
        type="button"
        class="btn btn--ghost btn--sm"
        :aria-expanded="historialAbierto"
        @click="historialAbierto = !historialAbierto"
      >
        {{ historialAbierto ? 'Ocultar historial' : `Historial (${conversations.length})` }}
      </button>
    </div>

    <ConversationList
      v-if="historialAbierto"
      :conversations="sortedConversations"
      :active-id="activeId"
      :disabled="sending"
      empty-message="Aún no hay conversaciones guardadas."
      @open="handleOpen"
      @remove="handleRemove"
    />

    <div v-if="modelsError" class="notification notification--info" role="alert">
      {{ modelsError }}
      <button type="button" class="btn btn--ghost btn--sm retry" @click="loadModels">
        Reintentar
      </button>
    </div>

    <ChatMessages :messages="activeMessages" :waiting="sending" @suggest="handleSuggest" />

    <form class="composer" @submit.prevent="handleSend">
      <div class="field">
        <label for="mensaje" class="sr-only">Mensaje</label>
        <textarea
          id="mensaje"
          ref="mensajeInput"
          v-model="draft"
          rows="3"
          placeholder="Pregunta sobre el inventario… (Enter para enviar, Shift + Enter para nueva línea)"
          @keydown="handleKeydown"
        ></textarea>
      </div>
      <div class="composer-actions">
        <p class="card-hint">
          La IA consulta el inventario actual, se ejecuta en este equipo con Ollama y puede
          equivocarse: verifica los datos.
        </p>
        <button v-if="sending" type="button" class="btn btn--ghost" @click="handleStop">
          Detener
        </button>
        <button v-else type="submit" class="btn" :disabled="!canSend">Enviar</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.chat-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem;
}

.chat-titulo {
  flex: 1 1 160px;
  min-width: 0;
}

.chat-titulo .card-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.model-field {
  flex: 0 1 240px;
}

.chat-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.retry {
  flex: 0 0 auto;
}

.composer {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--border);
}

.composer-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

/* El aviso ocupa el espacio libre y el botón queda siempre a la derecha */
.composer-actions .card-hint {
  flex: 1 1 0;
  min-width: 0;
  font-size: 0.78rem;
}
</style>

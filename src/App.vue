<script setup>
import { ref } from 'vue'
import tienda from '../tienda.json'
import AsistentePanel from './components/AsistentePanel.vue'
import InventarioPanel from './components/InventarioPanel.vue'
import SelectorTema from './components/SelectorTema.vue'
import { resumen } from './composables/useInventario'
import { formatPrice } from './utils/format'

// El modelo elegido se muestra en la cabecera
const selectedModel = ref('')
const notification = ref(null)

let notificationTimer = null

function notify(message, type = 'success') {
  notification.value = { message, type }
  clearTimeout(notificationTimer)
  notificationTimer = setTimeout(() => {
    notification.value = null
  }, 4000)
}
</script>

<template>
  <div class="app-shell">
    <SelectorTema />

    <header class="app-header">
      <div class="app-heading">
        <p class="eyebrow">{{ tienda.nombre }}{{ selectedModel ? ` · ${selectedModel}` : '' }}</p>
        <h1>Inventario con asistente IA</h1>
        <p class="subtitle">
          Controla los útiles escolares de la librería y consulta a una IA que corre en este
          equipo con Ollama, sin internet.
        </p>
      </div>

      <dl class="stats">
        <div>
          <dt>Productos</dt>
          <dd>{{ resumen.productos }}</dd>
        </div>
        <div>
          <dt>Unidades</dt>
          <dd>{{ resumen.unidades }}</dd>
        </div>
        <div>
          <dt>Valor</dt>
          <dd>{{ formatPrice(resumen.valor) }}</dd>
        </div>
        <div :class="{ alerta: resumen.alertas > 0 }">
          <dt>Por reponer</dt>
          <dd>{{ resumen.alertas }}</dd>
        </div>
      </dl>
    </header>

    <p
      v-if="notification"
      class="notification"
      :class="`notification--${notification.type}`"
      role="status"
      aria-live="polite"
    >
      {{ notification.message }}
    </p>

    <main class="layout">
      <InventarioPanel :modelo="selectedModel" @aviso="notify" />
      <AsistentePanel v-model="selectedModel" @aviso="notify" />
    </main>
  </div>
</template>

<style scoped>
.app-shell {
  width: 100%;
  max-width: 1360px;
  margin: 0 auto;
  padding: 1.5rem 1.25rem 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.app-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1.5rem;
}

.app-heading {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-width: 560px;
}

.eyebrow {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--accent);
}

.subtitle {
  font-size: 0.95rem;
}

.stats {
  display: flex;
  gap: 1.5rem;
  margin: 0;
  padding: 0.75rem 1.1rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
}

.stats div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.stats dt {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.stats dd {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--text-h);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.stats .alerta dd {
  color: var(--warning);
}

/* Inventario a la izquierda y asistente a la derecha */
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(340px, 1fr);
  gap: 1.25rem;
  align-items: start;
}

/* La asistente queda a la vista mientras se recorre la tabla */
.layout > .chat-card {
  position: sticky;
  top: 1rem;
}

@media (max-width: 1100px) {
  .layout {
    grid-template-columns: 1fr;
  }

  .layout > .chat-card {
    position: static;
  }
}

@media (max-width: 560px) {
  .app-shell {
    padding: 1.25rem 0.85rem 2rem;
  }

  .stats {
    width: 100%;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.75rem;
  }
}
</style>

---
name: Inventario de librería con asistente IA
description: Construye y revisa el inventario de útiles escolares en Vue 3 con backend Express y un asistente de Ollama local.
---

# Flujo de trabajo

1. Inspecciona la estructura del proyecto antes de editar (`src/components`, `src/composables`, `src/services`, `server`).
2. Usa Vue 3 con Composition API y componentes sencillos; no agregues Pinia, router ni dependencias sin necesidad.
3. Cada producto tiene: id, código, nombre, categoría, marca, precio (Bs), stock, stock mínimo y stock objetivo.
4. Permite listar, buscar, filtrar, crear, editar, vender o reponer una unidad y eliminar productos.
5. Persiste el inventario en el backend (`server/datos/inventario.json`) para que todos los equipos de la red vean los mismos datos; las conversaciones del chat se guardan en `localStorage`.
6. Valida en la página y en el servidor: nombre no vacío y sin repetir, categoría de `tienda.json`, precio y stocks válidos, y stock objetivo mayor o igual al mínimo.
7. Los parámetros y el alcance del modelo se definen en el `Modelfile`; el backend no los sobrescribe en el chat.
8. Solo el backend habla con Ollama (`/api/chat`), siempre en `127.0.0.1:11434` y solo con modelos locales (nunca de Ollama Cloud). Antes de llamar al modelo, `server/filtro.js` detiene los temas claramente ajenos a la librería; todo lo demás lo redacta la IA. Las cantidades y los totales se calculan en el servidor; el modelo solo explica o conversa, y sus explicaciones se descartan si mencionan otras cantidades.
9. Si Ollama no responde, el inventario y las sugerencias de compra deben seguir funcionando con explicaciones locales y un aviso.
10. Muestra mensajes claros al guardar, eliminar o cuando algo falla; todos los textos en español.
11. Ejecuta `npm run build`, revisa que la consola del navegador no tenga errores y resume los archivos modificados y las pruebas.

#!/usr/bin/env bash
# Configura Ollama para este proyecto en Linux con systemd.
# No instala paquetes, no descarga modelos y no necesita conexión externa.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

BASE="qwen2.5-coder:1.5b"
MODELO="qwen-coder-dennis:latest"
DROPIN="/etc/systemd/system/ollama.service.d/99-proyecto-local.conf"
export OLLAMA_HOST=127.0.0.1:11434
export OLLAMA_NO_CLOUD=1
export NO_PROXY="localhost,127.0.0.1"
export no_proxy="$NO_PROXY"

error() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
if [[ "${1:-}" == "--ayuda" || "${1:-}" == "-h" ]]; then
  printf 'Uso: bash configurar_ollama_local.sh\nConfigura y reinicia ollama.service, y crea el modelo con el Modelfile local.\n'
  exit 0
fi
[[ $# -eq 0 ]] || error "Opción desconocida. Usa --ayuda."
for cmd in ollama systemctl curl awk grep install mktemp; do
  command -v "$cmd" >/dev/null 2>&1 || error "Falta $cmd. Instálalo antes de ejecutar el script."
done

[[ -f Modelfile ]] || error "No se encontró el Modelfile del proyecto."
systemctl cat ollama.service >/dev/null 2>&1 || error "No se encontró ollama.service. Se requiere Ollama instalado como servicio de systemd."

ADMIN=()
if [[ $EUID -ne 0 ]]; then
  command -v sudo >/dev/null 2>&1 || error "Necesitas sudo o ejecutar este script como administrador."
  ADMIN=(sudo)
fi

tmp=$(mktemp)
trap 'rm -f -- "$tmp"' EXIT
cat > "$tmp" <<'CONF'
[Service]
Environment="OLLAMA_HOST=127.0.0.1:11434"
Environment="OLLAMA_KEEP_ALIVE=1h"
Environment="OLLAMA_NO_CLOUD=1"
CONF

echo "Configurando Ollama para ejecución local exclusiva..."
"${ADMIN[@]}" install -d -m 0755 "$(dirname "$DROPIN")"
if "${ADMIN[@]}" test -f "$DROPIN"; then
  backup="${DROPIN}.bak.$(date +%Y%m%d-%H%M%S)"
  "${ADMIN[@]}" cp -- "$DROPIN" "$backup"
  echo "Respaldo de la configuración previa: $backup"
fi
"${ADMIN[@]}" install -m 0644 "$tmp" "$DROPIN"
"${ADMIN[@]}" systemctl daemon-reload
"${ADMIN[@]}" systemctl restart ollama.service

# Esperar a que responda la API local; jamás seguir redirecciones.
for _ in $(seq 1 30); do
  if curl --noproxy '*' --fail --silent --max-time 2 http://127.0.0.1:11434/api/tags >/dev/null; then
    break
  fi
  sleep 1
done
curl --noproxy '*' --fail --silent --show-error --max-time 5 http://127.0.0.1:11434/api/tags >/dev/null \
  || error "Ollama no responde en 127.0.0.1:11434. Revisa: sudo journalctl -u ollama -n 50"

# Comprobar las variables efectivas del proceso, no solo el archivo.
pid=$(systemctl show ollama.service --property=MainPID --value)
[[ "$pid" =~ ^[1-9][0-9]*$ ]] || error "Ollama no tiene un proceso activo."
env_ollama=$("${ADMIN[@]}" cat "/proc/$pid/environ" | tr '\0' '\n')
for var in OLLAMA_HOST=127.0.0.1:11434 OLLAMA_KEEP_ALIVE=1h OLLAMA_NO_CLOUD=1; do
  grep -Fxq "$var" <<<"$env_ollama" || error "La configuración efectiva no contiene $var. Revisa otros drop-ins de systemd."
  printf 'OK: %s\n' "$var"
done
unset env_ollama

if command -v journalctl >/dev/null 2>&1; then
  if "${ADMIN[@]}" journalctl -u ollama.service -b -n 150 --no-pager 2>/dev/null | grep -i 'cloud disabled: true'; then
    echo "OK: Ollama registró la desactivación de las funciones de nube."
  else
    echo "AVISO: no se encontró el mensaje de nube desactivada. Verifica la versión de Ollama y realiza la prueba sin internet."
  fi
fi

echo "Comprobando el modelo base descargado..."
modelos=$(ollama list) || error "No se pudieron listar los modelos locales."
if ! awk -v modelo="$BASE" '$1 == modelo { encontrado=1 } END { exit !encontrado }' <<<"$modelos"; then
  echo "El modelo base $BASE no está instalado." >&2
  echo "Descárgalo una sola vez con internet: ollama pull $BASE" >&2
  echo "Después vuelve a ejecutar este script. No se realizó ninguna descarga automática." >&2
  exit 1
fi

echo "Creando o actualizando $MODELO a partir del Modelfile..."
# Copia temporal con num_thread = núcleos de esta máquina (el Modelfile del repositorio no cambia)
modelfile_tmp=$(mktemp)
sed "s/^PARAMETER num_thread .*/PARAMETER num_thread $(nproc)/" Modelfile > "$modelfile_tmp"
echo "Hilos de CPU para el modelo: $(nproc)"
ollama create qwen-coder-dennis -f "$modelfile_tmp"
rm -f -- "$modelfile_tmp"
ollama show "$MODELO" >/dev/null || error "No se pudo verificar el modelo personalizado."
echo "OK: $MODELO instalado localmente."
ollama list
echo
echo "Configuración terminada. Ahora instala las dependencias si faltan (npm ci con internet una sola vez)."
echo "Después ejecuta npm run server y npm run dev en terminales separadas."
echo "Desconecta internet y ejecuta bash probar_ia_local.sh con el servidor del proyecto iniciado."

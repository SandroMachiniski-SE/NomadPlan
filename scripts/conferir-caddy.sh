#!/usr/bin/env bash
# Confere se o Caddy do outro projeto ainda atende o NomadPlan e, se tiver perdido a ligação, religa.
# A ligação só existe em memória: some quando a VPS reinicia ou quando aquele Caddy é reiniciado, recriado ou recarregado.
# Quem chama é o nomadplan-caddy.timer (deploy/systemd), a cada minuto. Se estiver tudo certo, não faz nada.
#
# Variáveis opcionais: PASTA_NOMADPLAN (padrão /opt/nomadplan), CADDY_CONTAINER, REDE_NOMADPLAN, ENV_FILE
# (os mesmos padrões do ligar-caddy-existente.sh, que é quem faz a ligação).
set -euo pipefail

cd "${PASTA_NOMADPLAN:-/opt/nomadplan}"
CADDY="${CADDY_CONTAINER:-elevare-central-caddy-1}"
REDE="${REDE_NOMADPLAN:-nomadplan_default}"
ENV_FILE="${ENV_FILE:-.env.prod}"

DOMINIO_WEB="$(grep -E '^DOMINIO_WEB=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
[[ -n "$DOMINIO_WEB" ]] || { echo "Defina DOMINIO_WEB em $ENV_FILE." >&2; exit 1; }

# Caddy parado ou ainda subindo: não é falha, a próxima conferência resolve.
CONFIG="$(docker exec "$CADDY" wget -q -T 5 -O - http://127.0.0.1:2019/config/ 2>/dev/null)" || exit 0
REDES="$(docker inspect -f '{{range $nome, $_ := .NetworkSettings.Networks}}{{println $nome}}{{end}}' "$CADDY" 2>/dev/null)" || exit 0

if grep -qF "\"$DOMINIO_WEB\"" <<< "$CONFIG" && grep -qxF "$REDE" <<< "$REDES"; then
  exit 0
fi

echo "O Caddy perdeu a ligação com $DOMINIO_WEB. Religando."
bash scripts/ligar-caddy-existente.sh

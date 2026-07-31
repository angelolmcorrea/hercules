#!/usr/bin/env bash
# Deploy do Hercules na VPS Linux (servico systemd "hercules-app").
#
# Regra de ouro: SEMPRE puxa origin/master antes de buildar, pra garantir que a
# VPS rode exatamente o mesmo commit que origin (e o seu local, se voce deu
# push). Um deploy que builda sem dar pull deixa os 3 locais em versoes
# diferentes.
#
# Uso (na VPS, como root):
#   bash /opt/hercules/app/scripts/deploy.sh
#
# Sai com codigo 0 so se: pull ok + VPS==origin + build ok + servico no ar +
# health ok. Em qualquer falha, tenta religar o servico (nao deixar producao
# fora do ar) e sai 1.
#
# Diferenca vs deploy.ps1 (VM Windows): nao para o servico antes de
# instalar/buildar. No Linux, sobrescrever/substituir um arquivo aberto por
# outro processo e permitido (o processo antigo mantem o inode antigo em
# memoria ate ser reiniciado) — nao ha a trava EPERM que existia no Windows.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

fail() {
  echo "ERRO: $1" >&2
  echo "Tentando religar o servico pra nao deixar producao fora do ar..."
  systemctl restart hercules-app || echo "  (falha ao religar: systemctl restart hercules-app)"
  exit 1
}

echo "== Deploy hercules-app =="
echo "HEAD antes : $(git rev-parse --short HEAD)"

# 1. Puxa origin SEMPRE. --ff-only falha alto se a VPS tiver commits locais (drift).
LOCK_ANTES="$(sha256sum pnpm-lock.yaml 2>/dev/null | cut -d' ' -f1)"
git fetch origin || fail "git fetch falhou"
git pull --ff-only origin master || fail "git pull --ff-only falhou (VPS divergiu de origin?)"

# 2. Garante VPS == origin apos o pull.
HEAD_VPS="$(git rev-parse HEAD)"
HEAD_ORIGIN="$(git rev-parse origin/master)"
[ "$HEAD_VPS" = "$HEAD_ORIGIN" ] || fail "VPS ($HEAD_VPS) != origin ($HEAD_ORIGIN) apos pull"
echo "HEAD depois: $(git rev-parse --short HEAD)  (== origin)"

# 3. Instala deps SO se o lock mudou (frozen: instala exato, nao reescreve).
LOCK_DEPOIS="$(sha256sum pnpm-lock.yaml 2>/dev/null | cut -d' ' -f1)"
if [ "$LOCK_ANTES" != "$LOCK_DEPOIS" ]; then
  echo "pnpm-lock.yaml mudou -> install"
  corepack pnpm install --frozen-lockfile || fail "pnpm install falhou"
else
  echo "pnpm-lock.yaml inalterado -> pula install"
fi

# 4. Migrations (idempotente: so aplica as novas).
echo "Migrations..."
corepack pnpm --filter "@hercules/api" migrate:up || fail "migrate:up falhou"

# 5. Build (shared typecheck + api tsup + web vite).
echo "Build..."
corepack pnpm -r build || fail "build falhou"

# 6. Sobe e confirma saude.
echo "Reiniciando servico..."
systemctl restart hercules-app
sleep 3
systemctl is-active --quiet hercules-app || fail "servico nao ficou active"

HEALTH="$(curl -s -m 15 http://localhost:3002/health)" || fail "health check falhou (curl)"
echo "health: $HEALTH"
echo "$HEALTH" | grep -q '"status":"ok"' || fail "health check retornou status != ok"

echo "Deploy OK. VPS em $(git rev-parse --short HEAD) (== origin)."
exit 0

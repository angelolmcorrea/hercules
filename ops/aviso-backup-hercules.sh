#!/usr/bin/env bash
# Avisa por e-mail que o backup do Hércules falhou. Chamado pelo OnFailure do systemd.
# Usa o SMTP do .env da API. O destinatário é AVISO_PARA, em /etc/hercules-backup/ambiente.
# Instalado em /usr/local/sbin; mudou aqui, copie de novo.
set -euo pipefail
umask 077
ENV_API=${ENV_API:-/opt/hercules/app/apps/api/.env}
: "${AVISO_PARA:?falta AVISO_PARA}"
# Lê só o que precisa: o .env guarda outros segredos.
ler() { sed -n "s/^$1=//p" "$ENV_API" | tail -n 1 | tr -d '\r'; }
DE=$(ler SMTP_USER)

MSG=$(mktemp)
trap 'rm -f "$MSG"' EXIT
{
  printf 'From: Hercules <%s>\nTo: <%s>\nDate: %s\n' "$DE" "$AVISO_PARA" "$(date -R)"
  printf 'Subject: Backup do Hercules falhou em %s\n' "$(date +%d/%m/%Y)"
  printf 'MIME-Version: 1.0\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: 8bit\n\n'
  printf 'O backup diário do banco do Hércules falhou em %s.\n\n' "$(date '+%d/%m/%Y às %H:%M')"
  printf 'Cópias que existem na VPS, da mais nova para a mais antiga:\n'
  find /var/backups/hercules-diario -name 'hercules-*.dump' -printf '%f  %s bytes\n' 2>/dev/null | sort -r | head -n 3
  printf '\nFim do registro:\n'
  journalctl -u hercules-backup.service -n 12 -o cat --no-pager
  printf '\nDepois de corrigir, rodar na VPS: systemctl start hercules-backup.service\n'
} > "$MSG"

# A senha vai pela entrada padrão, para não aparecer na lista de processos.
printf 'user = "%s:%s"\n' "$DE" "$(ler SMTP_PASS)" |
  curl -sS -K - --url "smtps://$(ler SMTP_HOST):$(ler SMTP_PORT)" --max-time 60 \
    --retry 4 --retry-delay 120 --retry-all-errors \
    --mail-from "$DE" --mail-rcpt "$AVISO_PARA" --upload-file "$MSG"
echo "Aviso enviado."

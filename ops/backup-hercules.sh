#!/usr/bin/env bash
# Cópia diária do banco do Hércules, 14 dias. Roda como root pelo systemd.
# Instalado em /usr/local/sbin; mudou aqui, copie de novo.
# Com BACKUP_REMOTO (rclone), envia também uma cópia criptografada para fora.
# Abrir uma cópia: openssl cms -decrypt -binary -inform DER -inkey CHAVE.pem -in X.dump.cms -out X.dump
set -euo pipefail
umask 077
DESTINO=${BACKUP_DESTINO:-/var/backups/hercules-diario}
BANCO=${BACKUP_BANCO:-hercules}
CERT=${BACKUP_CERT:-/etc/hercules-backup/publica.pem}
DIAS=14

mkdir -p "$DESTINO"
ARQ="$DESTINO/hercules-$(date +%F).dump"
runuser -u postgres -- pg_dump -Fc "$BANCO" > "$ARQ.parcial"
pg_restore --list "$ARQ.parcial" > /dev/null
mv "$ARQ.parcial" "$ARQ"

# Pela data do nome: a política promete que dados excluídos somem em até 14 dias.
LIMITE=$(date -d "-$DIAS days" +%F)
vencido() { [[ $1 =~ ^hercules-([0-9]{4}-[0-9]{2}-[0-9]{2})\.dump(\.cms)?$ && ! ${BASH_REMATCH[1]} > $LIMITE ]]; }
for f in "$DESTINO"/hercules-*.dump; do
  if vencido "$(basename "$f")"; then rm -- "$f"; fi
done

[ -n "${BACKUP_REMOTO:-}" ] || { echo "Cópia local pronta; sem destino externo."; exit 0; }
trap 'rm -f "$ARQ.cms"' EXIT
openssl cms -encrypt -binary -aes-256-cbc -outform DER -in "$ARQ" -out "$ARQ.cms" "$CERT"
rclone copyto "$ARQ.cms" "$BACKUP_REMOTO/$(basename "$ARQ").cms"
# Só apaga as antigas depois de a nova subir; sem passar pela lixeira.
rclone lsf --files-only "$BACKUP_REMOTO" | while IFS= read -r f; do
  if vencido "$f"; then rclone deletefile --drive-use-trash=false "$BACKUP_REMOTO/$f"; fi
done
echo "Cópia local e externa prontas."

#!/usr/bin/env bash
# Резервная копия: база PostgreSQL (pg_dump) и папки данных LKIN и LKOUT.
# Запускать на сервере из любой папки: ./backup.sh
# Копия — папка backups/<дата-время>/ с тремя файлами:
#   lkin-db.dump, lkin-data.tar.gz, lkout-data.tar.gz
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Нет .env — сначала ./init.sh"; exit 1; }
set -a; . ./.env; set +a

PROJECT="${COMPOSE_PROJECT_NAME:-veza}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP="${BACKUP_KEEP:-14}"
IMG="${POSTGRES_IMAGE:-postgres:17}"   # в нём есть tar; отдельный образ не нужен
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
DEST="$(cd "$BACKUP_DIR" && pwd)/$STAMP"
mkdir -p "$DEST"

echo "1/3 База данных..."
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-lkin}" -d "${POSTGRES_DB:-lkin}" -Fc > "$DEST/lkin-db.dump"

# Папка данных тома упаковывается одноразовым контейнером; том открыт только на чтение
pack() { # $1 имя тома без префикса, $2 имя файла
  docker run --rm --entrypoint tar -v "${PROJECT}_$1:/data:ro" -v "$DEST:/backup" "$IMG" \
    czf "/backup/$2" -C /data .
}
echo "2/3 Данные LKIN..."
pack lkin-data lkin-data.tar.gz
echo "3/3 Данные LKOUT..."
pack lkout-data lkout-data.tar.gz

# Проверка: дамп читается, архивы целые
docker run --rm --entrypoint pg_restore -v "$DEST:/backup:ro" "$IMG" --list /backup/lkin-db.dump >/dev/null
for f in lkin-data.tar.gz lkout-data.tar.gz; do gzip -t "$DEST/$f"; done

# Оставляем последние KEEP копий
ls -1d "$(dirname "$DEST")"/*/ 2>/dev/null | sort -r | tail -n +"$((KEEP + 1))" | while read -r old; do
  rm -rf -- "$old"
done

echo "Готово: $DEST"
du -sh "$DEST"/* | sed 's/^/  /'

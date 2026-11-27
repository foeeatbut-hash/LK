#!/usr/bin/env bash
# Восстановление из копии, сделанной backup.sh: ./restore.sh backups/<дата-время> [--yes]
# Текущие база и данные заменяются содержимым копии.
set -euo pipefail
cd "$(dirname "$0")"
SRC="${1:-}"
[ -n "$SRC" ] && [ -d "$SRC" ] || { echo "Использование: ./restore.sh backups/<дата-время> [--yes]"; exit 1; }
SRC="$(cd "$SRC" && pwd)"
for f in lkin-db.dump lkin-data.tar.gz lkout-data.tar.gz; do
  [ -s "$SRC/$f" ] || { echo "В копии нет файла $f"; exit 1; }
done
[ -f .env ] || { echo "Нет .env: создайте его командой ./init.sh (пароль базы может быть новым)."; exit 1; }
set -a; . ./.env; set +a

PROJECT="${COMPOSE_PROJECT_NAME:-veza}"
IMG="${POSTGRES_IMAGE:-postgres:17}"
DBU="${POSTGRES_USER:-lkin}"
DBN="${POSTGRES_DB:-lkin}"

if [ "${2:-}" != "--yes" ]; then
  echo "Будут ЗАМЕНЕНЫ база и данные LKIN и LKOUT содержимым копии:"
  echo "  $SRC"
  read -r -p "Продолжить? Введите «да»: " ans
  [ "$ans" = "да" ] || { echo "Отменено."; exit 1; }
fi

echo "1/5 Останавливаю приложения..."
docker compose stop nginx lkin lkout 2>/dev/null || true

echo "2/5 Запускаю PostgreSQL..."
docker compose up -d postgres
for i in $(seq 1 60); do
  docker compose exec -T postgres pg_isready -U "$DBU" -d postgres >/dev/null 2>&1 && break
  sleep 2
done

echo "3/5 Восстанавливаю базу..."
docker compose exec -T postgres dropdb -U "$DBU" --if-exists --force "$DBN"
docker compose exec -T postgres createdb -U "$DBU" "$DBN"
docker compose exec -T postgres pg_restore -U "$DBU" -d "$DBN" --no-owner < "$SRC/lkin-db.dump"

# Том очищается и наполняется из архива одноразовым контейнером
unpack() { # $1 том без префикса, $2 архив
  docker run --rm --entrypoint sh -v "${PROJECT}_$1:/data" -v "$SRC:/backup:ro" "$IMG" \
    -c "find /data -mindepth 1 -delete && tar xzf /backup/$2 -C /data"
}
echo "4/5 Восстанавливаю данные LKIN и LKOUT..."
unpack lkin-data lkin-data.tar.gz
unpack lkout-data lkout-data.tar.gz
# Приложения работают под пользователем node (uid 1000)
for v in lkin-data lkout-data; do
  docker run --rm --entrypoint chown -v "${PROJECT}_$v:/data" "$IMG" -R 1000:1000 /data
done

echo "5/5 Запускаю всё и проверяю..."
docker compose up -d
for i in $(seq 1 60); do
  if [ "$(docker compose ps --format '{{.Health}}' lkin lkout | grep -c healthy)" = "2" ]; then
    echo "Готово: оба приложения здоровы."
    exit 0
  fi
  sleep 3
done
echo "Приложения не стали здоровыми за 3 минуты. Смотрите: docker compose logs lkin lkout"
exit 1

#!/usr/bin/env bash
# Первичная настройка: создаёт .env со случайными паролями, если его ещё нет.
# Существующий .env не трогается.
set -euo pipefail
cd "$(dirname "$0")"

if [ -f .env ]; then
  echo ".env уже есть — не меняю. Чтобы начать заново, переименуйте его и запустите init.sh ещё раз."
  exit 0
fi

# Случайная строка из шестнадцатеричных знаков: безопасна внутри адреса базы
random() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 24
  else
    head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

# Каждое «СМЕНИТЬ» получает своё значение
: > .env
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    *=СМЕНИТЬ) printf '%s=%s\n' "${line%%=*}" "$(random)" >> .env ;;
    *) printf '%s\n' "$line" >> .env ;;
  esac
done < env.example
chmod 600 .env
mkdir -p certs backups

echo ".env создан со случайными паролями (права: только владелец)."
echo "Проверьте в нём LKOUT_PUBLIC_URL (адрес кабинета) и порты, затем:"
echo "  docker compose up -d --build"

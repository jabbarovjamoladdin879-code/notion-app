#!/bin/sh
# API testlari: ishlab turgan postgres ichidagi alohida varaq_test bazasida
cd "$(dirname "$0")" && . ./.env
exec docker compose run --rm -T -e TEST_DATABASE_URL="postgres://varaq:$POSTGRES_PASSWORD@127.0.0.1:5432/varaq_test" app node --test server/app.test.ts

#!/usr/bin/env bash
# Prepara tudo para o robô da conferência: banco local com a empresa fictícia, sistema compilado e no ar. Ver LEIA-ME.md.
#   bash docs/financeiro/conferencia/preparar.sh            banco novo, sementes, compilação e servidor (porta 3300)
#   bash docs/financeiro/conferencia/preparar.sh --banco    só o banco novo (já compilado)
# O banco é refeito do zero: a rodada cria e apaga lançamentos, e as sementes não assentam num banco já usado.
set -euo pipefail
cd "$(dirname "$0")/../../.."
export DATABASE_URL=${DATABASE_URL:-postgresql://frivo:frivo@localhost:5432/frivo_conferencia}
export DIRECT_URL=$DATABASE_URL PORTA=${PORTA:-3300}
case "$DATABASE_URL" in *@localhost[:/]*|*@127.0.0.1[:/]*) ;; *) echo "Só com banco local." >&2; exit 1 ;; esac
BANCO=${DATABASE_URL##*/}; BANCO=${BANCO%%\?*}
case "$BANCO" in *conferencia*) ;; *) echo "O nome do banco precisa ter \"conferencia\": ele é apagado e refeito." >&2; exit 1 ;; esac
rodar() { echo "$1"; npx vite-node --config vitest.config.ts "$1" 2>&1 | { grep -v '^prisma:query' || true; }; }

psql "${DATABASE_URL%/*}/postgres" -w -q -c "DROP DATABASE IF EXISTS \"$BANCO\" WITH (FORCE)" -c "CREATE DATABASE \"$BANCO\"" </dev/null
npx prisma db push --skip-generate
rodar scripts/vendas/seed-demo.ts
for f in docs/financeiro/conferencia/sementes/*.ts; do rodar "$f"; done
[ "${1:-}" = "--banco" ] && exit 0

export NEXTAUTH_URL=http://localhost:$PORTA NEXTAUTH_SECRET=${NEXTAUTH_SECRET:-conferencia-local}
npx prisma generate
FRIVO_BUILD_SEM_TIPOS=1 FRIVO_BUILD_SEM_CACHE=1 NODE_OPTIONS=--max-old-space-size=9000 npx next build --no-lint
NODE_OPTIONS=--max-old-space-size=5000 exec npx next start -p "$PORTA"

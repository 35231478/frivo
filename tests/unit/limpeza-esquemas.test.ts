/**
 * Os testes de PostgreSQL real criam esquemas inteiros (o schema.prisma completo, ~700 relações cada) e os apagam no
 * fim. Apagar DOIS ou mais esquemas inteiros num mesmo `-c` do psql é uma transação só: os locks de todos os objetos
 * somam, e dois arquivos limpando ao mesmo tempo estouram a tabela de locks do PostgreSQL padrão
 * (max_locks_per_transaction 64 × 100 conexões) — "out of shared memory". Bastou uma coluna JSONB nova (que traz a
 * tabela TOAST e o índice dela) para o par sql-chat-1-1 / sql-chat-1-2 cair. Regra: um `-c` por esquema.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const PASTA = path.join(__dirname);

/** Os trechos que apagam 2+ esquemas na mesma transação: um texto com 2 DROP SCHEMA, ou DROPs montados com .join */
export function limpezasJuntas(fonte: string): string[] {
  const achados: string[] = [];
  for (const m of fonte.matchAll(/`[^`]*`/g)) if ((m[0].match(/DROP SCHEMA/g) ?? []).length >= 2) achados.push(m[0].slice(0, 120));
  for (const m of fonte.matchAll(/\.map\([^\n]*DROP SCHEMA[^\n]*?\.join\(/g)) achados.push(m[0].slice(0, 120));
  return achados;
}

describe("limpeza dos esquemas de teste: um -c (uma transação) por esquema", () => {
  it("a regra pega os dois jeitos que já existiram (dois DROP no mesmo texto; vários montados com .join)", () => {
    expect(limpezasJuntas('execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${A} CASCADE; DROP SCHEMA IF EXISTS ${B} CASCADE;`]);')).toHaveLength(1);
    expect(limpezasJuntas('execFileSync("psql", [URL!, "-q", "-c", [A, B].map((s) => `DROP SCHEMA IF EXISTS ${s} CASCADE;`).join(" ")]);')).toHaveLength(1);
    // separados: passam (e o DROP + CREATE do MESMO esquema segue junto)
    expect(limpezasJuntas('execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${A} CASCADE; CREATE SCHEMA ${A};`, "-c", `DROP SCHEMA IF EXISTS ${B} CASCADE;`]);')).toEqual([]);
    expect(limpezasJuntas('execFileSync("psql", [URL!, "-q", ...[A, B].flatMap((s) => ["-c", `DROP SCHEMA IF EXISTS ${s} CASCADE;`])]);')).toEqual([]);
  });

  it("nenhum teste apaga dois esquemas inteiros na mesma transação", () => {
    const ruins: string[] = [];
    for (const f of readdirSync(PASTA).filter((n) => n.endsWith(".ts") && n !== "limpeza-esquemas.test.ts")) {
      for (const t of limpezasJuntas(readFileSync(path.join(PASTA, f), "utf8"))) ruins.push(`${f}: ${t}`);
    }
    expect(ruins).toEqual([]);
  });
});

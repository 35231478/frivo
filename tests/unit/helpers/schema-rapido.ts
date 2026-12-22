/**
 * Schema de teste rápido (CI e local): o `prisma db push` de cada arquivo de teste com Postgres vira o MESMO SQL,
 * aplicado de uma vez pelo psql.
 *
 * Por quê: ~700 arquivos de teste criam o próprio schema no beforeAll com
 *   execFileSync(".../node_modules/.bin/prisma", ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], …)
 * e cada push sobe o motor do Prisma, lê o banco, calcula a diferença e aplica: de 3 a 4 s por arquivo (medição de
 * 22/12), cerca de um terço do tempo da suíte. O SQL do schema inteiro, gerado UMA vez por rodada
 * (`prisma migrate diff --from-empty --to-schema-datamodel`, no global-setup), aplicado numa transação só, leva ~1 s.
 *
 * O resultado é o mesmo schema: as mesmas tabelas, colunas, tipos, padrões, chaves, índices e enums. Quem garante é
 * tests/unit/schema-rapido-pg.test.ts, que cria um schema pelo push de verdade e outro por aqui e compara o catálogo.
 *
 * Só a chamada EXATA acima é trocada, e só num schema que ainda não tem tabelas. Qualquer outra coisa (outro arquivo
 * de schema, outras opções, schema já povoado, SQL que falhou, psql ausente) segue para o `prisma db push` de verdade.
 * FRIVO_SCHEMA_RAPIDO=0 desliga.
 */
import { createRequire, syncBuiltinESMExports } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const require = createRequire(import.meta.url);
const cp = require("node:child_process") as typeof import("node:child_process");

export const RAIZ = path.resolve(__dirname, "../../..");
const SCHEMA_PRISMA = path.join(RAIZ, "prisma/schema.prisma");
export const ARGS_PUSH = ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"];

/** Onde fica o SQL do schema desta versão do schema.prisma (o global-setup grava; o hash troca o arquivo a cada mudança). */
export function arquivoSqlDoSchema(conteudo = fs.readFileSync(SCHEMA_PRISMA, "utf8")): string {
  const hash = crypto.createHash("sha256").update(conteudo).digest("hex").slice(0, 16);
  return path.join(os.tmpdir(), `frivo-schema-teste-${hash}.sql`);
}

/** Gera o SQL do schema inteiro (uma vez por versão do schema.prisma). Devolve o caminho, ou null se não deu. */
export function gerarSqlDoSchema(executar = cp.execFileSync): string | null {
  const destino = arquivoSqlDoSchema();
  if (fs.existsSync(destino) && fs.statSync(destino).size > 0) return destino;
  try {
    const sql = executar(path.join(RAIZ, "node_modules/.bin/prisma"),
      ["migrate", "diff", "--from-empty", "--to-schema-datamodel", "prisma/schema.prisma", "--script"],
      { cwd: RAIZ, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }) as string;
    if (!/CREATE TABLE/.test(sql)) return null;
    const tmp = `${destino}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, sql);
    fs.renameSync(tmp, destino); // atômico: um processo nunca lê o arquivo pela metade
    return destino;
  } catch {
    return null;
  }
}

/** O schema do `?schema=` da URL e a URL sem a query (o psql recusa `schema=` e `connection_limit=`). */
export function alvoDaUrl(url: string | undefined): { schema: string; urlPsql: string } | null {
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (!/^postgres(ql)?:$/.test(u.protocol)) return null;
  const schema = u.searchParams.get("schema");
  if (!schema || !/^[A-Za-z0-9_]+$/.test(schema)) return null;
  u.search = "";
  return { schema, urlPsql: u.toString() };
}

/** É a chamada exata do `prisma db push` dos testes? (comando prisma da raiz, as mesmas opções, cwd na raiz) */
export function ehPushDoSchemaPadrao(arquivo: unknown, args: unknown, opcoes: { cwd?: string } | undefined): boolean {
  return typeof arquivo === "string" && path.resolve(arquivo) === path.join(RAIZ, "node_modules/.bin/prisma") &&
    Array.isArray(args) && args.length === ARGS_PUSH.length && args.every((a, i) => a === ARGS_PUSH[i]) &&
    !!opcoes && typeof opcoes.cwd === "string" && path.resolve(opcoes.cwd) === RAIZ;
}

/**
 * Aplica o SQL do schema no schema `alvo.schema`, numa transação só. Devolve true se aplicou; false para cair no push de
 * verdade (schema com tabelas, SQL ausente ou erro: a transação desfaz tudo, inclusive o CREATE SCHEMA).
 */
export function aplicarSchemaRapido(alvo: { schema: string; urlPsql: string }, sql: string, executar = cp.execFileSync): boolean {
  try {
    const tabelas = String(executar("psql", [alvo.urlPsql, "-qAtX", "-c",
      `SELECT count(*) FROM information_schema.tables WHERE table_schema = '${alvo.schema}'`], { stdio: "pipe", encoding: "utf8" })).trim();
    if (tabelas !== "0") return false;
    executar("psql", [alvo.urlPsql, "-qX", "-v", "ON_ERROR_STOP=1", "-1",
      "-c", `CREATE SCHEMA IF NOT EXISTS "${alvo.schema}"`,
      "-c", `SET LOCAL search_path TO "${alvo.schema}"`,
      "-f", sql], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __frivoSchemaRapido: { original: typeof cp.execFileSync; rapidos: number; push: number } | undefined;
}

/** Troca o execFileSync do processo (uma vez por processo de teste). */
export function instalarSchemaRapido(): void {
  if (process.env.FRIVO_SCHEMA_RAPIDO === "0" || globalThis.__frivoSchemaRapido) return;
  const original = cp.execFileSync;
  const estado = { original, rapidos: 0, push: 0 };
  globalThis.__frivoSchemaRapido = estado;
  const trocado = function execFileSync(this: unknown, arquivo: string, args?: readonly string[], opcoes?: object) {
    const opts = opcoes as { cwd?: string; env?: NodeJS.ProcessEnv } | undefined;
    if (ehPushDoSchemaPadrao(arquivo, args, opts)) {
      const alvo = alvoDaUrl(opts?.env?.DATABASE_URL);
      const sql = fs.existsSync(arquivoSqlDoSchema()) ? arquivoSqlDoSchema() : null;
      if (alvo && sql && aplicarSchemaRapido(alvo, sql, original)) {
        estado.rapidos++;
        return (opts as { encoding?: string } | undefined)?.encoding ? "" : Buffer.alloc(0);
      }
      estado.push++;
    }
    // eslint-disable-next-line prefer-rest-params
    return (original as (...a: unknown[]) => unknown).apply(this, arguments as unknown as unknown[]);
  } as typeof cp.execFileSync;
  cp.execFileSync = trocado;
  syncBuiltinESMExports(); // o `import { execFileSync } from "node:child_process"` dos testes passa a ver a troca
}

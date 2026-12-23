/**
 * Pedidos ao mesmo tempo, com PostgreSQL de verdade: monta o schema, chama a rota N vezes juntas e resume o que voltou.
 * Usado pelos testes tests/unit/ao-mesmo-tempo-*-pg.test.ts (docs/varredura/ao-mesmo-tempo.md).
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { expect } from "vitest";

const RAIZ = path.resolve(__dirname, "../../..");
/** Dois cliques, um grupo de pessoas e uma rajada */
export const JUNTOS = [2, 5, 20] as const;

/** O schema do teste, com conexões de sobra para 20 pedidos juntos, e os SQL que o Prisma não descreve (índice parcial, trava) */
export async function prepararBanco(urlPg: string, schema: string, sqls: string[] = []) {
  const url = `${urlPg}${urlPg.includes("?") ? "&" : "?"}schema=${schema}&connection_limit=25`;
  execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  for (const sql of sqls) {
    execFileSync("psql", [urlPg, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
      env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, stdio: "pipe",
    });
  }
  process.env.DATABASE_URL = url;
  (globalThis as { prisma?: unknown }).prisma = undefined;
  return (await import("@/lib/prisma")).prisma;
}

export interface Resposta { status: number; json: any }

/** Uma chamada da rota. O erro que a rota deixa escapar é o que o Next responde como 500 */
export async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown): Promise<Resposta> {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  try {
    const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    return { status: res.status, json: await res.json().catch(() => null) };
  } catch (e) {
    return { status: 500, json: { escapou: String((e as Error)?.message ?? e).slice(-300) } };
  }
}

/** N pedidos juntos. O i diz qual pessoa está chamando */
export const juntos = <T>(n: number, fn: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));

/**
 * Um pedido vale e os outros são recusados com frase: nenhum erro interno, exatamente um acerto, e cada recusa traz um
 * texto que a pessoa entende.
 */
export function soUmValeu(rs: Resposta[]) {
  const caiu = rs.filter((r) => r.status >= 500);
  expect(caiu.map((r) => r.json), "nenhum erro interno").toEqual([]);
  const ok = rs.filter((r) => r.status < 300);
  const recusas = rs.filter((r) => r.status >= 400);
  expect(ok.length, `um acerto só (${JSON.stringify(rs.map((r) => r.status))})`).toBe(1);
  for (const r of recusas) {
    expect(r.json?.erro, "a recusa explica").toMatch(/^[A-ZÀ-Ú].{10,}/);
  }
  return ok[0];
}

/** Todos recebem o mesmo resultado (o primeiro cria, os outros levam até ele): nenhum erro interno, um id só */
export function mesmoResultado(rs: Resposta[], id: (j: any) => unknown) {
  expect(rs.filter((r) => r.status >= 500).map((r) => r.json), "nenhum erro interno").toEqual([]);
  expect(rs.filter((r) => r.status >= 300).map((r) => r.json), "todos recebem o resultado").toEqual([]);
  expect(new Set(rs.map((r) => id(r.json))).size, "um resultado só").toBe(1);
  return id(rs[0].json);
}

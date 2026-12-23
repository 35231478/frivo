/**
 * Conciliação PR5, PostgreSQL real e rotas reais: a permissão "Financeiro › Conciliar extrato".
 *  - só com o Fluxo de caixa: as rotas que GRAVAM (importar, conciliar, arquivar/restaurar, lote, novo lançamento,
 *    transferência, desfazer, preferências, automações) respondem 403 com a explicação e nada muda; as que LEEM
 *    (arquivados, automações, preferências) continuam abertas;
 *  - Conciliar sem Fluxo de caixa também não grava (as duas juntas);
 *  - com as duas: grava como antes; o administrador grava sem perfil;
 *  - nada da outra empresa.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conciliacao-permissao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_perm_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (o: { empresaId?: string; fluxo?: boolean; conciliar?: boolean; role?: string } = {}) => {
  const { empresaId = "e1", fluxo = true, conciliar = true, role = "OPERADOR" } = o;
  const permissoes: Permissoes = permissoesTotais();
  permissoes.financeiro.fluxoCaixa = fluxo;
  permissoes.financeiro.conciliar = conciliar;
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
const BASE = "financeiro/conciliacao";
const ARQ = "?conta=c1&de=2026-12-01&ate=2026-12-31";
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const body = corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo);
  const headers = corpo instanceof FormData ? undefined : { "Content-Type": "application/json" };
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers, body });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const OFX = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261201<DTEND>20261209
<STMTTRN><TRNTYPE>OTHER<DTPOSTED>20261203<TRNAMT>-6.50<FITID>X1<MEMO>TARIFA PACOTE
<STMTTRN><TRNTYPE>OTHER<DTPOSTED>20261204<TRNAMT>-9.90<FITID>X2<MEMO>TARIFA PIX
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
function importar(contaId = "c1") {
  const f = new FormData();
  f.set("contaId", contaId);
  f.set("arquivo", new File([OFX], "extrato.ofx"));
  return chamar(`${BASE}/importar`, "POST", {}, f);
}

/** Todas as rotas que gravam, com um corpo qualquer: o guarda responde antes de ler o corpo. */
const GRAVAM: [string, string, Record<string, string>, unknown][] = [
  [`${BASE}/importar`, "POST", {}, undefined],
  [`${BASE}/itens`, "POST", {}, { acao: "arquivar", ids: ["i"] }],
  [`${BASE}/lote`, "POST", {}, { pares: [] }],
  [`${BASE}/preferencias`, "PUT", {}, { exata: false, aproximada: false }],
  [`${BASE}/automacoes`, "POST", {}, { tipo: "DESPESA", texto: "TARIFA" }],
  [`${BASE}/automacoes/[id]`, "PUT", { id: "a" }, { tipo: "DESPESA", texto: "TARIFA" }],
  [`${BASE}/automacoes/[id]`, "DELETE", { id: "a" }, undefined],
  [`${BASE}/automacoes/ordem`, "PUT", {}, { ids: ["a"] }],
  [`${BASE}/automaticas/desfazer`, "POST", {}, { importacaoId: "i" }],
  [`${BASE}/desfazer`, "POST", {}, { movimento: "x" }],
  [`${BASE}/[itemId]/conciliar`, "POST", { itemId: "i" }, { chave: "x" }],
  [`${BASE}/[itemId]/desfazer`, "POST", { itemId: "i" }, {}],
  [`${BASE}/[itemId]/transferencia`, "POST", { itemId: "i" }, {}],
  [`${BASE}/[itemId]/novo-lancamento`, "POST", { itemId: "i" }, {}],
];

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Conciliação PR5: permissão Conciliar extrato (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    execFileSync("psql", [url.replace(/\?.*$/, ""), "-q", "-v", "ON_ERROR_STOP=1", "-f", path.join(RAIZ, "prisma/sql/2027-05-21_conciliacao_bancaria.sql")], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` } });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
      { id: "c9", empresaId: "e2", nome: "Conta da outra", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("só com o Fluxo de caixa: toda rota que grava responde 403 com a explicação", async () => {
    logar({ conciliar: false });
    for (const [rota, metodo, params, corpo] of GRAVAM) {
      const r = rota.endsWith("/importar") ? await importar() : await chamar(rota, metodo, params, corpo);
      expect(r.status, `${metodo} ${rota}`).toBe(403);
      expect(r.json?.erro, `${metodo} ${rota}`).toBe(SEM_PERMISSAO_CONCILIAR);
    }
    expect(await prisma.extratoItem.count()).toBe(0);
    expect(await prisma.conciliacaoAutomacao.count()).toBe(0);
  });

  it("só com o Fluxo de caixa: as telas de leitura continuam abertas", async () => {
    logar({ conciliar: false });
    expect((await chamar(`${BASE}/preferencias`, "GET")).status).toBe(200);
    expect((await chamar(`${BASE}/automacoes`, "GET")).status).toBe(200);
    expect((await chamar(`${BASE}/arquivados`, "GET", {}, undefined, ARQ)).status).toBe(200);
  });

  it("Conciliar sem Fluxo de caixa não grava (nem lê)", async () => {
    logar({ fluxo: false, conciliar: true });
    expect((await importar()).status).toBe(403);
    expect((await chamar(`${BASE}/preferencias`, "PUT", {}, { exata: false, aproximada: true })).status).toBe(403);
    expect((await chamar(`${BASE}/preferencias`, "GET")).status).toBe(403);
    expect(await prisma.extratoItem.count()).toBe(0);
  });

  it("com as duas: importa, arquiva, restaura e salva as preferências como antes", async () => {
    logar();
    const imp = await importar();
    expect(imp.status).toBe(201);
    const itens = await prisma.extratoItem.findMany({ where: { empresaId: "e1" }, orderBy: { idBanco: "asc" } });
    expect(itens).toHaveLength(2);
    expect((await chamar(`${BASE}/itens`, "POST", {}, { acao: "arquivar", ids: [itens[0].id] })).status).toBe(200);
    expect((await chamar(`${BASE}/arquivados`, "GET", {}, undefined, ARQ)).json.linhas).toHaveLength(1);
    expect((await chamar(`${BASE}/itens`, "POST", {}, { acao: "restaurar", ids: [itens[0].id] })).status).toBe(200);
    const pref = await chamar(`${BASE}/preferencias`, "PUT", {}, { exata: true, aproximada: false });
    expect(pref).toEqual({ status: 200, json: { exata: true, aproximada: false } });
  });

  it("o administrador grava sem perfil (papel ADMIN)", async () => {
    logar({ fluxo: false, conciliar: false, role: "ADMIN" });
    expect((await chamar(`${BASE}/preferencias`, "PUT", {}, { exata: true, aproximada: true })).status).toBe(200);
  });

  it("nada da outra empresa: com as duas permissões, a outra empresa não importa na conta da primeira", async () => {
    logar({ empresaId: "e2" });
    const r = await importar("c1");
    expect(r.status).not.toBe(200);
    expect(await prisma.extratoItem.count({ where: { empresaId: "e2" } })).toBe(0);
  });
});

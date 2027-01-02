/**
 * Retornos do orçamento enviado, pelas rotas reais num PostgreSQL real.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/orcamento-retorno-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { criptografar } from "@/lib/crypto";
import { hojeDiaCivil } from "@/lib/fuso";
import { whereListaOrcamentos } from "@/lib/listas/filtros";
import { lerPeriodo } from "@/lib/periodo";

const URL_PG = process.env.PG_TESTE_URL;
process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
const SCHEMA = `teste_retorno_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const em = (dias: number) => hojeDiaCivil(new Date(), dias);
const dia = (d: Date) => d.toISOString().slice(0, 10);

const sessao = vi.hoisted(() => ({ atual: null as any }));
// O Resend recusa todo envio: só o teste do e-mail que falha liga a configuração
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => ({ error: { message: "Domínio não verificado" } }) }; } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "u1") => { sessao.atual = { user: { id, name: "Ana", email: "a@ficticio.test", empresaId, role: "OPERADOR", permissoes } }; };

describe.skipIf(!URL_PG)("Retornos do orçamento (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: e === "e1" ? "12345678000190" : "98765432000110", email: `${e}@ficticio.test` } });
      await prisma.usuario.create({ data: { id: e === "e1" ? "u1" : "u2", empresaId: e, nome: "Ana", email: `u-${e}@ficticio.test`, senha: "x" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente Fictício", celular: "62999990000" } });
    }
  }, 120_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  beforeEach(() => logar());

  const criar = (d: object = {}, e = "e1") => prisma.orcamento.create({ data: {
    empresaId: e, codigo: `ORC-${++n}`, nome: `Orçamento ${n}`, clienteId: `c-${e}`, criadoPorId: e === "e1" ? "u1" : "u2", tokenPublico: `tok-${n}`, status: "RASCUNHO", validadeEm: em(20), totalServicos: 100, totalGeral: 100, ...d } });
  const ler = (id: string) => prisma.orcamento.findUniqueOrThrow({ where: { id } });
  const chamar = async (rota: "enviar" | "retorno" | "status", metodo: "POST" | "PATCH" | "PUT", id: string, corpo: unknown = {}) => {
    const mod: any = rota === "enviar" ? await import("@/app/api/orcamentos/[id]/enviar/route") : rota === "retorno" ? await import("@/app/api/orcamentos/[id]/retorno/route") : await import("@/app/api/orcamentos/[id]/route");
    const r: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, body: JSON.stringify(corpo), headers: { "Content-Type": "application/json" } }), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json().catch(() => null) as any };
  };
  const lista = async (sp: Record<string, string> = { retorno: "hoje", periodo: "todos" }, e = "e1") =>
    (await prisma.orcamento.findMany({ where: whereListaOrcamentos(e, sp, lerPeriodo(sp, new Date(), { permitirTodos: true })), select: { id: true } })).map((o: any) => o.id);

  it("o envio preenche pelo prazo: 3 dias sem configuração, e o da empresa depois", async () => {
    const a = await criar();
    expect((await chamar("enviar", "POST", a.id, { canal: "LINK" })).status).toBe(200);
    expect((await ler(a.id)).retornoEm).toEqual(em(3));
    await prisma.emailConfig.create({ data: { empresaId: "e1", diasLembreteOrcamento: 5 } });
    const b = await criar();
    await chamar("enviar", "POST", b.id, { canal: "WHATSAPP" });
    expect((await ler(b.id)).retornoEm).toEqual(em(5));
    const c = await criar();
    expect((await chamar("status", "PUT", c.id, { status: "ENVIADO" })).status).toBe(200);
    expect((await ler(c.id)).retornoEm).toEqual(em(5));
  });

  it("reenvio guarda a data futura da pessoa; recusado que sai de novo recomeça sem a anotação", async () => {
    const a = await criar({ status: "ENVIADO", enviadoEm: em(-9), retornoEm: em(12), retornoNota: "decide no dia 20" });
    await chamar("enviar", "POST", a.id, { canal: "LINK" });
    expect(await ler(a.id)).toMatchObject({ retornoEm: em(12), retornoNota: "decide no dia 20" });
    const b = await criar({ status: "REPROVADO", enviadoEm: em(-9), retornoEm: em(12), retornoNota: "antiga" });
    await chamar("enviar", "POST", b.id, { canal: "LINK" });
    expect(await ler(b.id)).toMatchObject({ status: "ENVIADO", retornoEm: em(5), retornoNota: null });
  });

  it("o e-mail que falha devolve o retorno e a anotação junto com a situação, também no recusado que sairia de novo", async () => {
    await prisma.emailConfig.updateMany({ where: { empresaId: "e1" }, data: { ativo: true, apiKey: criptografar("re_teste"), remetente: "orcamentos@ficticio.test", nomeRemetente: "Empresa e1" } });
    await prisma.cliente.update({ where: { id: "c-e1" }, data: { email: "cliente@ficticio.test" } });
    try {
      for (const status of ["ENVIADO", "REPROVADO"]) {
        const a = await criar({ status, enviadoEm: em(-9), retornoEm: em(-1), retornoNota: "ligar cedo" });
        expect((await chamar("enviar", "POST", a.id, { canal: "EMAIL" })).json).toMatchObject({ emailEnviado: false, erroEmail: "Domínio não verificado" });
        expect(await ler(a.id)).toMatchObject({ status, enviadoEm: em(-9), retornoEm: em(-1), retornoNota: "ligar cedo" });
      }
    } finally { await prisma.emailConfig.updateMany({ where: { empresaId: "e1" }, data: { ativo: false } }); }
  });

  it("a venda aprovada enviada não ganha retorno", async () => {
    const a = await criar({ status: "APROVADO", dataVenda: em(0) });
    expect((await chamar("enviar", "POST", a.id, { canal: "LINK" })).status).toBe(200);
    expect((await ler(a.id)).retornoEm).toBeNull();
  });

  it("a lista traz os de hoje e os atrasados, também os vencidos; respondido ou cancelado sai; a outra empresa não aparece", async () => {
    await prisma.orcamento.deleteMany({});
    const env = (retornoEm: Date | null, d: object = {}, e = "e1") => criar({ status: "ENVIADO", enviadoEm: em(-9), retornoEm, ...d }, e);
    const hoje = await env(em(0)), atrasado = await env(em(-4)), vencido = await env(em(-2), { validadeEm: em(-1) });
    await env(em(1)); await env(null); await env(em(0), {}, "e2");
    expect((await lista()).sort()).toEqual([hoje.id, atrasado.id, vencido.id].sort());
    for (const [o, status] of [[hoje, "APROVADO"], [atrasado, "REPROVADO"], [vencido, "CANCELADO"]] as const) {
      await prisma.orcamento.update({ where: { id: o.id }, data: { status } });
      expect(await lista()).not.toContain(o.id);
    }
    expect(await lista()).toEqual([]);
  });

  it("alterar: grava, entra uma vez na linha do tempo, e em branco sai da lista", async () => {
    const o = await criar({ status: "ENVIADO", enviadoEm: em(-9), retornoEm: em(-1) });
    const corpo = { retornoEm: dia(em(2)), retornoNota: "falar com o síndico" };
    for (let i = 0; i < 2; i++) expect((await chamar("retorno", "PATCH", o.id, corpo)).status).toBe(200);
    expect(await ler(o.id)).toMatchObject({ retornoEm: em(2), retornoNota: "falar com o síndico", status: "ENVIADO" });
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: o.id, tipo: "RETORNO" } })).toBe(1);
    expect((await chamar("retorno", "PATCH", o.id, { retornoEm: dia(em(-1)) })).json).toMatchObject({ campos: { retornoEm: expect.any(String) } });
    await chamar("retorno", "PATCH", o.id, { retornoEm: "" });
    expect(await ler(o.id)).toMatchObject({ retornoEm: null, retornoNota: null });
  });

  it("o WhatsApp vem com a mensagem e a sugestão; não muda o orçamento, só registra que foi aberto", async () => {
    const o = await criar({ status: "ENVIADO", enviadoEm: em(-9), retornoEm: em(-1), retornoNota: "interno" });
    const antes = await ler(o.id);
    const r = await chamar("retorno", "POST", o.id);
    expect(r).toMatchObject({ status: 200, json: { proximo: dia(em(5)) } });
    const url = new URL(r.json.whatsappUrl), texto = decodeURIComponent(r.json.whatsappUrl);
    expect(url.hostname).toMatch(/wa\.me|whatsapp/);
    expect(texto).toContain(`/orcamento/${o.tokenPublico}`);
    expect(texto).not.toContain("interno");
    expect(await ler(o.id)).toEqual(antes);
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: o.id, tipo: "RETORNO_WHATSAPP" } })).toBe(1);
  });

  it("sem permissão de editar 403; de outra empresa e fora do escopo 404; já respondido 409; cliente sem celular 400", async () => {
    const o = await criar({ status: "ENVIADO", enviadoEm: em(-9), retornoEm: em(0) });
    logar(montarPermissoes({ orcamentos: ["visualizar"] }));
    for (const m of ["PATCH", "POST"] as const) expect((await chamar("retorno", m, o.id)).status).toBe(403);
    logar(permissoesTotais(), "e2", "u2");
    for (const m of ["PATCH", "POST"] as const) expect((await chamar("retorno", m, o.id)).status).toBe(404);
    logar();
    await prisma.cliente.update({ where: { id: "c-e1" }, data: { celular: null } });
    expect((await chamar("retorno", "POST", o.id)).status).toBe(400);
    await prisma.orcamento.update({ where: { id: o.id }, data: { status: "APROVADO" } });
    for (const m of ["PATCH", "POST"] as const) expect((await chamar("retorno", m, o.id, { retornoEm: dia(em(3)) })).status).toBe(409);
  });

  it("o SQL roda duas vezes e não muda o que existe", async () => {
    const o = await criar({ status: "ENVIADO", retornoEm: em(4), retornoNota: "fica" });
    for (let i = 0; i < 2; i++) execFileSync("psql", [URL_PG!, "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO "${SCHEMA}"`, "-f", "prisma/sql/2027-08-01_retorno_do_orcamento.sql"], { cwd: RAIZ, stdio: "pipe" });
    expect(await ler(o.id)).toMatchObject({ retornoEm: em(4), retornoNota: "fica" });
  });
});

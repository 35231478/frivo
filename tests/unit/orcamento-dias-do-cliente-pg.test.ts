/**
 * Dias indicados pelo cliente, pela aprovação real no link, num PostgreSQL real.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/orcamento-dias-do-cliente-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes } from "@/lib/permissoes";
import { chaveHojeBR, hojeDiaCivil } from "@/lib/fuso";
import { textoDosDias } from "@/lib/orcamentos/dias-do-cliente";
import { versaoDoOrcamento } from "@/lib/publico/ja-respondido";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dias_cliente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const fila = vi.hoisted(() => [] as (() => unknown)[]);
const push = vi.hoisted(() => [] as any[]);
const emails = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: async () => null }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (f: () => unknown) => { fila.push(f); } }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<object>()), enviarPush: async (p: any) => { push.push(p); return null; } }));
vi.mock("@/lib/notificacoes-email/servidor", async (orig) => ({ ...(await orig<object>()), enviarEmailAoUsuario: async (_e: string, _u: unknown, _t: string, _a: string, html: string) => { emails.push(html); return { ok: true }; } }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("dias indicados pelo cliente (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    const usuario = async (id: string, permissoes: Parameters<typeof montarPermissoes>[0]) => {
      await prisma.perfilAcesso.create({ data: { id: `p-${id}`, empresaId: "e1", nome: id, tipo: "SUPERVISOR", permissoes: montarPermissoes(permissoes) } });
      await prisma.usuario.create({ data: { id, empresaId: "e1", nome: id, email: `${id}@ficticio.test`, senha: "x", role: "OPERADOR", perfilAcessoId: `p-${id}` } });
    };
    await usuario("vende", { orcamentos: ["visualizar", "criar", "editar"] });
    await usuario("agenda", { ordens: ["visualizar", "editar"] });
    await usuario("soVe", { ordens: ["visualizar"] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", unidades: { create: { id: "un1", empresaId: "e1", nome: "Sede" } } } });
  }, 120_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  beforeEach(() => { fila.length = push.length = emails.length = 0; });

  const criar = (d: object = {}) => prisma.orcamento.create({ data: {
    empresaId: "e1", codigo: `ORC-${++n}`, nome: `Orçamento ${n}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "vende", tokenPublico: `tok-${n}`, status: "ENVIADO", enviadoEm: new Date(), validadeEm: hojeDiaCivil(new Date(), 20),
    totalServicos: 1000, totalGeral: 1000, servicos: { create: { descricao: "Limpeza", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, ordem: 0 } }, ...d } });
  async function aprovar(o: any, corpo: object = {}) {
    const { POST } = await import("@/app/api/publico/orcamentos/[token]/aprovar/route");
    const r = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ nome: "Helena Prado", cpf: "529.982.247-25", assinaturaUrl: PNG, versao: versaoDoOrcamento(o), ...corpo }) }), { params: Promise.resolve({ token: o.tokenPublico }) });
    for (const f of fila.splice(0)) await f();
    return { status: r.status, json: await r.json() as any };
  }
  const ler = (id: string) => prisma.orcamento.findUniqueOrThrow({ where: { id }, include: { osGerada: { include: { atividades: true } } } });

  it("grava em ordem, avisa quem vende e quem agenda, e não marca a agenda", async () => {
    const o = await criar(), dias = [chaveHojeBR(5), chaveHojeBR(2)];
    expect((await aprovar(o, { dias, periodo: "MANHA" })).status).toBe(200);
    const d = await ler(o.id), texto = textoDosDias(d)!;
    expect(d).toMatchObject({ status: "APROVADO", diasIndicados: [dias[1], dias[0]], periodoIndicado: "MANHA" });
    expect(d.osGerada.atividades.map((a: any) => a.dataAgendada)).toEqual([null]);
    const resposta = push.find((p) => p.tipo === "ORCAMENTO_RESPOSTA"), os = push.find((p) => p.tipo === "SOLICITACAO_PORTAL");
    expect(resposta.mensagem.corpo).toContain(`Dias indicados: ${texto}.`);
    expect(os).toMatchObject({ usuarios: ["agenda"], mensagem: { url: `/ordens/${d.osGerada.id}` } });
    expect(emails[0]).toContain(texto);
    expect((await prisma.orcamentoEvento.findFirst({ where: { orcamentoId: o.id, tipo: "APROVADO" } })).detalhe).toBe(`Helena Prado. Dias indicados: ${texto}`);
  });

  it("sem indicar, a aprovação é a de sempre", async () => {
    const o = await criar();
    expect((await aprovar(o)).status).toBe(200);
    expect(await ler(o.id)).toMatchObject({ diasIndicados: [], periodoIndicado: null });
    expect(push.map((p) => p.tipo)).toEqual(["ORCAMENTO_RESPOSTA"]);
    expect(emails[0]).not.toContain("indicados");
    expect((await prisma.orcamentoEvento.findFirst({ where: { orcamentoId: o.id, tipo: "APROVADO" } })).detalhe).toBe("Helena Prado");
  });

  it("o valor e a cobrança são os mesmos com e sem os dias", async () => {
    const a = await criar(), b = await criar();
    await aprovar(a); await aprovar(b, { dias: [chaveHojeBR(3)] });
    const contas = (id: string) => prisma.medicao.findMany({ where: { itens: { some: { orcamentoId: id } } }, select: { valorTotal: true, valorLiquido: true, status: true } });
    expect(await contas(b.id)).toEqual(await contas(a.id));
    expect((await contas(a.id)).length).toBe(1);
  });

  it("dia passado: 400 com o motivo, e nada é aprovado", async () => {
    const o = await criar();
    expect(await aprovar(o, { dias: [chaveHojeBR(-1)] })).toEqual({ status: 400, json: { erro: "Este dia já passou. Escolha outro." } });
    expect((await ler(o.id)).status).toBe("ENVIADO");
  });

  it("proposta de contrato ignora os dias; aprovada de novo pela equipe, a indicação antiga sai", async () => {
    const p = await criar({ tipo: "PROPOSTA_CONTRATO" });
    expect((await aprovar(p, { dias: [chaveHojeBR(3)], periodo: "TARDE" })).status).toBe(200);
    expect(await ler(p.id)).toMatchObject({ diasIndicados: [], periodoIndicado: null });
    const o = await criar({ diasIndicados: [chaveHojeBR(3)], periodoIndicado: "TARDE" });
    const { registrarAprovacaoDaEquipe } = await import("@/lib/orcamentos/aprovacao-equipe-server");
    expect((await registrarAprovacaoDaEquipe("e1", o.id, { nome: "Helena", canal: "TELEFONE" }, { id: "vende", nome: "vende" })).ok).toBe(true);
    expect(await ler(o.id)).toMatchObject({ diasIndicados: [], periodoIndicado: null });
  });

  it("o SQL roda duas vezes e não muda o que existe", async () => {
    const o = await criar({ diasIndicados: [chaveHojeBR(3)], periodoIndicado: "TARDE" });
    for (let i = 0; i < 2; i++) execFileSync("psql", [URL_PG!, "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO "${SCHEMA}"`, "-f", "prisma/sql/2027-08-02_dias_indicados_pelo_cliente.sql"], { cwd: RAIZ, stdio: "pipe" });
    expect(await ler(o.id)).toMatchObject({ diasIndicados: [chaveHojeBR(3)], periodoIndicado: "TARDE" });
  });
});

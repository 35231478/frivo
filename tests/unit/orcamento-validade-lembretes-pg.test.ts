/**
 * A validade renovada recomeça a contagem de lembretes (decisão de 01/01/2027), pela tela de reabrir e pelo formulário.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/orcamento-validade-lembretes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { hojeDiaCivil } from "@/lib/fuso";
import { lembreteDoEnviado, lembretesDaValidadeNova, podeLembrar } from "@/lib/orcamentos/lembretes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_validade_lembretes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA = 86_400_000;
const em = (dias: number) => new Date(hojeDiaCivil().getTime() + dias * DIA);
const dia = (d: Date) => d.toISOString().slice(0, 10);

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", name: "Ana", email: "u1@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() } })) }));

describe("lembretesDaValidadeNova", () => {
  const zera = { totalLembretes: 0, lembreteEnviadoEm: null };
  it("só a validade mais adiante (ou sem data) recomeça a contagem", () => {
    expect(lembretesDaValidadeNova(em(-2), em(10))).toEqual(zera);
    expect(lembretesDaValidadeNova(em(5), null)).toEqual(zera);
    expect(lembretesDaValidadeNova(em(5), em(5))).toBeNull();
    expect(lembretesDaValidadeNova(em(5), em(3))).toBeNull();
    expect(lembretesDaValidadeNova(null, em(3))).toBeNull();
  });
});

describe.skipIf(!URL_PG)("Validade renovada e lembretes (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "u1@ficticio.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício" } });
  }, 120_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  /** Três lembretes já saíram (o limite), o último com a validade anterior vencida */
  const criar = (validadeEm: Date) => prisma.orcamento.create({ data: {
    empresaId: "e1", codigo: `ORC-${++n}`, nome: `Orçamento ${n}`, clienteId: "c1", criadoPorId: "u1", tokenPublico: `tok-${n}`, status: "RASCUNHO",
    validadeEm, totalServicos: 100, totalGeral: 100, totalLembretes: 3, lembreteEnviadoEm: new Date(),
  } });
  const contagem = (id: string) => prisma.orcamento.findUnique({ where: { id }, select: { totalLembretes: true, lembreteEnviadoEm: true } });
  const chamar = async (rota: "orcamentos/[id]" | "orcamentos/[id]/validade", metodo: "PUT" | "PATCH", id: string, corpo: unknown) => {
    const mod: any = rota === "orcamentos/[id]" ? await import("@/app/api/orcamentos/[id]/route") : await import("@/app/api/orcamentos/[id]/validade/route");
    const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, body: JSON.stringify(corpo), headers: { "Content-Type": "application/json" } }), { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const formulario = (validadeEm: Date) => ({
    clienteId: "c1", tipo: "COMUM", nome: "Limpeza", validadeEm: dia(validadeEm), ordensServicoIds: [], produtos: [],
    servicos: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 100, valorTotal: 100 }],
  });

  it("nova validade ao reabrir: zera a contagem, e o orçamento volta a ser lembrado", async () => {
    const o = await criar(em(-2));
    expect((await chamar("orcamentos/[id]/validade", "PATCH", o.id, { validadeEm: dia(em(10)) })).status).toBe(200);
    expect(await contagem(o.id)).toEqual({ totalLembretes: 0, lembreteEnviadoEm: null });
    const cfg = { lembreteOrcNaoRespondido: true, lembreteOrcVencendo: true, lembreteOrcVencido: true, diasLembreteOrcamento: 3, diasLembreteOrcamentoVencendo: 3, maxLembretesOrcamento: 3, pararSeVisualizado: false };
    const agora = new Date(Date.now() + 8 * DIA);
    const atual = { ...(await contagem(o.id)), lembretesAtivos: true, visualizadoEm: null, validadeEm: em(10), enviadoEm: new Date() };
    expect([podeLembrar(cfg, atual, agora), lembreteDoEnviado(cfg, atual, agora)]).toEqual([true, "vencendo"]);
  });

  it("o enviado reaberto recomeça o ciclo inteiro com validade maior, igual ou menor", async () => {
    for (const nova of [15, 5, 3]) {
      const o = await criar(em(5));
      await prisma.orcamento.update({ where: { id: o.id }, data: { status: "ENVIADO", enviadoEm: em(-4), visualizadoEm: em(-3), visualizacoes: 2, respostaVistaEm: em(-2) } });
      expect((await chamar("orcamentos/[id]", "PUT", o.id, { ...formulario(em(nova)), reabrir: true })).status).toBe(200);
      expect(await prisma.orcamento.findUnique({ where: { id: o.id } })).toMatchObject({ status: "RASCUNHO", validadeEm: em(nova), enviadoEm: null, visualizadoEm: null, visualizacoes: 0, respostaVistaEm: null, totalLembretes: 0, lembreteEnviadoEm: null });
    }
  });

  it("nova validade pelo formulário: zera; a mesma validade ou uma menor mantém a contagem", async () => {
    const nova = await criar(em(2)), mesma = await criar(em(5)), menor = await criar(em(5));
    const r = await chamar("orcamentos/[id]", "PUT", nova.id, formulario(em(15)));
    expect([r.status, r.json?.erro]).toEqual([200, undefined]);
    await chamar("orcamentos/[id]", "PUT", mesma.id, formulario(em(5)));
    await chamar("orcamentos/[id]", "PUT", menor.id, formulario(em(3)));
    expect((await Promise.all([nova, mesma, menor].map((o) => contagem(o.id)))).map((c) => c.totalLembretes)).toEqual([0, 3, 3]);
  });
});

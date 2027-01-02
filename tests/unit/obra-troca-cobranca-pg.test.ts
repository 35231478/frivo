/**
 * Gerar a obra de um orçamento que já foi cobrado na aprovação (PostgreSQL real, rotas reais). Dados fictícios.
 *  - intacta (sem boleto, sem nota, sem recebimento): com o pedido da janela, a fatura é cancelada e o plano da obra nasce
 *    com as mesmas datas e valores; sem o pedido, nada muda;
 *  - com boleto, nota, recebimento ou faturada em partes: a janela diz por quê, e forçar a troca recusa sem criar a obra;
 *  - pede as permissões de faturamento e de medições da obra.
 *
 *   PG_TESTE_URL=postgresql://… npx vitest run tests/unit/obra-troca-cobranca-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_obra_troca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ permissoes: null as any }));
vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => ({ user: { id: "uA", name: "Ana (fictícia)", email: "ana@x.exemplo", empresaId: "e1", role: "OPERADOR", permissoes: sessao.permissoes, tecnicoId: null } })),
}));

async function chamar(rota: string, metodo: string, id: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Gerar obra troca a cobrança do orçamento (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  let orc: string;

  const logar = (p: Permissoes = permissoesTotais()) => { sessao.permissoes = p; };
  const faturar = (corpo?: unknown) => chamar("orcamentos/[id]/faturar", "POST", orc, corpo);
  const cobranca = async () => (await import("@/lib/projetos/troca-da-cobranca-server")).cobrancaDoOrcamento("e1", orc);
  const gerar = (trocarFaturaId?: string | null) => chamar("projetos", "POST", "", { titulo: "Sede", clienteId: "c1", valorFechado: 10000, orcamentoId: orc, ...(trocarFaturaId && { trocarFaturaId }) });
  const fatura = () => prisma.medicao.findFirst({ orderBy: { criadoEm: "desc" } });
  /** O que está para receber, uma vez só: [vencimento, valor, de onde] */
  const vivas = async () => (await prisma.contaReceber.findMany({ where: { status: { notIn: ["CANCELADO", "PARCELADO"] }, excluidaEm: null }, orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }] }))
    .map((c: any) => [c.dataVencimento.toISOString().slice(0, 10), Number(c.valor), c.projetoId ? "obra" : c.medicaoId || c.lancamentoId ? "fatura" : "orçamento"]);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04252011000110", email: "e@x.exemplo" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@x.exemplo", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" } });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(async () => {
    logar();
    await prisma.notaFiscal.deleteMany({});
    await prisma.contaReceber.deleteMany({});
    await prisma.medicao.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.orcamento.deleteMany({});
    n++;
    orc = (await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: `ORC-${n}`, nome: "Climatização da sede", clienteId: "c1", criadoPorId: "uA", status: "APROVADO", tokenPublico: `tok-${n}`, totalGeral: 10000, totalServicos: 10000,
      servicos: { create: [{ descricao: "Instalação", quantidade: 1, valorUnitario: 10000, valorTotal: 10000, ordem: 0 }] },
    } })).id;
  });

  it("orçamento ainda não cobrado: nada a oferecer", async () => {
    expect(await cobranca()).toBeNull();
    expect((await gerar()).status).toBe(201);
  });

  it("intacta e parcelada: a janela oferece; trocada, a obra cobra com as mesmas datas e valores, uma vez só", async () => {
    await faturar({ parcelamento: { quantidade: 3, primeiroVencimento: "2027-03-10" } });
    const antes = await vivas(), f = await fatura();
    expect(antes.map((c: any) => c[2])).toEqual(["fatura", "fatura", "fatura"]);
    expect(await cobranca()).toEqual({ medicaoId: f.id, numeros: `Fatura ${f.numero.replace("MED-", "")}`, valor: 10000, parcelas: 3, motivo: null });
    const r = await gerar(f.id);
    expect(r.status).toBe(201);
    const depois = await vivas();
    expect(depois.map((c: any) => c.slice(0, 2))).toEqual(antes.map((c: any) => c.slice(0, 2)));
    expect(depois.every((c: any) => c[2] === "obra")).toBe(true);
    expect((await fatura()).status).toBe("CANCELADA");
    const obra = await prisma.projeto.findUnique({ where: { id: r.json.id }, include: { parcelas: true } });
    expect([obra.planoRecebimento, obra.parcelas.length]).toEqual(["ENTRADA_PARCELAS", 3]);
    // O orçamento não volta para o "a faturar": quem cobra é a obra
    expect(await (await import("@/lib/financeiro/a-faturar")).totalAFaturar("e1")).toEqual({ valor: 0, quantidade: 0 });
    expect((await faturar()).status).toBe(409);
  });

  it("à vista: vira uma parcela só", async () => {
    await faturar();
    const antes = await vivas();
    expect((await gerar((await fatura()).id)).status).toBe(201);
    expect(await vivas()).toEqual([[antes[0][0], 10000, "obra"]]);
  });

  it("sem marcar a troca, a cobrança fica como estava", async () => {
    await faturar({ parcelamento: { quantidade: 2 } });
    const antes = await vivas();
    expect((await gerar()).status).toBe(201);
    expect(await vivas()).toEqual(antes);
    expect((await fatura()).status).not.toBe("CANCELADA");
  });

  const casos: [string, string, (f: any, c: any) => Promise<unknown>][] = [
    ["boleto emitido", "A fatura já tem boleto.", (_f, c) => prisma.contaReceber.update({ where: { id: c.id }, data: { boletoStatus: "EMITIDO" } })],
    ["nota a caminho", "A fatura já tem nota fiscal.", (f) => prisma.notaFiscal.create({ data: { empresaId: "e1", medicaoId: f.id, clienteId: "c1", origem: "MEDICAO", ambiente: "HOMOLOGACAO", status: "PROCESSANDO", grupo: "g", valorServicos: 10000, discriminacao: "x", tomadorCpfCnpj: "11222333000181", tomadorNome: "x" } })],
    ["parte recebida", "A fatura já tem recebimento.", (_f, c) => prisma.contaReceber.update({ where: { id: c.id }, data: { valorRecebido: 100 } })],
  ];
  it.each(casos)("com %s: explica, e forçar a troca recusa sem criar obra nem cancelar", async (_nome, motivo, mexer) => {
    await faturar();
    const f = await fatura();
    await mexer(f, await prisma.contaReceber.findFirst({ where: { medicaoId: f.id } }));
    const antes = await vivas();
    expect(await cobranca()).toMatchObject({ medicaoId: null, motivo });
    const r = await gerar(f.id);
    expect([r.status, r.json.erro]).toEqual([409, `${motivo} A troca não foi feita. Atualize a página.`]);
    expect(await prisma.projeto.count()).toBe(0);
    expect(await vivas()).toEqual(antes);
  });

  it("faturado em partes: fica como está", async () => {
    await faturar({ parcial: { tipo: "VALOR", valor: 3000 } });
    expect(await cobranca()).toMatchObject({ medicaoId: null, valor: 3000, motivo: "O orçamento foi faturado em partes ou junto com outra cobrança." });
  });

  it("sem a permissão de faturamento ou de medições da obra: 403, nada muda", async () => {
    await faturar();
    const f = await fatura(), antes = await vivas();
    for (const p of [montarPermissoes({ projetos: ["visualizar", "criar", "editar", "medicoes"], orcamentos: ["visualizar"] }), montarPermissoes({ projetos: ["visualizar", "criar", "editar"], orcamentos: ["visualizar"], financeiro: ["visualizar", "medicoes"] })]) {
      logar(p);
      expect((await gerar(f.id)).status).toBe(403);
    }
    expect(await prisma.projeto.count()).toBe(0);
    expect(await vivas()).toEqual(antes);
  });
});

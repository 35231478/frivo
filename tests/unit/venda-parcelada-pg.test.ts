/**
 * VENDA AVULSA PARCELADA (22/12) — com PostgreSQL real, pelas rotas de verdade:
 *  - POST /api/orcamentos grava "parcelas" (2 a 48; 1 ou vazio = à vista, nulo); fora da faixa é recusado no campo;
 *  - o PUT que não manda o campo mantém o gravado; virar venda recorrente (proposta) zera as parcelas;
 *  - a aprovação pela equipe gera a conta a receber já dividida (1/N…N/N, mensais, a soma bate); à vista, uma conta só,
 *    como sempre (nada muda para quem não usa);
 *  - multiempresa: o orçamento de outra empresa não é lido nem aprovado (404).
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/venda-parcelada-pg --fileParallelism=false
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_venda_parcelada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });

const corpoBase = (extra: Record<string, unknown> = {}) => ({
  nome: "Instalação de 2 splits", clienteId: "c1", tipo: "COMUM",
  servicos: [{ catalogoId: "s1", descricao: "Instalação de split", quantidade: 2, valorUnitario: 900, valorTotal: 1800 }],
  produtos: [], ordensServicoIds: [], descontoServicos: 0, tipoDescontoServicos: "VALOR", descontoProdutos: 0, tipoDescontoProdutos: "VALOR",
  ...extra,
});

describe.skipIf(!URL_PG)("venda avulsa parcelada (banco)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  const req = (url: string, metodo: string, corpo?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

  async function criar(extra: Record<string, unknown> = {}) {
    const { POST } = await import("@/app/api/orcamentos/route");
    const res = await POST(req("/api/orcamentos", "POST", corpoBase(extra)));
    return { status: res.status, corpo: await res.json() };
  }
  async function aprovar(id: string) {
    const { POST } = await import("@/app/api/orcamentos/[id]/aprovacao-equipe/route");
    const res = await POST(req(`/api/orcamentos/${id}/aprovacao-equipe`, "POST", { nome: "Carlos", canal: "TELEFONE" }), ctx(id));
    return { status: res.status, corpo: await res.json() };
  }
  /** As contas da fatura gerada na aprovação (o lançamento e as parcelas dele) */
  const contasDo = (medicaoId: string) => prisma.contaReceber.findMany({
    where: { empresaId: "e1", OR: [{ medicaoId }, { lancamento: { medicaoId } }] },
    select: { numero: true, status: true, parcelaNumero: true, parcelaTotal: true, valor: true, dataVencimento: true, lancamentoId: true },
    orderBy: [{ parcelaNumero: "asc" }],
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));

    for (const e of ["e1", "e2"]) await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: e === "e1" ? "12345678000190" : "98765432000110", email: `${e}@ficticio.test` } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" } });
    await prisma.usuario.create({ data: { id: "u2", empresaId: "e2", nome: "Bia", email: "bia@ficticio.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Cliente de Outra", cpfCnpj: "11444777000161", tipoPessoa: "JURIDICA" } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Instalação de split", valorPadrao: 900 } });
    await prisma.orcamento.create({ data: { id: "oOutra", empresaId: "e2", clienteId: "c2", codigo: "ORC-X", nome: "De outra", criadoPorId: "u2", status: "RASCUNHO", tokenPublico: "tok-outra", parcelas: 3 } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("POST grava as parcelas; 1 e vazio = à vista (nulo); 1 a 48 fora da faixa é recusado no campo", async () => {
    const seis = await criar({ parcelas: 6 });
    expect(seis.status).toBe(201);
    expect((await prisma.orcamento.findUnique({ where: { id: seis.corpo.id } }))!.parcelas).toBe(6);
    for (const v of [1, "", null, undefined]) {
      const r = await criar(v === undefined ? {} : { parcelas: v });
      expect(r.status).toBe(201);
      expect((await prisma.orcamento.findUnique({ where: { id: r.corpo.id } }))!.parcelas).toBeNull();
    }
    for (const v of [49, 0, 2.5]) {
      const r = await criar({ parcelas: v });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.corpo)).toContain("parcelas");
    }
  });

  it("PUT sem o campo mantém; com 4 troca; virar venda recorrente zera", async () => {
    const { PUT } = await import("@/app/api/orcamentos/[id]/route");
    const { corpo } = await criar({ parcelas: 3 });
    const { parcelas: _p, ...semCampo } = corpoBase() as any;
    expect((await PUT(req(`/api/orcamentos/${corpo.id}`, "PUT", semCampo), ctx(corpo.id))).status).toBe(200);
    expect((await prisma.orcamento.findUnique({ where: { id: corpo.id } }))!.parcelas).toBe(3);
    expect((await PUT(req(`/api/orcamentos/${corpo.id}`, "PUT", corpoBase({ parcelas: 4 })), ctx(corpo.id))).status).toBe(200);
    expect((await prisma.orcamento.findUnique({ where: { id: corpo.id } }))!.parcelas).toBe(4);
    const proposta = corpoBase({ tipo: "PROPOSTA_CONTRATO", parcelas: 4, valorMensal: 1200, frequenciaContrato: "MENSAL", vigenciaMeses: 12 });
    const r = await PUT(req(`/api/orcamentos/${corpo.id}`, "PUT", proposta), ctx(corpo.id));
    expect(r.status).toBe(200);
    const o = (await prisma.orcamento.findUnique({ where: { id: corpo.id } }))!;
    expect(o.tipo).toBe("PROPOSTA_CONTRATO");
    expect(o.parcelas).toBeNull();
  });

  it("aprovada em 6x: a conta a receber sai dividida em 6 parcelas mensais (1/6…6/6) e a soma bate", async () => {
    const { corpo } = await criar({ parcelas: 6 });
    const a = await aprovar(corpo.id);
    expect(a.status).toBe(200);
    expect(a.corpo.gerado.cobranca.feito).toBe("criada");
    const contas = await contasDo(a.corpo.gerado.cobranca.id);
    const parcelas = contas.filter((c) => c.lancamentoId);
    expect(parcelas.map((c) => `${c.parcelaNumero}/${c.parcelaTotal}`)).toEqual(["1/6", "2/6", "3/6", "4/6", "5/6", "6/6"]);
    expect(parcelas.reduce((s, c) => s + Number(c.valor), 0)).toBeCloseTo(1800, 2);
    const meses = parcelas.map((c) => c.dataVencimento!.getUTCFullYear() * 12 + c.dataVencimento!.getUTCMonth());
    expect(meses.every((m, i) => i === 0 || m - meses[i - 1] === 1)).toBe(true);
    // o lançamento original fica como PARCELADO (fora das somas), como no Faturar parcelado
    expect(contas.filter((c) => !c.lancamentoId).map((c) => c.status)).toEqual(["PARCELADO"]);
  });

  it("aprovada à vista: uma conta só, como sempre", async () => {
    const { corpo } = await criar();
    const a = await aprovar(corpo.id);
    expect(a.status).toBe(200);
    const contas = await contasDo(a.corpo.gerado.cobranca.id);
    expect(contas).toHaveLength(1);
    expect(contas[0].parcelaNumero).toBeNull();
    expect(Number(contas[0].valor)).toBeCloseTo(1800, 2);
  });

  it("multiempresa: o orçamento de outra empresa não é lido nem aprovado", async () => {
    const { GET } = await import("@/app/api/orcamentos/[id]/route");
    expect((await GET(req("/api/orcamentos/oOutra", "GET"), ctx("oOutra"))).status).toBe(404);
    expect((await aprovar("oOutra")).status).toBe(404);
    expect((await prisma.orcamento.findUnique({ where: { id: "oOutra" } }))!.status).toBe("RASCUNHO");
    expect(await prisma.contaReceber.count({ where: { empresaId: "e2" } })).toBe(0);
  });
});

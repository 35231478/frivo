/**
 * Número da parcela, coluna própria (pedido do Edione, 22/12): a coluna "Parcela" das listas de contas a receber e a pagar
 * mostra a posição na série e ordena pelo número; o histórico do cliente mostra o número na frente do pagamento.
 *  - puro: posicaoNoConjunto e a ordem pela regra (vazias no fim nos dois sentidos);
 *  - banco: a consulta da lista na ordem da coluna (parcelado, repetição, contrato com e sem fim; despesa parcelada e
 *    repetição sem fim), sem contas de outra empresa, e o histórico do cliente com "2/3 - ..." e "7 - ...".
 * Rodar:
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/parcela-coluna-pg --fileParallelism=false
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { posicaoNoConjunto } from "@/lib/financeiro/parcelas";
import { ORDEM_NA_REGRA, lerOrdemReceber, ordenarNaRegra } from "@/lib/financeiro/lista-receber";
import { ORDEM_NA_REGRA_PAGAR, lerOrdemPagar, ordenarNaRegraPagar } from "@/lib/financeiro/lista-pagar";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_parcela_coluna_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const D = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

describe("coluna Parcela (puro)", () => {
  it("a posição: a da parcela, a da ocorrência ou a do contrato; fora de série, null", () => {
    expect(posicaoNoConjunto({ parcelaNumero: 2, parcelaTotal: 3 })).toBe(2);
    expect(posicaoNoConjunto({ recorrenciaNumero: 5, recorrenciaTotal: 12 })).toBe(5);
    expect(posicaoNoConjunto({ contratoParcela: 7, contratoParcelaTotal: null })).toBe(7);
    expect(posicaoNoConjunto({})).toBeNull();
  });

  it("a URL aceita ordem=parcela e as duas listas a ordenam pela regra", () => {
    expect(lerOrdemReceber({ ordem: "parcela", dir: "desc" })).toEqual({ chave: "parcela", dir: "desc" });
    expect(lerOrdemPagar({ ordem: "parcela" })).toEqual({ chave: "parcela", dir: "asc" });
    expect(ORDEM_NA_REGRA.has("parcela")).toBe(true);
    expect(ORDEM_NA_REGRA_PAGAR.has("parcela")).toBe(true);
  });

  it("pelo número; as que não são de série no fim nos dois sentidos; empate na ordem de chegada", () => {
    const l = (id: string, parcela: number | null) => ({ id, status: "A_RECEBER", valor: 1, dataVencimento: null, formaPagamento: null, parcela });
    const ls = [l("avulsa", null), l("p3", 3), l("p1a", 1), l("p10", 10), l("p1b", 1)];
    expect(ordenarNaRegra(ls, { chave: "parcela", dir: "asc" }).map((c) => c.id)).toEqual(["p1a", "p1b", "p3", "p10", "avulsa"]);
    expect(ordenarNaRegra(ls, { chave: "parcela", dir: "desc" }).map((c) => c.id)).toEqual(["p10", "p3", "p1a", "p1b", "avulsa"]);
    const lp = (id: string, parcela: number | null) => ({ id, status: "PENDENTE", saldoRestante: 1, dataVencimento: null, formaPagamento: null, parcela });
    expect(ordenarNaRegraPagar([lp("a", null), lp("b", 2), lp("c", 1)], { chave: "parcela", dir: "asc" }).map((c) => c.id)).toEqual(["c", "b", "a"]);
  });
});

describe.skipIf(!URL_PG)("coluna Parcela e histórico do cliente (banco)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));

    for (const e of ["e1", "e2"]) await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: e === "e1" ? "12345678000190" : "98765432000110", email: `${e}@ficticio.test` } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Cliente de Outra", cpfCnpj: "11444777000161", tipoPessoa: "JURIDICA" } });
    // Contrato SEM fim, desde jan/2026: a cobrança de jul/2026 é a 7ª
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: D("2026-01-01") } });
    await prisma.contaReceberRecorrencia.create({ data: {
      id: "rr1", empresaId: "e1", clienteId: "c1", descricao: "Locação", valor: 100, diaVencimento: 10,
      primeiroVencimento: D("2026-10-10"), competenciaInicial: D("2026-10-01"), ocorrencias: 12,
    } });
    let n = 0;
    const cr = (id: string, dados: Record<string, unknown>) => prisma.contaReceber.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: `CR-${++n}`, descricao: "Conta", valor: 100, status: "A_RECEBER", dataVencimento: D("2026-12-10"), ...dados,
    } });
    await cr("lanc", { descricao: "Venda 1201", status: "PARCELADO", parcelaTotal: 3, valor: 300 });
    await cr("p2", { descricao: "Venda 1201 — parcela 2/3", lancamentoId: "lanc", parcelaNumero: 2, parcelaTotal: 3, status: "RECEBIDO", valorRecebido: 100 });
    await cr("p1", { descricao: "Venda 1201 — parcela 1/3", lancamentoId: "lanc", parcelaNumero: 1, parcelaTotal: 3 });
    await cr("r5", { descricao: "Locação", recorrenciaId: "rr1", recorrenciaNumero: 5 });
    await cr("k7", { descricao: "Contrato de manutenção", contratoId: "k1", refAno: 2026, refMes: 7, status: "RECEBIDO", valorRecebido: 100 });
    await cr("avulsa", { descricao: "Serviço avulso" });
    await prisma.contaReceber.create({ data: { id: "outra", empresaId: "e2", clienteId: "c2", numero: "CR-X", descricao: "De outra empresa", valor: 1, status: "A_RECEBER", parcelaNumero: 9, parcelaTotal: 9 } });
    await prisma.contaReceberRecebimento.createMany({ data: [
      { empresaId: "e1", contaReceberId: "p2", valor: 100, data: D("2026-11-10") },
      { empresaId: "e1", contaReceberId: "k7", valor: 100, data: D("2026-07-10") },
    ] });

    // Despesas: parcelada (1/2 e 2/2), repetição SEM fim (a 1ª e a 2ª ocorrência) e uma avulsa
    await prisma.contaPagarRecorrencia.create({ data: { id: "pr1", empresaId: "e1", favorecidoNome: "Imobiliária", descricao: "Aluguel", valor: 1000, diaVencimento: 20, inicioAno: 2026, inicioMes: 11 } });
    let m = 0;
    const cp = (id: string, dados: Record<string, unknown>) => prisma.contaPagar.create({ data: {
      id, empresaId: "e1", numero: `CP-${++m}`, fornecedor: "Fornecedor", descricao: "Despesa", valorTotal: 10, saldoRestante: 10, status: "PENDENTE", dataVencimento: D("2026-12-20"), ...dados,
    } });
    await cp("d1", { descricao: "Ferramentas", parcelaNumero: 1, parcelaTotal: 2 });
    await cp("d1b", { descricao: "Ferramentas", parcelaNumero: 2, parcelaTotal: 2, lancamentoId: "d1" });
    await cp("alug1", { descricao: "Aluguel", recorrenciaId: "pr1", refAno: 2026, refMes: 11 });
    await cp("alug2", { descricao: "Aluguel", recorrenciaId: "pr1", refAno: 2026, refMes: 12 });
    await cp("solta", { descricao: "Tarifa" });

    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a lista de contas a receber na ordem da coluna: parcela, ocorrência e contrato pelo número; avulsa no fim", async () => {
    const { filtroListaReceber, consultaNaOrdemReceber } = await import("@/lib/financeiro/lista-receber-server");
    const ordem = async (dir: string) => {
      const f = await filtroListaReceber("e1", { periodo: "todos", ordem: "parcela", dir });
      return (await consultaNaOrdemReceber(f, { skip: 0, take: 50 })).ids;
    };
    expect(await ordem("asc")).toEqual(["p1", "p2", "r5", "k7", "avulsa"]);
    expect(await ordem("desc")).toEqual(["k7", "r5", "p2", "p1", "avulsa"]);
  });

  it("a lista de contas a pagar: parcela e ocorrência da repetição sem fim pelo número; a solta no fim", async () => {
    const { filtroListaPagar, consultaNaOrdemPagar } = await import("@/lib/financeiro/lista-pagar-server");
    const f = await filtroListaPagar("e1", { periodo: "todos", ordem: "parcela", dir: "desc" });
    expect((await consultaNaOrdemPagar(f, { skip: 0, take: 50 })).ids).toEqual(["alug2", "d1b", "alug1", "d1", "solta"]); // empate (2 e 2, 1 e 1): a mais nova primeiro, a ordem de chegada da lista
  });

  it("o histórico do cliente mostra o número na frente do pagamento (parcela 2/3; contrato sem fim, só 7)", async () => {
    const mod = await import("@/app/api/clientes/[id]/historico/route");
    const res = await mod.GET(new NextRequest("http://localhost/api/clientes/c1/historico"), { params: Promise.resolve({ id: "c1" }) });
    expect(res.status).toBe(200);
    const eventos = ((await res.json()).eventos as { id: string; detalhe?: string }[]).filter((e) => e.id.startsWith("receb-"));
    expect(eventos.map((e) => e.detalhe).sort()).toEqual(["2/3 - Venda 1201", "7 - Contrato de manutenção"]);
  });
});

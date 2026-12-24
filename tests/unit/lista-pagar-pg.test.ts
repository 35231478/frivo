/**
 * Contas a pagar, P6 (a lista no desenho da proposta, Parte 2), PostgreSQL real e a PÁGINA real:
 *  - Conta: o seletor do cadastro (`contas`), pela conta da despesa e, nas pagas, pela do pagamento; "(Em branco)" e
 *    "nenhuma"; só da empresa;
 *  - busca: o código de referência e o texto antigo do banco;
 *  - Mais filtros: origem (manual, repetição, NF, pedido, despesa de campo, veículo; "RECORRENTE" de antes), data do
 *    lançamento, previsão, pagamento, recorrência, boleto, forma e valor da parcela;
 *  - ordem: pelo banco (total, previsão) e pela regra (situação, a pagar, pagamento), com a página fatiada depois;
 *  - previsão no PUT: grava, não muda status nem vencimento; limpar volta a vazio; outra empresa = 404.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/lista-pagar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_lista_pagar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({}), usePathname: () => "/" }));

/** "Agora": 15/11/2026, meio-dia em Brasília */
const AGORA = new Date("2026-11-15T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Contas a pagar, a lista do P6 (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const conta = (numero: string, dados: Record<string, unknown> = {}) => {
    const valor = (dados.valorTotal as number | undefined) ?? 100;
    return prisma.contaPagar.create({ data: {
      id: numero, empresaId: "e1", numero, fornecedor: "Distribuidora Exemplo", descricao: `Despesa ${numero}`,
      valorTotal: valor, saldoRestante: valor, status: "PENDENTE", dataVencimento: d("2026-11-20"),
      criadoEm: new Date(Date.UTC(2026, 10, 1, 15, 0, ++seq)), ...dados,
    } });
  };

  async function tela(sp: Record<string, string> = {}) {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-pagar/page");
    const el: any = await Pagina({ searchParams: Promise.resolve({ periodo: "todos", ...sp }) });
    return el.props as {
      contas: { id: string; numero: string; previsaoPagamento: string | null; dataPagamento: string | null; contaBancariaNome: string | null }[];
      total: number; contasBancarias: { id: string; nome: string; ativo: boolean }[]; contasEscolhidas: string[] | null; filtros: Record<string, string>;
    };
  }
  const numeros = async (sp: Record<string, string> = {}) => (await tela(sp)).contas.map((c) => c.numero);
  const ordenados = async (sp: Record<string, string> = {}) => (await numeros(sp)).sort();

  async function put(id: string, corpo: unknown) {
    const mod = await import("@/app/api/contas-pagar/[id]/route");
    const req = new NextRequest(`http://localhost/api/contas-pagar/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const res = await mod.PUT(req, { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json() };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/(dashboard)/financeiro/contas-pagar/page");
    await import("@/app/api/contas-pagar/[id]/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbA", empresaId: "e1", nome: "Inter PJ" },
      { id: "cbB", empresaId: "e1", nome: "Caixa", ativo: false },
      { id: "cbX", empresaId: "e2", nome: "Da outra" },
    ] });
    await prisma.contaPagarRecorrencia.create({ data: {
      id: "rec1", empresaId: "e1", favorecidoNome: "Imobiliária Exemplo", descricao: "Aluguel", valor: 100, diaVencimento: 20,
      inicioAno: 2026, inicioMes: 11,
    } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino" } });

    // Manuais: com conta de pagamento, sem conta, só com o texto antigo do banco; a paga sai de outra conta
    await conta("M-A", { contaBancariaId: "cbA", valorTotal: 300, codigoReferencia: "NF-7781", dataCompetencia: d("2026-11-01"), formaPagamento: "PIX" });
    await conta("M-B", { contaBancariaId: "cbB", valorTotal: 200, saldoRestante: 0, valorPago: 200, status: "PAGO_TOTAL", dataPagamento: d("2026-11-10"), dataVencimento: d("2026-11-10") });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "M-B", valor: 200, dataPagamento: d("2026-11-10"), contaBancariaId: "cbA" } });
    await conta("M-BR", { banco: "Bradesco agência 1234", valorTotal: 50, dataVencimento: d("2026-11-01"), linhaDigitavel: "23793381286000000000000000000000000000000000000" });
    // Origens
    await conta("REP", { recorrenciaId: "rec1", recorrenciaNumero: 1, valorTotal: 150, dataVencimento: d("2026-11-15") });
    await conta("REE", { reembolsoTipo: "AGRUPADO", valorTotal: 80, dataVencimento: d("2026-10-01") });
    await conta("VEI", { valorTotal: 900, dataVencimento: d("2026-12-01") });
    await prisma.veiculoDocumento.create({ data: { veiculoId: "v1", nome: "IPVA", valor: 900, dataVencimento: d("2026-12-01"), contaPagarId: "VEI" } });
    await conta("CAN", { valorTotal: 70, status: "CANCELADO" });
    // Da outra empresa, com tudo que poderia casar
    await prisma.contaPagar.create({ data: { id: "X", empresaId: "e2", numero: "X", fornecedor: "Alheia", descricao: "Alheia NF-7781", valorTotal: 9999, saldoRestante: 9999, status: "PENDENTE", dataVencimento: d("2026-11-12"), contaBancariaId: "cbX", banco: "Bradesco" } });

    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("Conta: as do cadastro (ativas primeiro) só da empresa; pela conta da despesa e, na paga, pela do pagamento", async () => {
    const t = await tela();
    expect(t.contasBancarias.map((c) => [c.id, c.ativo])).toEqual([["cbA", true], ["cbB", false]]);
    expect(t.contasEscolhidas).toBeNull();
    // M-B é da conta Caixa, mas foi paga pela Inter: aparece nas duas
    expect(await ordenados({ contas: "cbA" })).toEqual(["M-A", "M-B"]);
    expect(await ordenados({ contas: "cbB" })).toEqual(["M-B"]);
    const sem = await ordenados({ contas: "branco" });
    expect(sem).toEqual(["M-BR", "REE", "REP", "VEI"]);
    expect(await ordenados({ contas: "cbA,branco" })).toEqual([...sem, "M-A", "M-B"].sort());
    expect(await numeros({ contas: "nenhuma" })).toEqual([]);
    expect(await numeros({ contas: "cbX" })).toEqual([]);
    expect((await tela({ fornecedor: "NF-7781" })).contas[0].contaBancariaNome).toBe("Inter PJ");
  });

  it("busca: o código de referência e o texto antigo do banco; nunca a conta da outra empresa", async () => {
    expect(await numeros({ fornecedor: "NF-7781" })).toEqual(["M-A"]);
    expect(await numeros({ fornecedor: "bradesco" })).toEqual(["M-BR"]);
  });

  it("origem: manual, repetição (e o 'RECORRENTE' de antes), despesa de campo e veículo", async () => {
    expect(await ordenados({ origem: "REPETICAO" })).toEqual(["REP"]);
    expect(await ordenados({ origem: "RECORRENTE" })).toEqual(["REP"]);
    expect((await tela({ origem: "RECORRENTE" })).filtros.origem).toBe("REPETICAO");
    expect(await ordenados({ origem: "DESPESA_CAMPO" })).toEqual(["REE"]);
    expect(await ordenados({ origem: "VEICULO" })).toEqual(["VEI"]);
    expect(await ordenados({ origem: "MANUAL" })).toEqual(["M-A", "M-B", "M-BR"]);
    expect(await ordenados({ origem: "NF" })).toEqual([]);
    expect(await ordenados({ origem: "COMISSAO" })).toEqual([]);
    expect((await tela({ origem: "XYZ" })).total).toBe((await tela()).total);
  });

  it("Mais filtros: lançamento (competência), cadastro (Brasília), previsão, pagamento, recorrência, boleto, forma e valor", async () => {
    // Data do lançamento, como no receber: a competência; sem ela, o vencimento (M-A tem competência 01/11)
    expect(await numeros({ lancDe: "2026-11-01", lancAte: "2026-11-01" })).toEqual(expect.arrayContaining(["M-A", "M-BR"]));
    expect(await numeros({ lancDe: "2026-11-15", lancAte: "2026-11-15" })).toEqual(["REP"]);
    // M-A vence em 20/11, mas a competência é 01/11: não entra pelo vencimento
    expect(await numeros({ lancDe: "2026-11-20", lancAte: "2026-11-20" })).not.toContain("M-A");
    // Data de cadastro: quando foi criada, no dia de Brasília
    await prisma.contaPagar.update({ where: { id: "VEI" }, data: { criadoEm: new Date("2026-11-08T02:30:00.000Z") } }); // 07/11, 23h30 em Brasília
    expect(await numeros({ cadDe: "2026-11-07", cadAte: "2026-11-07" })).toEqual(["VEI"]);
    expect(await numeros({ lancDe: "2026-11-07", lancAte: "2026-11-07" })).toEqual([]);
    await prisma.contaPagar.update({ where: { id: "M-A" }, data: { previsaoPagamento: d("2026-11-25") } });
    expect(await numeros({ prevDe: "2026-11-25", prevAte: "2026-11-25" })).toEqual(["M-A"]);
    expect((await tela({ fornecedor: "NF-7781" })).contas[0].previsaoPagamento).toMatch(/^2026-11-25/);
    await prisma.contaPagar.update({ where: { id: "M-A" }, data: { previsaoPagamento: null } });
    expect(await numeros({ pagDe: "2026-11-10", pagAte: "2026-11-10" })).toEqual(["M-B"]);
    expect(await numeros({ recorrencia: "SIM" })).toEqual(["REP"]);
    expect(await ordenados({ recorrencia: "NAO" })).not.toContain("REP");
    expect(await numeros({ boleto: "SIM" })).toEqual(["M-BR"]);
    expect(await numeros({ forma: "PIX" })).toEqual(["M-A"]);
    expect(await ordenados({ valorMin: "150", valorMax: "300" })).toEqual(["M-A", "M-B", "REP"]);
    // Cancelada fica fora; "Mostrar cancelados" traz
    expect(await numeros()).not.toContain("CAN");
    expect(await numeros({ cancelados: "1" })).toContain("CAN");
  });

  it("ordem pelo banco: total desc e previsão com as vazias no fim", async () => {
    expect((await numeros({ ordem: "total", dir: "desc" })).slice(0, 2)).toEqual(["VEI", "M-A"]);
    await prisma.contaPagar.update({ where: { id: "REP" }, data: { previsaoPagamento: d("2026-12-01") } });
    await prisma.contaPagar.update({ where: { id: "REE" }, data: { previsaoPagamento: d("2026-11-20") } });
    expect((await numeros({ ordem: "previsao" })).slice(0, 2)).toEqual(["REE", "REP"]);
    expect((await numeros({ ordem: "previsao", dir: "desc" })).slice(0, 2)).toEqual(["REP", "REE"]);
  });

  it("ordem pela regra: situação, a pagar e a coluna Pagamento (previsão, vencimento ou o dia do pagamento)", async () => {
    // Vencidas: REE (01/10) antes de M-BR (01/11); depois a que vence hoje (REP, 15/11); a paga no fim
    const porSituacao = await numeros({ ordem: "situacao" });
    expect(porSituacao.slice(0, 3)).toEqual(["REE", "M-BR", "REP"]);
    expect(porSituacao.at(-1)).toBe("M-B");
    expect((await numeros({ ordem: "aPagar", dir: "desc" }))[0]).toBe("VEI");
    expect((await numeros({ ordem: "aPagar" }))[0]).toBe("M-B"); // paga: 0
    // Pagamento: M-BR vence 01/11; M-B pago 10/11; REE previsto 20/11 e M-A vence 20/11 (empate: o vencimento de
    // REE, 01/10, vem antes); REP previsto 01/12; VEI vence 01/12, depois
    expect(await numeros({ ordem: "pagamento" })).toEqual(["M-BR", "M-B", "REE", "M-A", "REP", "VEI"]);
    await prisma.contaPagar.updateMany({ where: { id: { in: ["REP", "REE"] } }, data: { previsaoPagamento: null } });
  });

  it("a pagar por conta: só com Vencidos, Vencem hoje ou A vencer; o que falta, sem as pagas; a Conta escolhida não some com as outras", async () => {
    const porConta = async (sp: Record<string, string>) => ((await tela(sp)) as any).porConta;
    expect(await porConta({})).toEqual([]);
    expect(await porConta({ card: "PAGO" })).toEqual([]);
    expect(await porConta({ card: "VENCIDO" })).toEqual([{ id: null, nome: "Sem conta", quantidade: 2, aberto: 130 }]);
    const aVencer = [{ id: "cbA", nome: "Inter PJ", quantidade: 1, aberto: 300 }, { id: null, nome: "Sem conta", quantidade: 1, aberto: 900 }];
    expect(await porConta({ card: "A_VENCER" })).toEqual(aVencer);
    expect(await porConta({ card: "A_VENCER", contas: "cbA" })).toEqual(aVencer);
  });

  it("para copiar na lista: a linha digitável e o Pix da conta em aberto; quem não vê os dados de pagamento não recebe o Pix", async () => {
    const destino = { forma: "PIX", pix: { tipo: "EMAIL", chave: "ana@pix.exemplo" }, titular: { nome: "Ana", documento: null } };
    await prisma.contaPagar.updateMany({ where: { id: { in: ["REE", "M-B"] } }, data: { pagamentoDestino: destino } });
    const linha = async (id: string) => (await tela()).contas.find((c) => c.id === id) as any;
    expect((await linha("M-BR")).linhaDigitavel).toBe("23793381286000000000000000000000000000000000000");
    expect((await linha("REE")).pix).toBe("ana@pix.exemplo");
    expect((await linha("M-B")).pix).toBeUndefined();
    const u = sessao.atual.user;
    sessao.atual = { user: { ...u, permissoes: montarPermissoes({ financeiro: ["visualizar"] }) } };
    expect((await linha("REE")).pix).toBeNull();
    sessao.atual = { user: u };
    await prisma.contaPagar.updateMany({ where: { id: { in: ["REE", "M-B"] } }, data: { pagamentoDestino: Prisma.DbNull } });
  });

  it("a página vem depois de ordenar, nos dois caminhos (banco e regra)", async () => {
    for (let i = 1; i <= 24; i++) await conta(`F-${String(i).padStart(2, "0")}`, { valorTotal: i * 10, dataVencimento: d("2026-12-25") });
    for (const sp of [{ ordem: "aPagar", dir: "desc" }, { ordem: "situacao" }, { ordem: "total", dir: "desc" }, { ordem: "pagamento" }] as Record<string, string>[]) {
      const tudo = (await tela({ ...sp, por: "100" })).contas.map((c) => c.numero);
      expect(tudo).toHaveLength(30);
      expect(await numeros({ ...sp, por: "25", pagina: "1" })).toEqual(tudo.slice(0, 25));
      expect(await numeros({ ...sp, por: "25", pagina: "2" })).toEqual(tudo.slice(25));
    }
  });

  it("previsão no PUT: grava, não muda status nem vencimento; limpar volta a vazio; data torta = 400; outra empresa = 404", async () => {
    const antes = await prisma.contaPagar.findUnique({ where: { id: "M-BR" } });
    const r = await put("M-BR", { previsaoPagamento: "2026-11-30" });
    expect(r.status).toBe(200);
    const depois = await prisma.contaPagar.findUnique({ where: { id: "M-BR" } });
    expect(depois.previsaoPagamento.toISOString().slice(0, 10)).toBe("2026-11-30");
    expect(depois.status).toBe(antes.status);
    expect(depois.dataVencimento.toISOString()).toBe(antes.dataVencimento.toISOString());
    expect(Number(depois.valorTotal)).toBe(Number(antes.valorTotal));

    expect((await put("M-BR", { previsaoPagamento: null })).status).toBe(200);
    expect((await prisma.contaPagar.findUnique({ where: { id: "M-BR" } })).previsaoPagamento).toBeNull();
    expect((await put("M-BR", { previsaoPagamento: "30/11/2026" })).status).toBe(400);

    expect((await put("X", { previsaoPagamento: "2026-11-30" })).status).toBe(404);
    expect((await prisma.contaPagar.findUnique({ where: { id: "X" } })).previsaoPagamento).toBeNull();
  });
});

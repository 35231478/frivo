/**
 * Conferência dos números (docs/financeiro/conferencia-numeros.md): ESTOQUE (custo médio, nota de compra, contagem,
 * devolução) e FROTA (revisão, vencimentos, conta do documento). O número esperado é o da conta à mão no comentário.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/conferencia-estoque-frota-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import type { Movimentar } from "@/lib/estoque/servidor";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conf_estoque_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-22T15:00:00Z"); // 22/12/2026, 12h em Brasília
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const pausa = () => new Promise((r) => setTimeout(r, 25));

describe.skipIf(!URL_PG)("conferência do estoque e da frota (PostgreSQL real)", () => {
  let prisma: any;
  let est: typeof import("@/lib/estoque/servidor");
  let custo: typeof import("@/lib/estoque/custo");
  let cont: typeof import("@/lib/estoque/contagem-server");
  const ator = { empresaId: "e1", usuarioId: "u-e1", role: "ADMIN", permissoes: permissoesTotais() };
  const logar = (empresaId = "e1") => { sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: "a@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };

  const produto = (id: string, extra: Record<string, unknown> = {}, empresaId = "e1") => prisma.produto.create({ data: { id, empresaId, nome: `Produto ${id}`, unidade: "un", ...extra } });
  /** A função que toda tela usa; `quando` = a data do movimento */
  const mover = async (produtoId: string, operacao: Movimentar["operacao"], valor: number, extra: Partial<Movimentar> = {}, quando?: string) => {
    const r = await est.movimentar({ empresaId: "e1", usuarioId: "u-e1", produtoId, operacao, valor, ...extra });
    if (quando) await prisma.movimentacaoEstoque.update({ where: { id: r.movimentacao!.id }, data: { data: new Date(quando), criadoEm: new Date(quando) } });
    return r;
  };
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  const razao = async (id: string) => Number((await prisma.movimentacaoEstoque.aggregate({ where: { produtoId: id }, _sum: { quantidade: true } }))._sum.quantidade ?? 0);
  const medio = async (id: string, empresaId = "e1") => (await custo.custosMedios(empresaId, [id])).get(id) ?? null;
  /** O custo médio e o saldo do produto em cada lugar em que aparecem */
  const emTodoLugar = async (id: string) => {
    const [linha] = (await est.listarEstoque("e1", { busca: `Produto ${id}` } as any, { comCusto: true })).itens.filter((i) => i.id === id);
    const extrato = (await est.extratoProduto("e1", id, {} as any))!;
    const { custosParaTela } = await import("@/lib/estoque/composicao-server");
    const { custoDoKit } = await import("@/lib/estoque/composicao");
    const { GET } = await import("@/app/api/compras/produtos/route");
    logar();
    const busca = await (await GET(new NextRequest(`http://localhost/api/compras/produtos?q=${encodeURIComponent(`Produto ${id}`)}`))).json();
    return {
      lista: [linha.saldo, linha.custoMedio], extrato: [extrato.produto.saldo, extrato.somaRazao],
      orcamento: ((await custosParaTela("e1", [id])) as any)[id],
      kit: custoDoKit({ itens: [{ produtoId: id, quantidade: 1 }] } as any, await custo.custosMedios("e1", [id])).total,
      notaDeCompra: busca.produtos.find((p: any) => p.id === id)?.custo,
    };
  };

  let seq = 0;
  const novaOs = async (empresaId = "e1") => prisma.ordemServico.create({ data: { empresaId, numero: `OSX-${++seq}`, clienteId: `c-${empresaId}`, criadoPorId: `u-${empresaId}`, status: "EM_ANDAMENTO", statusManual: true, origem: "MANUAL", descricao: "Instalação" } });
  const materialDaOs = async (osId: string, produtoId: string, quantidade: number) => {
    const item = await prisma.osItemOrcamento.create({ data: { ordemServicoId: osId, tipo: "SERVICO", descricao: "Instalação", quantidade: 1, valorUnitario: 800, valorTotal: 800, valorBase: 800 } });
    return (await prisma.osMaterial.create({ data: { ordemServicoId: osId, osItemId: item.id, produtoId, descricao: produtoId, unidade: "un", comportamento: "INCLUSO_NO_SERVICO", quantidade, quantidadePadrao: quantidade, valorVendaUnit: 10, origem: "SOLTO", ordem: 0 } })).id as string;
  };
  const certos = (rs: PromiseSettledResult<unknown>[]) => rs.filter((r) => r.status === "fulfilled").length;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    est = await import("@/lib/estoque/servidor");
    custo = await import("@/lib/estoque/custo");
    cont = await import("@/lib/estoque/contagem-server");
    for (const [i, e] of ["e1", "e2"].entries()) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima Fictícia ${e}`, cnpj: i ? "98765432000110" : "12345678000190", email: `${e}@ficticio.test` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u@${e}.test`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente fictício", cpfCnpj: String(i + 1) } });
      await prisma.configuracao.create({ data: { empresaId: e, aprovarInventario: true } });
    }
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /* ───────── custo médio ───────── */

  it("custo médio com centavos, saída, estorno, devolução e entrada sem custo: o mesmo na lista, no extrato, no orçamento, no kit e na nota", async () => {
    await produto("gas");
    await mover("gas", "ENTRADA", 10, { custoUnitario: 50 }, "2026-10-05T12:00:00Z");      // 10 a 50,00
    await mover("gas", "SAIDA", 4, {}, "2026-10-10T12:00:00Z");                             // 6 a 50,00
    await mover("gas", "ENTRADA", 5, { custoUnitario: 60 }, "2026-10-20T12:00:00Z");       // (6×50 + 5×60) ÷ 11 = 54,5455
    expect(await medio("gas")).toBe(54.5455);
    await mover("gas", "RESERVA", 3, {}, "2026-11-02T12:00:00Z");                           // 8
    await mover("gas", "ESTORNO_RESERVA", 3, {}, "2026-11-03T12:00:00Z");                   // 11
    await mover("gas", "SAIDA", 3, {}, "2026-11-04T12:00:00Z");                             // 8
    await mover("gas", "ESTORNO_SAIDA", 3, {}, "2026-11-05T12:00:00Z");                     // 11
    await mover("gas", "ENTRADA", 2, {}, "2026-11-06T12:00:00Z");                           // 13, sem custo: o médio fica
    await mover("gas", "INVENTARIO", 12, {}, "2026-11-07T12:00:00Z");                       // 12
    expect(await medio("gas")).toBe(54.5455);
    // 3 a 33,33: (12 × 54,545454… + 3 × 33,33) ÷ 15 = (654,5454… + 99,99) ÷ 15 = 50,3024 (4 casas)
    await mover("gas", "ENTRADA", 3, { custoUnitario: 33.33 }, "2026-12-01T12:00:00Z");
    expect(await emTodoLugar("gas")).toEqual({ lista: [15, 50.3024], extrato: [15, 15], orcamento: 50.3024, kit: 50.3, notaDeCompra: 50.3024 });
  });

  it("saldo zerado ou negativo: o médio recomeça no custo da entrada; sem entrada com custo, nenhum custo", async () => {
    await produto("neg");
    await mover("neg", "ENTRADA", 2, { custoUnitario: 10 }, "2026-10-01T12:00:00Z");
    expect((await mover("neg", "SAIDA", 5, {}, "2026-10-02T12:00:00Z")).aviso).toContain("negativo"); // −3
    await mover("neg", "ENTRADA", 10, { custoUnitario: 20 }, "2026-10-03T12:00:00Z");                // 7 a 20,00
    expect(await emTodoLugar("neg")).toMatchObject({ lista: [7, 20], extrato: [7, 7] });
    await produto("semcusto");
    await mover("semcusto", "ENTRADA", 5);
    expect(await medio("semcusto")).toBeNull();
    // Custo zero (bonificação) pesa na média: (7×20 + 7×0) ÷ 14 = 10,00
    await mover("neg", "ENTRADA", 7, { custoUnitario: 0 }, "2026-10-04T12:00:00Z");
    expect(await medio("neg")).toBe(10);
  });

  it("outra empresa não vê nem lança: custo, extrato e movimento", async () => {
    expect(await medio("gas", "e2")).toBeNull();
    expect(await est.extratoProduto("e2", "gas", {} as any)).toBeNull();
    expect((await est.listarEstoque("e2", {} as any, { comCusto: true })).total).toBe(0);
    await expect(est.movimentar({ empresaId: "e2", produtoId: "gas", operacao: "ENTRADA", valor: 1 })).rejects.toThrow();
    expect(await saldo("gas")).toBe(15);
  });

  it("extrato por período: 23h30 de Brasília do último dia fica no mês, na virada do mês e do ano", async () => {
    await produto("per");
    await mover("per", "ENTRADA", 10, { custoUnitario: 1 }, "2026-12-01T02:30:00Z"); // 30/11 23h30
    await mover("per", "SAIDA", 1, {}, "2026-12-01T03:00:00Z");                       // 01/12 00h00
    await mover("per", "SAIDA", 2, {}, "2027-01-01T02:30:00Z");                       // 31/12 23h30
    await mover("per", "SAIDA", 3, {}, "2027-01-01T03:00:00Z");                       // 01/01 00h00
    const doMes = async (mes: string) => (await est.extratoProduto("e1", "per", { mes } as any, AGORA))!.movimentacoes.map((m) => m.quantidade);
    expect(await doMes("2026-11")).toEqual([10]);
    expect(await doMes("2026-12")).toEqual([-2, -1]);
    expect(await doMes("2027-01")).toEqual([-3]);
  });

  it("contadores da lista: sem estoque, abaixo do mínimo e negativo batem com o filtro de cada um", async () => {
    await produto("abx", { estoqueMinimo: 5 }); await mover("abx", "ENTRADA", 5);  // igual ao mínimo
    await produto("zer", { estoqueMinimo: 5 });
    await produto("nvo"); await mover("nvo", "SAIDA", 1);
    await produto("inat", { ativo: false }); await produto("fora", { controlaEstoque: false });
    const n = (await est.listarEstoque("e1", {} as any)).contagemSituacao;
    for (const [s, v] of [["zerado", n.semEstoque], ["abaixo", n.abaixo], ["negativo", n.negativo]] as const)
      expect((await est.listarEstoque("e1", { situacao: s } as any)).total, s).toBe(v);
    expect(n).toEqual({ semEstoque: 1, abaixo: 1, negativo: 1 });
  });

  it("exportar o estoque: o saldo é o da lista e o custo é o ÚLTIMO de compra (33,33), não o médio", async () => {
    const { carregarExportacao } = await import("@/lib/importacao/servidor");
    const l: any = (await carregarExportacao("estoque", "e1", { verCusto: true })).find((p: any) => p.id === "gas");
    expect([l.saldo, l.ultimoCusto]).toEqual([15, 33.33]);
  });

  it("unidade de uso: 1 m = 0,123 kg; 5 m são 0,615 kg e voltam a 5 m", async () => {
    const { paraEstoque, paraUso } = await import("@/lib/estoque/unidade-uso");
    expect([paraEstoque(5, 0.123), paraUso(0.615, 0.123)]).toEqual([0.615, 5]);
  });

  /* ───────── nota de compra ───────── */

  it("nota com fator, frete, desconto e IPI: o estoque entra pelo custo com frete, IPI e desconto ÷ fator; a conta a pagar, pelo total da nota", async () => {
    // Item 1: 1 cilindro de 1.360,00 = 13,6 kg a 100,00. Item 2: 6 válvulas a 15,50 = 93,00.
    // Nota: 1.453,00 + frete 40,00 + IPI 25,30 − desconto 18,30 = 1.500,00. Os 47,00 a mais vão pelo valor de cada item:
    // 43,99 no gás (1.403,99 ÷ 13,6 = 103,2346 o kg) e 3,01 nas válvulas (96,01 ÷ 6 = 16,0017 cada), como no Conta Azul
    const xml = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4800-refrigas.xml"), "utf8")
      .replace("<vFrete>0.00</vFrete><vDesc>0.00</vDesc>", "<vFrete>40.00</vFrete><vDesc>18.30</vDesc><vIPI>25.30</vIPI>")
      .replace("<vNF>1453.00</vNF>", "<vNF>1500.00</vNF>").replace("<vLiq>1453.00</vLiq>", "<vLiq>1500.00</vLiq>").replace("<vDup>1453.00</vDup>", "<vDup>1500.00</vDup>");
    const notas = await import("@/lib/compras/notas");
    await produto("r404", { unidade: "kg" }); await produto("valv");
    // Já havia 6,4 kg a 90,00: (576,00 + 13,6 × 103,2346) ÷ 20 = 1.979,99 ÷ 20 = 98,9995
    await mover("r404", "ENTRADA", 6.4, { custoUnitario: 90 }, "2026-10-01T12:00:00Z");
    const { nota } = await notas.importarNota({ empresaId: "e1", usuarioId: "u-e1", xml });
    const itens = await prisma.notaCompraItem.findMany({ where: { notaId: nota.id }, orderBy: { numeroItem: "asc" } });
    const escolhas = [{ itemId: itens[0].id, produtoId: "r404", fator: 13.6 }, { itemId: itens[1].id, produtoId: "valv" }];
    const r = await notas.lancarNota({ empresaId: "e1", usuarioId: "u-e1", notaId: nota.id, escolhas });
    expect(r.entradas.map((e) => [e.quantidade, e.custoUnitario])).toEqual([[13.6, 103.2346], [6, 16.0017]]);
    expect(await emTodoLugar("r404")).toMatchObject({ lista: [20, 98.9995], extrato: [20, 20], orcamento: 98.9995, notaDeCompra: 98.9995 });
    expect((await prisma.contaPagar.findMany({ where: { notaCompraId: nota.id } })).map((c: any) => Number(c.valorTotal))).toEqual([1500]);
  });

  it("salvar o rascunho enquanto a nota é lançada: a nota continua lançada e não lança de novo", async () => {
    const notas = await import("@/lib/compras/notas");
    const xml = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4855-refrigas.xml"), "utf8");
    const { nota } = await notas.importarNota({ empresaId: "e1", usuarioId: "u-e1", xml });
    const itens = await prisma.notaCompraItem.findMany({ where: { notaId: nota.id } });
    const escolhas = itens.map((i: any) => ({ itemId: i.id, produtoId: "r404", fator: 13.6 }));
    // O lançamento está no meio (a nota já é LANCADA, sem confirmar) quando o rascunho é salvo
    let rascunho!: Promise<PromiseSettledResult<unknown>[]>;
    await prisma.$transaction(async (tx: any) => {
      await tx.notaCompra.update({ where: { id: nota.id }, data: { status: "LANCADA" } });
      rascunho = Promise.allSettled([notas.conciliar({ empresaId: "e1", notaId: nota.id, escolhas })]);
      await new Promise((r) => setTimeout(r, 500));
    });
    expect((await rascunho)[0].status).toBe("rejected");
    expect((await prisma.notaCompra.findUnique({ where: { id: nota.id } })).status).toBe("LANCADA");
  });

  /* ───────── material da OS: dois cliques ao mesmo tempo ───────── */

  it("separar, consumir, devolver e desfazer, cada um com três cliques simultâneos: uma vez só no estoque", async () => {
    const { separarMateriais } = await import("@/lib/estoque/separacao-server");
    const { consumirMateriais, desfazerConsumo } = await import("@/lib/estoque/consumo-server");
    const { devolverMateriais, desfazerDevolucao } = await import("@/lib/estoque/devolucao-server");
    await produto("tubo"); await mover("tubo", "ENTRADA", 100, { custoUnitario: 12 });
    const os = await novaOs();
    const m = await materialDaOs(os.id, "tubo", 10);
    const tres = (f: () => Promise<unknown>) => Promise.allSettled([f(), f(), f()]);
    await tres(() => separarMateriais("e1", os.id, "u-e1", [{ id: m, quantidade: 10 }]));
    expect(await saldo("tubo")).toBe(90);                                             // 100 − 10
    expect(certos(await tres(() => consumirMateriais("e1", os.id, "u-e1", [{ id: m, quantidade: 6 }])))).toBe(1);
    expect(await saldo("tubo")).toBe(90);                                             // 6 saíram, 4 reservados
    expect(certos(await tres(() => devolverMateriais("e1", os.id, "u-e1", [m])))).toBe(1);
    expect(await saldo("tubo")).toBe(94);                                             // 100 − 6
    expect(certos(await tres(() => desfazerDevolucao("e1", os.id, "u-e1", m)))).toBe(1);
    expect(await saldo("tubo")).toBe(90);
    expect(certos(await tres(() => desfazerConsumo("e1", os.id, "u-e1", m)))).toBe(1);
    expect([await saldo("tubo"), await razao("tubo")]).toEqual([90, 90]);
  });

  it("material usado em campo: estornar com três cliques devolve uma vez só", async () => {
    const campo = await import("@/lib/execucao/materiais-campo");
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: true } });
    await produto("fita"); await mover("fita", "ENTRADA", 20, { custoUnitario: 3 });
    const os = await novaOs();
    const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Execução" } });
    await mover("fita", "SAIDA", 5, { refId: os.id });                                 // 15
    const l = await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: os.id, atividadeId: at.id, produtoId: "fita", descricao: "Fita", quantidade: 5, baixado: 5, clientId: "cli-1" } });
    // Corrigir de 5 para 3, três vezes: volta 2 uma vez = 17
    const corrige = () => campo.corrigirMaterialEscritorio("e1", os.id, l.id, "u-e1", 3);
    await Promise.all([corrige(), corrige(), corrige()]);
    expect(await saldo("fita")).toBe(17);
    const estorna = () => campo.estornarMaterialEscritorio("e1", os.id, l.id, "u-e1");
    expect((await Promise.all([estorna(), estorna(), estorna()])).every((r) => r.ok)).toBe(true);
    expect([await saldo("fita"), await razao("fita")]).toEqual([20, 20]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: false } });
  });

  /* ───────── contagem ───────── */

  let numero = 100;
  const contagem = async (produtoId: string, quantidade: number, extra: Record<string, unknown> = {}) => {
    const c = await prisma.contagemEstoque.create({ data: { empresaId: "e1", numero: ++numero, localTipo: "ALMOXARIFADO", responsavelId: "u-e1", ...extra } });
    await prisma.contagemEstoqueItem.create({ data: { empresaId: "e1", contagemId: c.id, produtoId } });
    await pausa();
    await cont.registrarContagem(ator, c.id, [{ produtoId, quantidade }]);
    await cont.concluirContagem(ator, c.id);
    await pausa();
    return c.id as string;
  };
  const diferencas = async (id: string) => (await cont.conferenciaDaContagem(ator, id)).diferencas.map((d) => [d.saldoSistema, d.quantidade, d.diferenca, d.valor]);

  it("contagem com entrada e saída no meio e aprovada três vezes: só a diferença, uma vez", async () => {
    await produto("cap"); await mover("cap", "ENTRADA", 10, { custoUnitario: 4.44 });
    const id = await contagem("cap", 7.5);                                             // 7,5 − 10 = −2,5 (−11,10)
    await mover("cap", "ENTRADA", 5, { custoUnitario: 4.44 }); await mover("cap", "SAIDA", 1); // 14
    expect(await diferencas(id)).toEqual([[10, 7.5, -2.5, -11.1]]);
    const aprova = () => cont.decidirContagem(ator, id, { aprovar: "todos" });
    expect(certos(await Promise.allSettled([aprova(), aprova(), aprova()]))).toBe(1);
    expect([await saldo("cap"), await razao("cap")]).toEqual([11.5, 11.5]);            // 14 − 2,5
    expect(await medio("cap")).toBe(4.44);
  });

  it("o mesmo produto em duas contagens abertas: a falta entra uma vez só, na tela e no estoque", async () => {
    await produto("luva"); await mover("luva", "ENTRADA", 10, { custoUnitario: 5 });
    const a = await contagem("luva", 8), b = await contagem("luva", 8);                // as duas viram 10 no sistema
    expect(await diferencas(b)).toEqual([[10, 8, -2, -10]]);
    await cont.decidirContagem(ator, a, { aprovar: "todos" });                         // 8
    expect(await diferencas(b)).toEqual([]);                                           // o sistema já é 8
    await cont.decidirContagem(ator, b, { aprovar: "todos" });
    expect([await saldo("luva"), await razao("luva")]).toEqual([8, 8]);
    expect((await prisma.contagemEstoque.findUnique({ where: { id: b } })).situacao).toBe("APROVADA");
    expect(await diferencas(b)).toEqual([]);
    // Duas aprovadas no mesmo instante, com uma saída no meio: 8, contam 7 e 7, sai 1 → 8 − 1 − 1 = 6
    const c = await contagem("luva", 7), d = await contagem("luva", 7);
    await mover("luva", "SAIDA", 1);
    await Promise.allSettled([c, d].map((id) => cont.decidirContagem(ator, id, { aprovar: "todos" })));
    expect([await saldo("luva"), await razao("luva")]).toEqual([6, 6]);
  });

  it("veículo contado duas vezes: a segunda compara com a base que a primeira gravou", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: true } });
    await prisma.veiculo.create({ data: { id: "furgao", empresaId: "e1", placa: "FRG1A11", modelo: "Furgão" } });
    await produto("vac"); await mover("vac", "ENTRADA", 50, { custoUnitario: 2 });
    const doVeiculo = { localTipo: "VEICULO", veiculoId: "furgao" };
    await cont.decidirContagem(ator, await contagem("vac", 5, doVeiculo), { aprovar: "todos" }); // a base: 5, sem diferença
    expect(await saldo("vac")).toBe(50);
    const a = await contagem("vac", 4, doVeiculo), b = await contagem("vac", 4, doVeiculo);
    await cont.decidirContagem(ator, a, { aprovar: "todos" });                         // 5 → 4: falta 1
    await cont.decidirContagem(ator, b, { aprovar: "todos" });                         // já é 4
    const { saldosDoVeiculo } = await import("@/lib/estoque/veiculo");
    expect([await saldo("vac"), (await saldosDoVeiculo("e1", "furgao", ["vac"])).get("vac")]).toEqual([49, 4]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: false } });
  });

  it("primeira contagem do veículo: o registrado que não foi achado é falta; o que já havia nele não é sobra", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: true } });
    await prisma.veiculo.create({ data: { id: "kombi", empresaId: "e1", placa: "KMB1A11", modelo: "Kombi" } });
    const { registrarCarregado } = await import("@/lib/estoque/veiculo"), { saldosPorLocal } = await import("@/lib/estoque/locais-server");
    const doVeiculo = { localTipo: "VEICULO", veiculoId: "kombi" };
    const onde = async (p: string) => { const l = (await saldosPorLocal("e1", [p])).get(p)!; return [l[0].quantidade, l.find((x) => x.localId === "kombi")!.quantidade]; };
    // 15 na empresa, 3 no veículo, contados 2: falta 1. Antes, a peça que faltou voltava sozinha para o almoxarifado (13)
    await produto("kcap"); await mover("kcap", "ENTRADA", 15, { custoUnitario: 10 });
    await registrarCarregado("e1", "u-e1", { veiculoId: "kombi", produtoId: "kcap", quantidade: 3 });
    await pausa();
    const id = await contagem("kcap", 2, doVeiculo);
    expect(await diferencas(id)).toEqual([[3, 2, -1, -10]]);
    await cont.decidirContagem(ator, id, { aprovar: "todos" });
    expect([await saldo("kcap"), await razao("kcap"), ...(await onde("kcap"))]).toEqual([14, 14, 12, 2]);
    // Contado a mais do que o registrado: já estava no veículo; vira a base, sem diferença e sem mexer na empresa
    await produto("kfit"); await mover("kfit", "ENTRADA", 20, { custoUnitario: 1 });
    await registrarCarregado("e1", "u-e1", { veiculoId: "kombi", produtoId: "kfit", quantidade: 3 });
    await pausa();
    const b = await contagem("kfit", 5, doVeiculo);
    expect(await diferencas(b)).toEqual([]);
    await cont.decidirContagem(ator, b, { aprovar: "todos" });
    expect([await saldo("kfit"), ...(await onde("kfit"))]).toEqual([20, 15, 5]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: false } });
  });

  /**
   * Decisão de 22/12: o esperado no almoxarifado é o saldo da empresa menos o que está nos veículos. Conta à mão (12,50 o kg):
   *   entrada 100; VAN1 contada com 6, carrega 4,5 e usa 2,25 → empresa 97,75, VAN1 8,25
   *   VAN2 nunca contada: carrega 3 e usa 1 → empresa 96,75, VAN2 2 (só o que se sabe)
   *   VAN3 carrega 1 e usa 5 → empresa 91,75, VAN3 0 (nunca menos que zero)
   *   10 separados para a OS e carregados na VAN1 → empresa 81,75; a separação já tirou: não desconta de novo
   *   almoxarifado = 81,75 − 8,25 − 2 = 71,5; contados 70 → falta 1,5 (18,75)
   */
  describe("almoxarifado com o estoque do veículo ligado", () => {
    const ligar = (v: boolean) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: v } });
    const carregar = (veiculoId: string, produtoId: string, quantidade: number, ordemServicoId?: string) =>
      import("@/lib/estoque/veiculo").then((m) => m.registrarCarregado("e1", "u-e1", { veiculoId, produtoId, quantidade, ordemServicoId }));
    let osUso: { id: string }, atividade: { id: string }, n = 0;
    /** O que o app grava ao lançar o material: a linha com o veículo e a saída do estoque da empresa */
    const usar = async (veiculoId: string, produtoId: string, quantidade: number) => {
      await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: osUso.id, atividadeId: atividade.id, produtoId, descricao: produtoId, unidade: "kg", quantidade, clientId: `uso-${++n}`, veiculoId, criadoPorId: "u-e1" } });
      await mover(produtoId, "SAIDA", quantidade);
    };
    const contas = async (id: string) => (await cont.conferenciaDaContagem(ator, id)).diferencas.map((d) => [d.conta?.empresa, d.conta?.veiculos, d.saldoSistema, d.quantidade, d.diferenca, d.valor]);

    beforeAll(async () => {
      await ligar(true);
      for (const v of ["VAN1", "VAN2", "VAN3"]) await prisma.veiculo.create({ data: { id: v, empresaId: "e1", placa: `${v}A11`, modelo: "Van" } });
      osUso = await novaOs();
      atividade = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osUso.id, titulo: "Uso" } });
    });
    afterAll(() => ligar(false));

    it("a conta inteira: veículo contado, nunca contado, usado a mais e o separado da OS", async () => {
      await produto("r410", { unidade: "kg" }); await mover("r410", "ENTRADA", 100, { custoUnitario: 12.5 });
      await cont.decidirContagem(ator, await contagem("r410", 6, { localTipo: "VEICULO", veiculoId: "VAN1" }), { aprovar: "todos" });
      await carregar("VAN1", "r410", 4.5); await usar("VAN1", "r410", 2.25);
      await carregar("VAN2", "r410", 3); await usar("VAN2", "r410", 1);
      await carregar("VAN3", "r410", 1); await usar("VAN3", "r410", 5);
      const os = await novaOs(), material = await materialDaOs(os.id, "r410", 10);
      const { separarMateriais } = await import("@/lib/estoque/separacao-server");
      await separarMateriais("e1", os.id, "u-e1", [{ id: material, quantidade: 10 }]);
      await carregar("VAN1", "r410", 10, os.id);
      expect(await saldo("r410")).toBe(81.75);

      const id = await contagem("r410", 70);
      expect(await contas(id)).toEqual([[81.75, 10.25, 71.5, 70, -1.5, -18.75]]);
      const c = await cont.conferenciaDaContagem(ator, id);
      expect(c.diferencas[0].conta!.porVeiculo).toEqual([{ placa: "VAN1A11", quantidade: 8.25 }, { placa: "VAN2A11", quantidade: 2 }]);
      expect([c.descontaVeiculos, c.veiculosSemContagem]).toEqual([true, ["VAN2A11"]]);
      // O que acontece depois da contagem não muda a conta dela
      await carregar("VAN2", "r410", 7); await usar("VAN1", "r410", 1);
      expect(await contas(id)).toEqual([[81.75, 10.25, 71.5, 70, -1.5, -18.75]]);
      await cont.decidirContagem(ator, id, { aprovar: "todos" });
      expect([await saldo("r410"), await razao("r410")]).toEqual([79.25, 79.25]);        // 81,75 − 1 − 1,5
      expect(await contas(id)).toEqual([[81.75, 10.25, 71.5, 70, -1.5, -18.75]]);      // aprovada: a mesma conta
    });

    it("tudo no lugar: nenhuma diferença, onde antes o material do veículo virava falta", async () => {
      await produto("eletroduto"); await mover("eletroduto", "ENTRADA", 50, { custoUnitario: 3 });
      await cont.decidirContagem(ator, await contagem("eletroduto", 20, { localTipo: "VEICULO", veiculoId: "VAN1" }), { aprovar: "todos" });
      const id = await contagem("eletroduto", 30);
      expect(await contas(id)).toEqual([]);
      await cont.decidirContagem(ator, id, { aprovar: "todos" });
      expect(await saldo("eletroduto")).toBe(50);
    });

    it("almoxarifado contado antes do veículo: a primeira contagem do veículo, aprovada depois, entra na conta", async () => {
      await produto("cano"); await mover("cano", "ENTRADA", 40, { custoUnitario: 3 });
      const id = await contagem("cano", 28);
      expect(await contas(id)).toEqual([[40, 0, 40, 28, -12, -36]]);
      await carregar("VAN1", "cano", 2);                                               // depois: 12 no veículo na hora da contagem
      await cont.decidirContagem(ator, await contagem("cano", 14, { localTipo: "VEICULO", veiculoId: "VAN1" }), { aprovar: "todos" });
      expect(await contas(id)).toEqual([]);                                            // 40 − (14 − 2) = 28
    });

    /**
     * Empresa que começa: o almoxarifado é contado primeiro, sem nada registrado no veículo. O saldo da empresa fica só com
     * o que estava no almoxarifado, e o que se acha depois no veículo tem de entrar nela, senão o almoxarifado fica devendo.
     */
    it("almoxarifado aprovado antes da primeira contagem do veículo: o que está no veículo entra na empresa", async () => {
      const { saldosPorLocal } = await import("@/lib/estoque/locais-server");
      const onde = async (p: string, v = "VAN1") => { const l = (await saldosPorLocal("e1", [p])).get(p)!; return [l[0].quantidade, l.find((x) => x.localId === v)?.quantidade ?? 0]; };
      const van = (p: string, q: number, v = "VAN1") => contagem(p, q, { localTipo: "VEICULO", veiculoId: v });
      await produto("gasb", { unidade: "kg" });
      await cont.decidirContagem(ator, await contagem("gasb", 10.5), { aprovar: "todos" });
      const id = await van("gasb", 2.75);
      expect(await diferencas(id)).toEqual([[0, 2.75, 2.75, null]]);
      await cont.decidirContagem(ator, id, { aprovar: "todos" });
      expect([await saldo("gasb"), await razao("gasb"), ...(await onde("gasb"))]).toEqual([13.25, 13.25, 10.5, 2.75]);
      // A segunda contagem do veículo compara com o saldo dele; contar o almoxarifado de novo não acha diferença
      expect(await diferencas(await van("gasb", 2.75))).toEqual([]);
      expect(await contas(await contagem("gasb", 10.5))).toEqual([]);

      // Carregado e usado entre as duas contagens: 10 no almoxarifado, 3 vão para o carro, 1 é usado; achados 6 (4 já estavam)
      await produto("luvab");
      await cont.decidirContagem(ator, await contagem("luvab", 10), { aprovar: "todos" });
      await carregar("VAN1", "luvab", 3); await usar("VAN1", "luvab", 1);
      await pausa();
      const b = await van("luvab", 6);
      expect(await diferencas(b)).toEqual([[2, 6, 4, null]]);
      await cont.decidirContagem(ator, b, { aprovar: "todos" });
      expect([await saldo("luvab"), ...(await onde("luvab"))]).toEqual([13, 7, 6]);

      // Carregado antes da contagem do almoxarifado: ela já descontou os 3 registrados; achados 2, falta 1
      await produto("buchab"); await mover("buchab", "ENTRADA", 20, { custoUnitario: 1 });
      await carregar("VAN1", "buchab", 3); await pausa();
      await cont.decidirContagem(ator, await contagem("buchab", 17), { aprovar: "todos" });
      const f = await van("buchab", 2);
      expect(await diferencas(f)).toEqual([[3, 2, -1, -1]]);
      await cont.decidirContagem(ator, f, { aprovar: "todos" });
      expect([await saldo("buchab"), ...(await onde("buchab"))]).toEqual([19, 17, 2]);
    });

    it("primeira contagem do veículo: a ordem de aprovar não muda o resultado, com um ou dois veículos", async () => {
      const { saldosPorLocal } = await import("@/lib/estoque/locais-server");
      for (const [n, ordem] of [[0, 1, 2], [2, 0, 1], [1, 2, 0], [2, 1, 0]].entries()) {
        const p = `porca${n}`;
        await produto(p);
        const ids = [await contagem(p, 30), await contagem(p, 4, { localTipo: "VEICULO", veiculoId: "VAN1" }), await contagem(p, 5, { localTipo: "VEICULO", veiculoId: "VAN2" })];
        for (const i of ordem) { await cont.decidirContagem(ator, ids[i], { aprovar: "todos" }); await pausa(); }
        const l = (await saldosPorLocal("e1", [p])).get(p)!;
        expect([p, await saldo(p), l[0].quantidade, ...["VAN1", "VAN2"].map((v) => l.find((x) => x.localId === v)!.quantidade)]).toEqual([p, 39, 30, 4, 5]);
      }
    });

    it("almoxarifado contado com o estoque do veículo desligado: aquela contagem não descontou o veículo", async () => {
      await produto("anel"); await mover("anel", "ENTRADA", 12, { custoUnitario: 2 });
      await carregar("VAN1", "anel", 3); await pausa();
      await ligar(false);
      await cont.decidirContagem(ator, await contagem("anel", 9), { aprovar: "todos" });     // a empresa fica com 9
      await ligar(true); await pausa();
      const id = await contagem("anel", 3, { localTipo: "VEICULO", veiculoId: "VAN1" });
      expect(await diferencas(id)).toEqual([[0, 3, 3, 6]]);
      await cont.decidirContagem(ator, id, { aprovar: "todos" });
      expect(await saldo("anel")).toBe(12);
    });

    it("a falta achada no veículo não vira falta no almoxarifado, em qualquer ordem de aprovação", async () => {
      await produto("mola"); await mover("mola", "ENTRADA", 30, { custoUnitario: 2 });
      await cont.decidirContagem(ator, await contagem("mola", 10, { localTipo: "VEICULO", veiculoId: "VAN1" }), { aprovar: "todos" });
      const van = await contagem("mola", 8, { localTipo: "VEICULO", veiculoId: "VAN1" });  // falta 2 no veículo
      const alm = await contagem("mola", 19);                                          // 30 − 10 = 20: falta 1
      expect(await contas(alm)).toEqual([[30, 10, 20, 19, -1, -2]]);
      await cont.decidirContagem(ator, van, { aprovar: "todos" });                     // empresa 28, veículo 8
      expect(await contas(alm)).toEqual([[28, 8, 20, 19, -1, -2]]);
      await cont.decidirContagem(ator, alm, { aprovar: "todos" });
      expect([await saldo("mola"), await razao("mola")]).toEqual([27, 27]);            // 19 + 8
    });

    it("duas contagens do almoxarifado: a falta entra uma vez só", async () => {
      await produto("rele"); await mover("rele", "ENTRADA", 12, { custoUnitario: 2 });
      await cont.decidirContagem(ator, await contagem("rele", 4, { localTipo: "VEICULO", veiculoId: "VAN1" }), { aprovar: "todos" });
      const a = await contagem("rele", 7), b = await contagem("rele", 7);
      await cont.decidirContagem(ator, a, { aprovar: "todos" });
      expect(await contas(b)).toEqual([]);
      await cont.decidirContagem(ator, b, { aprovar: "todos" });
      expect(await saldo("rele")).toBe(11);
    });

    it("desligado: compara com o saldo da empresa, sem a conta na tela; a já aprovada guarda o saldo dela", async () => {
      await produto("pino"); await mover("pino", "ENTRADA", 10, { custoUnitario: 2 });
      await cont.decidirContagem(ator, await contagem("pino", 4, { localTipo: "VEICULO", veiculoId: "VAN1" }), { aprovar: "todos" });
      await ligar(false);
      const id = await contagem("pino", 9);
      expect(await contas(id)).toEqual([[undefined, undefined, 10, 9, -1, -2]]);
      await cont.decidirContagem(ator, id, { aprovar: "todos" });
      await ligar(true);
      expect(await contas(id)).toEqual([[undefined, undefined, 10, 9, -1, -2]]);
    });
  });

  /* ───────── frota ───────── */

  it("frota: vencido ontem, vence hoje, em 30 e em 31 dias; revisão por data e por km; lista, sino e painel", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    const v = (id: string, extra: Record<string, unknown> = {}) => prisma.veiculo.create({ data: { id, empresaId: "e2", placa: id, modelo: "Strada", ...extra } });
    const dia = (d: string) => new Date(`${d}T00:00:00Z`);
    await v("ONTEM", { seguroVencimento: dia("2026-12-21") });
    await v("HOJE", { seguroVencimento: dia("2026-12-22") });
    await v("D30", { documentos: { create: { tipo: "IPVA", nome: "IPVA 2027", dataVencimento: dia("2027-01-21") } } }); // 22/12 + 30
    await v("D31", { documentos: { create: { tipo: "IPVA", nome: "IPVA 2027", dataVencimento: dia("2027-01-22") } } });
    await v("INAT", { status: "INATIVO", seguroVencimento: dia("2026-12-25"), proximaRevisaoData: dia("2026-12-25") });
    await v("KM", { quilometragemAtual: 60000, proximaRevisaoKm: 60000, proximaRevisaoData: dia("2027-01-10") }); // o km chegou antes da data
    await v("KMFALTA", { quilometragemAtual: 59999, proximaRevisaoKm: 60000, proximaRevisaoData: dia("2027-01-10") });
    await v("DATA", { proximaRevisaoData: dia("2027-01-21") });
    // Mês da frota: a revisão só por quilometragem avisa 1.000 km antes, sem data nenhuma
    await v("KMPERTO", { quilometragemAtual: 59000, proximaRevisaoKm: 60000 });
    await v("KMLONGE", { quilometragemAtual: 58999, proximaRevisaoKm: 60000 });
    await v("KMDATA", { quilometragemAtual: 59500, proximaRevisaoKm: 60000, proximaRevisaoData: dia("2026-12-01") }); // a data já passou
    await v("PASSOU", { proximaRevisaoData: dia("2026-12-21") });
    const { lerFiltrosVeiculos, montarWhereVeiculos } = await import("@/lib/veiculo-listagem");
    const { veiculosPertoDaRevisao } = await import("@/lib/veiculos/revisao-aviso-server");
    const perto = await veiculosPertoDaRevisao("e2");
    const lista = async (aviso: string, status = "") => (await prisma.veiculo.findMany({ where: montarWhereVeiculos("e2", lerFiltrosVeiculos({ aviso, status }), {}, undefined, [], [], perto), orderBy: { placa: "asc" }, select: { placa: true } })).map((x: any) => x.placa);
    expect(await lista("doc_vencido")).toEqual(["ONTEM"]);
    expect(await lista("doc_vencendo")).toEqual(["D30", "HOJE"]);
    expect(await lista("revisao_vencida")).toEqual(["KM", "KMDATA", "PASSOU"]);
    expect(await lista("revisao_proxima")).toEqual(["DATA", "KMFALTA", "KMPERTO"]); // o KM já está vencido (o selo dele diz isso)
    expect(await lista("revisao")).toEqual(["DATA", "KM", "KMDATA", "KMFALTA", "KMPERTO", "PASSOU"]);
    // O sino conta os mesmos da lista que ele abre: o veículo inativo (vendido, devolvido) não avisa mais
    const { contarAlertasVeiculos } = await import("@/lib/veiculo-server");
    const noSino = await lista("documentos");
    expect(noSino).toEqual(["D30", "HOJE", "ONTEM"]);
    expect((await contarAlertasVeiculos("e2")).documentosVencendo).toBe(3);
    expect(await contarAlertasVeiculos("e2")).toMatchObject({ revisoesVeiculo: 6, revisaoVeiculoId: null });
    expect((await contarAlertasVeiculos("e1")).documentosVencendo).toBe(0);
    // Painel, "Próximos vencimentos": de hoje a 30 dias, sem o inativo; cada linha abre a ficha (a página é /editar)
    const { dadosVencimentos } = await import("@/lib/dashboard/visao-geral-server");
    const p = await dadosVencimentos("e2", new Set(["veiculos"]) as any, AGORA);
    expect(p.itens.map((i) => [i.data, i.titulo])).toEqual([
      ["2026-12-22", "Seguro · HOJE"], ["2027-01-10", "Revisão · KM"], ["2027-01-10", "Revisão · KMFALTA"], ["2027-01-21", "IPVA 2027 · D30"], ["2027-01-21", "Revisão · DATA"],
    ]);
    expect(p.itens.every((i) => /^\/veiculos\/\w+\/editar/.test(i.href))).toBe(true);
    // A exportação mostra o dia gravado, não a véspera
    const { linhasExportacao } = await import("@/lib/acoes-massa/server");
    const [cab, km] = await linhasExportacao("veiculos", ["KM"], "e2");
    expect([km[cab.indexOf("Km atual")], km[cab.indexOf("Próxima revisão")]]).toEqual(["60000", "10/01/2027"]);
    expect((await linhasExportacao("veiculos", ["KM"], "e1")).length).toBe(1);
  });

  it("frota às 23h30 de Brasília (já é o dia seguinte em UTC): o que vence hoje ainda vence hoje", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-23T02:30:00Z"));
    const { whereAviso } = await import("@/lib/veiculo-listagem");
    const { dadosVencimentos } = await import("@/lib/dashboard/visao-geral-server");
    expect(await prisma.veiculo.count({ where: { id: "HOJE", AND: [whereAviso("doc_vencendo")!] } })).toBe(1);
    expect((await dadosVencimentos("e2", new Set(["veiculos"]) as any, new Date())).itens[0]).toMatchObject({ data: "2026-12-22", titulo: "Seguro · HOJE" });
    vi.useRealTimers();
  });

  it("os dias do destaque são os que faltam para vencer, não os do aviso", async () => {
    const { diasParaVencer, rotuloVencendo } = await import("@/lib/veiculos/despesas");
    expect(diasParaVencer("2026-12-27T00:00:00.000Z", "2026-12-22")).toBe(5);
    expect(diasParaVencer("2027-01-21", "2026-12-22")).toBe(30); // 9 de dezembro + 21 de janeiro
    expect([0, 1, 5].map(rotuloVencendo)).toEqual(["Vence hoje", "Vence em 1 dia", "Vence em 5 dias"]);
  });

  it("documento com valor salvo três vezes ao mesmo tempo, e salvo de novo sem a conta: uma conta a pagar só", async () => {
    const { PUT } = await import("@/app/api/veiculos/[id]/route");
    logar();
    await prisma.veiculo.create({ data: { id: "conta", empresaId: "e1", placa: "CTA1A11", modelo: "Strada" } });
    const salvar = async () => (await PUT(new NextRequest("http://localhost/api/veiculos/conta", { method: "PUT", body: JSON.stringify({
      placa: "CTA1A11", modelo: "Strada", tipo: "CARRO", status: "ATIVO", fotos: [], fotosRotulos: [],
      documentos: [{ tipo: "IPVA", nome: "IPVA 2027", arquivoUrl: null, dataVencimento: "2027-01-20", valor: "1.234,56" }],
    }) }), { params: Promise.resolve({ id: "conta" }) })).status;
    await Promise.allSettled([salvar(), salvar(), salvar()]);
    expect(await salvar()).toBe(200);
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "e1", descricao: { contains: "CTA1A11" } } });
    expect(contas.map((c: any) => Number(c.valorTotal))).toEqual([1234.56]);
    const docs = await prisma.veiculoDocumento.findMany({ where: { veiculoId: "conta" } });
    expect(docs.map((d: any) => d.contaPagarId)).toEqual([contas[0].id]);
  });
});

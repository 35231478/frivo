/**
 * Lacunas de Compras e Estoque — o CICLO COMPLETO com 30 produtos, num PostgreSQL real, com as rotas e as funções de
 * verdade, conferido no fim contra a CONTA FEITA À MÃO (os números abaixo são literais, não saem das funções):
 *
 *   0. Implantação: P01..P10 já tinham 4 un ao custo 5×k (P01 = 5, P02 = 10 … P10 = 50).
 *   1. Comprar: pedido com 30 itens — P01..P20: 10 un a 5×k; P21..P30: 24 un a 10.
 *   2. Receber parte, sem NF: 6 un de P01..P20; frete 504, seguro 126, desconto 5 % (315). Produtos 6.300, acréscimo
 *      315 (5 % do valor de cada item) → custo de P_k = 5,25×k; total 6.615 em 3 parcelas mensais de 2.205.
 *   3. NF com unidade diferente: P21..P30 em CX (2 cx × 120, fator 12) → 24 un ao custo 10; conta de 2.400.
 *   4. Devolver ao fornecedor: 2 un de P01 (5,25) + 1 un de P02 (10,50) = 21,00, abatido da última parcela (2.184).
 *      Custo médio ajustado de P03 para 16 (motivo).
 *   5. Transferir para o veículo: 12 un de P21 e 6 de P22 (o saldo da empresa não muda).
 *   6. Usar na OS pelo app: 5 un de P21 e 2 de P22, do veículo (saída).
 *   7. Sobrar e voltar: separa 5 de P04 e 3 de P05, usa 3 e 3, devolve a sobra de 2 de P04. Fica separado: 4 de P06.
 *   8. Contar: P07 contado 9 (−1) e P08 contado 11 (+1).
 *   9. Perder (saída sem estoque bloqueada): perde 2 de P09 e 6 de P20; recusa a saída de 20 de P10 e a separação de 50.
 *  10. Vender: peça cobrada à parte, 3 de P11, separada e usada.
 *  11. Cancelar: OS com 4 de P12 separados é cancelada e o material volta.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/estoque-ciclo-30-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS, type Permissoes } from "@/lib/permissoes";
import { inicioHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ciclo30_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 120_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/eventos")>()),
  agendarPush: () => {}, notificarEstoqueNegativo: vi.fn(async () => null),
}));
const escritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@clima.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
const tecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const P = (k: number) => `P${String(k).padStart(2, "0")}`;
const K = Array.from({ length: 30 }, (_, i) => i + 1);

describe.skipIf(!URL_PG)("ciclo completo de Compras e Estoque com 30 produtos (PostgreSQL real)", () => {
  let prisma: any;
  let lib: {
    separar: typeof import("@/lib/estoque/separacao-server").separarMateriais;
    consumir: typeof import("@/lib/estoque/consumo-server").consumirMateriais;
    devolver: typeof import("@/lib/estoque/devolucao-server").devolverMateriais;
    movimentar: typeof import("@/lib/estoque/servidor").movimentar;
  };
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  let seqOs = 0;
  async function osComMateriais(materiais: [produtoId: string, quantidade: number, comportamento?: string][], status = "ABERTA") {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-C${++seqOs}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", status, statusManual: true, origem: "MANUAL", descricao: "Instalação" } });
    const item = await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, tipo: "SERVICO", descricao: "Instalação split", quantidade: 1, valorUnitario: 800, valorTotal: 800, valorBase: 800, executado: true } });
    const ids: Record<string, string> = {};
    for (const [i, [produtoId, quantidade, comportamento]] of materiais.entries()) {
      const m = await prisma.osMaterial.create({ data: { ordemServicoId: os.id, osItemId: item.id, produtoId, descricao: produtoId, unidade: "un", comportamento: comportamento ?? "INCLUSO_NO_SERVICO", quantidade, quantidadePadrao: quantidade, valorVendaUnit: 10, origem: "SOLTO", ordem: i } });
      ids[produtoId] = m.id;
      if (comportamento === "VENDA_A_PARTE") {
        await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, tipo: "PRODUTO", produtoId, descricao: produtoId, quantidade, valorUnitario: 90, valorTotal: 90 * quantidade, materialId: m.id, executado: true, ordem: 1 + i } });
      }
    }
    return { id: os.id as string, m: ids };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lib = {
      separar: (await import("@/lib/estoque/separacao-server")).separarMateriais,
      consumir: (await import("@/lib/estoque/consumo-server")).consumirMateriais,
      devolver: (await import("@/lib/estoque/devolucao-server")).devolverMateriais,
      movimentar: (await import("@/lib/estoque/servidor")).movimentar,
    };
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", controlarEstoqueVeiculo: true, aprovarInventario: true, appOsSimultaneas: "LIVRE" } });
    const PERM_CONTAR = montarPermissoes({ ordens: ["visualizar"], estoque: ["contar"] });
    await prisma.perfilAcesso.create({ data: { id: "pConta", empresaId: "e1", nome: "Contador", tipo: "PERSONALIZADO", permissoes: PERM_CONTAR } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uC", empresaId: "e1", nome: "Caio Contador", email: "caio@clima.com", senha: "x", perfilAcessoId: "pConta" },
    ] });
    await prisma.veiculo.create({ data: { id: "vFiorino", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com", veiculoId: "vFiorino" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "22101333000111" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Frigelar", documento: "11222333000181" } });
    await prisma.produto.createMany({ data: K.map((k) => ({ id: P(k), empresaId: "e1", codigo: k, nome: `Produto ${P(k)}`, unidade: "un", valorPadrao: 10 * k, controlaEstoque: true })) });
    // 0. Implantação: P01..P10 com 4 un ao custo 5×k
    for (const k of K.slice(0, 10)) await lib.movimentar({ empresaId: "e1", produtoId: P(k), operacao: "ENTRADA", valor: 4, custoUnitario: 5 * k, origem: "ENTRADA_MANUAL" });
    escritorio();
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("do pedido ao cancelamento: quantidade, reserva, custo médio e contas a pagar batem com a conta feita à mão", async () => {
    // 1. Comprar
    await prisma.pedidoCompraInterno.create({ data: {
      id: "pc1", empresaId: "e1", numero: "PCI-2027-0001", solicitanteId: "uA", fornecedorId: "f1", status: "COTANDO",
      itens: { create: K.map((k) => ({ id: `i${P(k)}`, produtoId: P(k), descricao: `Produto ${P(k)}`, quantidade: k <= 20 ? 10 : 24, unidade: "un", valorEstimado: k <= 20 ? 5 * k : 10 })) },
    } });

    // 2. Receber parte, sem NF (pela rota)
    const receber = await chamar("pedidos-compra/[id]/recebimentos", "POST", { id: "pc1" }, {
      itens: K.slice(0, 20).map((k) => ({ pedidoItemId: `i${P(k)}`, quantidade: 6, valorUnitario: 5 * k })),
      frete: 504, seguro: 126, descontoPercentual: 5, parcelas: 3, primeiroVencimento: "2027-08-10", intervalo: "mensal",
    });
    expect(receber.json?.erro ?? receber.status).toBe(200);
    expect(receber.json).toMatchObject({ valorTotal: 6615, status: "PARCIAL", avisos: [] });
    expect(receber.json.contas.map((c: any) => [c.valor, c.vencimento])).toEqual([[2205, "2027-08-10"], [2205, "2027-09-10"], [2205, "2027-10-10"]]);
    expect(receber.json.entradas.slice(0, 3).map((e: any) => e.custoUnitario)).toEqual([5.25, 10.5, 15.75]);
    // não recebe mais do que falta
    const demais = await chamar("pedidos-compra/[id]/recebimentos", "POST", { id: "pc1" }, { itens: [{ pedidoItemId: "iP01", quantidade: 5, valorUnitario: 5 }], primeiroVencimento: "2027-08-10" });
    expect(demais).toMatchObject({ status: 400, json: { erro: "Produto P01: falta receber 4 un; informado 5." } });

    // 3. NF com unidade diferente (CX com 12) para P21..P30, vinculada ao pedido
    await prisma.notaCompra.create({ data: {
      id: "nf1", empresaId: "e1", fornecedorId: "f1", chaveAcesso: "9".repeat(44), numero: "4601", serie: "1", dataEmissao: new Date("2027-07-20"),
      valorTotal: 2400, xml: "<x/>", emitenteNome: "FRIGELAR SA", emitenteCnpj: "11222333000181",
      itens: { create: K.slice(20).map((k, i) => ({ numeroItem: i + 1, codigoFornecedor: `C${k}`, descricaoFornecedor: `PRODUTO ${k} CX12`, unidade: "CX", quantidade: 2, valorUnitario: 120, valorTotal: 240, produtoId: P(k), fatorConversao: 12 })) },
    } });
    const { lancarNota } = await import("@/lib/compras/notas");
    const nf = await lancarNota({ empresaId: "e1", usuarioId: "uA", notaId: "nf1", pedidoCompraId: "pc1", podeVincularPedido: true,
      financeiro: { parcelas: [{ duplicata: null, vencimento: "2027-08-20", valor: 2400, boleto: null }] } as any });
    expect(nf.entradas.map((e: any) => [e.quantidade, e.custoUnitario])).toEqual(Array(10).fill([24, 10]));
    expect((await prisma.pedidoCompraInterno.findUnique({ where: { id: "pc1" } })).status).toBe("PARCIAL"); // P01..P20: 6 de 10

    // 4. Devolver ao fornecedor + ajuste de custo médio
    const rec = await prisma.pedidoCompraRecebimento.findFirst({ where: { pedidoId: "pc1" }, include: { itens: true } });
    const itemRec = (k: number) => rec.itens.find((i: any) => i.produtoId === P(k)).id;
    const dev = await chamar("pedidos-compra/[id]/recebimentos/[recebimentoId]/devolver", "POST", { id: "pc1", recebimentoId: rec.id }, {
      itens: [{ itemId: itemRec(1), quantidade: 2 }, { itemId: itemRec(2), quantidade: 1 }], motivo: "Peças com defeito",
    });
    expect(dev.json?.erro ?? dev.status).toBe(200);
    expect(dev.json).toMatchObject({ valorDevolvido: 21, status: "PARCIAL" });
    expect(dev.json.abatimentos.map((a: any) => a.valor)).toEqual([21]);
    const devDemais = await chamar("pedidos-compra/[id]/recebimentos/[recebimentoId]/devolver", "POST", { id: "pc1", recebimentoId: rec.id }, { itens: [{ itemId: itemRec(1), quantidade: 5 }], motivo: "Teste" });
    expect(devDemais).toMatchObject({ status: 400, json: { erro: "Produto P01: dá para devolver até 4 un." } });
    const custo = await chamar("estoque/[produtoId]/movimentacoes", "POST", { produtoId: "P03" }, { operacao: "CUSTO_MEDIO", custoMedio: "16,00", observacao: "Custo da implantação" });
    expect(custo.json?.erro ?? custo.status).toBe(201);

    // 5. Transferir para o veículo (o saldo da empresa não muda)
    const { registrarCarregado } = await import("@/lib/estoque/veiculo");
    await registrarCarregado("e1", "uA", { veiculoId: "vFiorino", produtoId: "P21", quantidade: 12 });
    await registrarCarregado("e1", "uA", { veiculoId: "vFiorino", produtoId: "P22", quantidade: 6 });
    expect([await saldo("P21"), await saldo("P22")]).toEqual([24, 24]);

    // 6. Usar na OS pelo app do técnico (saída do veículo)
    const osApp = await osComMateriais([]);
    await prisma.atividadeOs.create({ data: { id: "aApp", empresaId: "e1", ordemServicoId: osApp.id, titulo: "Instalação", tecnicoId: "t1", dataAgendada: new Date(inicioHojeBR().getTime() + 14 * 3_600_000), status: "EM_ANDAMENTO", veiculoId: "vFiorino" } });
    tecnico();
    const op = (dados: Record<string, unknown>) => ({ id: randomUUID(), tipo: "material", atividadeId: "aApp", em: new Date().toISOString(), dados });
    const sync = await chamar("tecnico/sync", "POST", {}, { operacoes: [op({ clientId: "m21", produtoId: "P21", quantidade: 5 }), op({ clientId: "m22", produtoId: "P22", quantidade: 2 })] });
    expect(sync.json.resultados.map((r: any) => r.ok ?? r.status ?? r)).not.toContain(false);
    escritorio();
    const saidaApp = await prisma.movimentacaoEstoque.findFirst({ where: { produtoId: "P21", refId: osApp.id } });
    expect(saidaApp).toMatchObject({ tipo: "SAIDA", origem: "OS", localId: "vFiorino" });

    // 7. Sobrar e voltar; e um separado que fica reservado
    const os7 = await osComMateriais([["P04", 5], ["P05", 3]]);
    await lib.separar("e1", os7.id, "uA", [{ id: os7.m.P04, quantidade: 5 }, { id: os7.m.P05, quantidade: 3 }]);
    await prisma.ordemServico.update({ where: { id: os7.id }, data: { status: "CONCLUIDA" } });
    await lib.consumir("e1", os7.id, "uT", [{ id: os7.m.P04, quantidade: 3 }, { id: os7.m.P05, quantidade: 3 }]);
    await lib.devolver("e1", os7.id, "uA", [os7.m.P04]);
    const os7b = await osComMateriais([["P06", 4]]);
    await lib.separar("e1", os7b.id, "uA", [{ id: os7b.m.P06, quantidade: 4 }]);

    // 8. Contar (P07 = 9, P08 = 11)
    const cont = await import("@/lib/estoque/contagem-server");
    const gestor = { empresaId: "e1", usuarioId: "uA", role: "OPERADOR", permissoes: permissoesTotais() };
    const contador = { empresaId: "e1", usuarioId: "uC", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"], estoque: ["contar"] }) as Permissoes };
    const c = await cont.abrirContagem(gestor, { localTipo: "ALMOXARIFADO", responsavelId: "uC" } as any);
    await cont.registrarContagem(contador, c.id, [{ produtoId: "P07", quantidade: 9 }, { produtoId: "P08", quantidade: 11 }]);
    await cont.concluirContagem(contador, c.id);
    expect(await cont.decidirContagem(gestor, c.id, { aprovar: "todos" })).toMatchObject({ situacao: "APROVADA", aprovados: 2 });

    // 9. Perder, com "Bloquear saída sem estoque" ligado
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { bloquearEstoqueNegativo: true } });
    const perda = (produtoId: string, quantidade: number) => chamar("estoque/[produtoId]/movimentacoes", "POST", { produtoId }, { operacao: "SAIDA", quantidade, observacao: "Perda: avaria no almoxarifado" });
    expect((await perda("P09", 2)).status).toBe(201);
    expect((await perda("P20", 6)).status).toBe(201);
    expect(await perda("P10", 20)).toMatchObject({ status: 400, json: { erro: "Saldo insuficiente: há 10 un e a saída é de 20 un. A empresa bloqueia saída sem estoque." } });
    const os9 = await osComMateriais([["P10", 50]]);
    await expect(lib.separar("e1", os9.id, "uA", [{ id: os9.m.P10, quantidade: 50 }])).rejects.toThrow("Saldo insuficiente");
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { bloquearEstoqueNegativo: false } });

    // 10. Vender: peça cobrada à parte
    const os10 = await osComMateriais([["P11", 3, "VENDA_A_PARTE"]]);
    await lib.separar("e1", os10.id, "uA", [{ id: os10.m.P11, quantidade: 3 }]);
    await prisma.ordemServico.update({ where: { id: os10.id }, data: { status: "CONCLUIDA" } });
    await lib.consumir("e1", os10.id, "uT", [{ id: os10.m.P11, quantidade: 3 }]);

    // 11. Cancelar: a OS com material separado é cancelada e o material volta
    const os11 = await osComMateriais([["P12", 4]]);
    await lib.separar("e1", os11.id, "uA", [{ id: os11.m.P12, quantidade: 4 }]);
    expect(await saldo("P12")).toBe(2);
    const { cancelarOs } = await import("@/lib/acoes-massa/regras");
    await cancelarOs(os11.id, { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana", motivo: "Cliente desistiu" } as any);
    await lib.devolver("e1", os11.id, "uA", [os11.m.P12]);

    /* ───────── A conta feita à mão ───────── */
    // Quantidade (disponível): P01 4+6−2; P02 4+6−1; P04 10−5+2; P05 10−3; P06 10−4; P07 10−1; P08 10+1; P09 10−2; P11 6−3;
    // P12 6−4+4; P13..P19 6; P20 6−6; P21 24−5; P22 24−2; P23..P30 24
    const esperado: Record<string, number> = {
      P01: 8, P02: 9, P03: 10, P04: 7, P05: 7, P06: 6, P07: 9, P08: 11, P09: 8, P10: 10, P11: 3, P12: 6,
      P13: 6, P14: 6, P15: 6, P16: 6, P17: 6, P18: 6, P19: 6, P20: 0, P21: 19, P22: 22,
      P23: 24, P24: 24, P25: 24, P26: 24, P27: 24, P28: 24, P29: 24, P30: 24,
    };
    const produtos = await prisma.produto.findMany({ where: { empresaId: "e1" }, orderBy: { codigo: "asc" }, select: { id: true, saldo: true } });
    expect(Object.fromEntries(produtos.map((p: any) => [p.id, Number(p.saldo)]))).toEqual(esperado);
    // o saldo é a soma do razão (nenhum movimento se perdeu)
    for (const k of K) {
      const soma = Number((await prisma.movimentacaoEstoque.aggregate({ where: { produtoId: P(k) }, _sum: { quantidade: true } }))._sum.quantidade ?? 0);
      expect([P(k), Math.round(soma * 1000) / 1000]).toEqual([P(k), esperado[P(k)]]);
    }

    // Reserva: só os 4 de P06 da OS aberta
    const { reservadosDe, listarEstoque } = await import("@/lib/estoque/servidor");
    expect(Object.fromEntries(await reservadosDe("e1", null))).toEqual({ P06: 4 });

    // Custo médio:
    //  P01 (4×5 + 6×5,25)/10 = 5,15 → devolve 2×5,25: (51,5 − 10,5)/8 = 5,125
    //  P02 (4×10 + 6×10,5)/10 = 10,3 → devolve 1×10,5: (103 − 10,5)/9 = 10,2778
    //  P03 ajustado para 16; P04..P10 (4×5k + 6×5,25k)/10 = 5,15k; P11..P20 5,25k; P21..P30 10
    const { custosMedios } = await import("@/lib/estoque/custo");
    const medios = await custosMedios("e1", K.map(P));
    const custoEsperado: Record<string, number> = {
      P01: 5.125, P02: 10.2778, P03: 16, P04: 20.6, P05: 25.75, P06: 30.9, P07: 36.05, P08: 41.2, P09: 46.35, P10: 51.5,
      P11: 57.75, P12: 63, P13: 68.25, P14: 73.5, P15: 78.75, P16: 84, P17: 89.25, P18: 94.5, P19: 99.75, P20: 105,
      ...Object.fromEntries(K.slice(20).map((k) => [P(k), 10])),
    };
    expect(Object.fromEntries(K.map((k) => [P(k), medios.get(P(k))]))).toEqual(custoEsperado);

    // Contas a pagar: 2.205 + 2.205 + (2.205 − 21) da compra sem NF e 2.400 da NF; total 8.994
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "e1" }, orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }] });
    expect(contas.map((c: any) => [Number(c.valorTotal), Number(c.saldoRestante), c.status, c.dataVencimento.toISOString().slice(0, 10), !!c.recebimentoCompraId, !!c.notaCompraId])).toEqual([
      [2205, 2205, "PENDENTE", "2027-08-10", true, false],
      [2400, 2400, "PENDENTE", "2027-08-20", false, true],
      [2205, 2205, "PENDENTE", "2027-09-10", true, false],
      [2184, 2184, "PENDENTE", "2027-10-10", true, false],
    ]);
    expect(Math.round(contas.reduce((s: number, c: any) => s + Number(c.saldoRestante), 0) * 100) / 100).toBe(8994);

    // Pedido: P01 recebeu 4 (6 − 2), P02 5, P03..P20 6, P21..P30 24 → Parcial
    const { carregarPedido, pedidoParaTela } = await import("@/lib/compras/pedido-server");
    const tela = pedidoParaTela((await carregarPedido("pc1", "e1"))!, sessao.atual.user);
    expect(tela.status).toBe("PARCIAL");
    expect(tela.itens.map((i) => i.recebido)).toEqual(K.map((k) => (k === 1 ? 4 : k === 2 ? 5 : k <= 20 ? 6 : 24)));
    expect(tela.recebimentos?.[0]).toMatchObject({ valorTotal: 6615, frete: 504, seguro: 126, desconto: 315 });

    // Estoque: abas (Todos 30, Disponível 29, Reservado 1, Esgotado 1) e o custo total de P06: (6 + 4) × 30,90 = 309
    const lista = await listarEstoque("e1", { aba: "reservado" }, { comCusto: true });
    expect(lista.contagemAbas).toEqual({ disponivel: 29, reservado: 1, esgotado: 1, todos: 30 });
    expect(lista.itens.map((i) => [i.id, i.saldo, i.reservado, i.custoMedio, i.preco])).toEqual([["P06", 6, 4, 30.9, 60]]);
    expect((await listarEstoque("e1", { aba: "esgotado" })).itens.map((i) => i.id)).toEqual(["P20"]);
  });
});

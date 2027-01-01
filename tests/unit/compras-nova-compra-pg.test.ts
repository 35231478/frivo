/**
 * NOVA COMPRA (padrão do Conta Azul) nas rotas de verdade, com PostgreSQL real:
 *  - Compra + salvar: entrada no estoque na data do recebimento, custo com o rateio e as contas a pagar com a parcela
 *    escolhida, a categoria, o centro, a forma, a conta e a competência da data da compra;
 *  - Pedido: não mexe no estoque nem no financeiro e entra como previsão; Cotação: nada;
 *  - editar a Compra: desfaz e refaz, sem dobrar estoque nem conta; com parcela paga, recusa;
 *  - Cancelada: volta o estoque e cancela as contas; serviço: só financeiro; Gerar financeiro desligado: só estoque;
 *  - permissão, empresa da sessão, repetição, anexos e a nota ligada pela compra.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { somarDias } from "@/lib/financeiro/parcelas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nova_compra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const HOJE = chaveHojeBR(), ONTEM = somarDias(HOJE, -1), DEZ = somarDias(HOJE, -10);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), id = "uAdm", empresaId = "e1") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, empresaNome: "Clima", role: "OPERADOR", permissoes } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const VENC = [somarDias(HOJE, 10), somarDias(HOJE, 45)];
const corpo = (extra: Record<string, unknown> = {}) => ({
  tipoCompra: "PRODUTO", movimento: "COMPRA", fornecedorId: "f1", dataCompra: DEZ, dataRecebimento: ONTEM, horaRecebimento: "10:30", codigoReferencia: "REF-77",
  categoriaId: "catD", centroCustoId: "cc1", formaPagamento: "PIX", contaBancariaId: "cb2", frete: 20, desconto: 0, motivo: "Reposição",
  itens: [{ produtoId: "p1", descricao: "Filtro", quantidade: 10, unidade: "un", valorEstimado: 10 }],
  parcelas: [{ vencimento: VENC[0], valor: 50 }, { vencimento: VENC[1], valor: 70 }], ...extra,
});

describe.skipIf(!URL_PG)("Nova compra (PostgreSQL real)", () => {
  let prisma: any;
  const saldo = async (id = "p1") => { const p = await prisma.produto.findUnique({ where: { id } }); const { custosMedios } = await import("@/lib/estoque/custo"); return [Number(p.saldo), (await custosMedios("e1", [id])).get(id) ?? 0]; };
  const contas = () => prisma.contaPagar.findMany({ where: { empresaId: "e1" }, orderBy: [{ criadoEm: "asc" }, { dataVencimento: "asc" }] });
  const vivas = async () => (await contas()).filter((c: any) => c.status !== "CANCELADO");
  const nova = async (extra: Record<string, unknown> = {}) => { const r = await chamar("pedidos-compra", "POST", corpo(extra)); expect(r.status, JSON.stringify(r.json)).toBe(201); return (await chamar("pedidos-compra/[id]", "GET", undefined, { id: r.json.id })).json; };
  const editar = async (p: any, extra: Record<string, unknown> = {}) => chamar("pedidos-compra/[id]", "PUT", { ...corpo(extra), versao: p.versao }, { id: p.id });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@ct.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uAdm", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" }, { id: "uOutra", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x", role: "ADMIN" }] });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Frigelar" }, { id: "f2", empresaId: "e2", nome: "De outra" }] });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "catD", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" }, { id: "catR", empresaId: "e1", nome: "Vendas", tipo: "RECEITA" }] });
    await prisma.centroCusto.create({ data: { id: "cc1", empresaId: "e1", nome: "Operação" } });
    await prisma.contaBancaria.createMany({ data: [{ id: "cb1", empresaId: "e1", nome: "Padrão", padrao: true }, { id: "cb2", empresaId: "e1", nome: "Banco 2" }] });
  });
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  beforeEach(async () => {
    logar();
    await prisma.contaPagar.deleteMany({ where: { empresaId: "e1" } });
    await prisma.movimentacaoEstoque.deleteMany({});
    await prisma.pedidoCompraRecorrente?.deleteMany?.({}).catch(() => {});
    await prisma.pedidoCompraInterno.deleteMany({ where: { empresaId: "e1" } });
    await prisma.produto.deleteMany({ where: { empresaId: "e1" } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Filtro", unidade: "un" } });
  });

  it("Compra + salvar: estoque na data do recebimento, custo com o frete e as contas com o que foi escolhido", async () => {
    const p = await nova();
    expect(p.status).toBe("CONCLUIDO");
    expect(p.compra).toMatchObject({ movimento: "COMPRA", codigoReferencia: "REF-77", dataCompra: DEZ, total: 120, podeAlterar: true, recebidaEm: { data: ONTEM, hora: "10:30" } });
    expect(await saldo()).toEqual([10, 12]);
    const mov = await prisma.movimentacaoEstoque.findMany({});
    expect(mov).toHaveLength(1);
    expect(mov[0].data.toISOString()).toBe(new Date(`${ONTEM}T10:30:00-03:00`).toISOString());
    const cs = await contas();
    expect(cs.map((c: any) => [c.dataVencimento.toISOString().slice(0, 10), Number(c.valorTotal)])).toEqual([[VENC[0], 50], [VENC[1], 70]]);
    expect(cs[0]).toMatchObject({ categoriaId: "catD", centroCustoId: "cc1", formaPagamento: "PIX", contaBancariaId: "cb2", codigoReferencia: "REF-77", fornecedorId: "f1" });
    expect(cs[0].dataCompetencia.toISOString().slice(0, 10)).toBe(DEZ);
  });

  it("recebida com data anterior a outro lançamento: os saldos depois de cada um continuam batendo", async () => {
    await nova({ dataRecebimento: HOJE, horaRecebimento: "00:01" });
    await nova({ itens: [{ produtoId: "p1", descricao: "Filtro", quantidade: 3, unidade: "un", valorEstimado: 10 }], frete: 0, parcelas: [{ vencimento: VENC[0], valor: 30 }] });
    const movs = await prisma.movimentacaoEstoque.findMany({ orderBy: { data: "asc" } });
    expect(movs.map((m: any) => [Number(m.quantidade), Number(m.saldoApos)])).toEqual([[3, 3], [10, 13]]);
    expect((await saldo())[0]).toBe(13);
  });

  it("Pedido: nada no estoque nem no financeiro, e a previsão no fluxo; virar Compra troca a previsão pelas contas", async () => {
    const { previsoesDeCompra } = await import("@/lib/compras/previsao-server");
    const ate = somarDias(HOJE, 90);
    const p = await nova({ movimento: "PEDIDO", prazoNecessario: somarDias(HOJE, 5), dataRecebimento: null, horaRecebimento: null });
    expect(p.status).toBe("SOLICITADO");
    expect(await saldo()).toEqual([0, 0]);
    expect(await contas()).toHaveLength(0);
    const prev = await previsoesDeCompra("e1", ate, prisma);
    expect(prev.reduce((s: number, x: any) => s + x.valor, 0)).toBe(120);
    expect(await previsoesDeCompra("e2", ate, prisma)).toEqual([]);
    const r = await editar(p);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.status).toBe("CONCLUIDO");
    expect(await saldo()).toEqual([10, 12]);
    expect(await vivas()).toHaveLength(2);
    expect(await previsoesDeCompra("e1", ate, prisma)).toEqual([]);
  });

  it("Cotação salva sem fornecedor e sem valor, fora da previsão", async () => {
    const { previsoesDeCompra } = await import("@/lib/compras/previsao-server");
    const p = await nova({ movimento: "COTACAO", fornecedorId: null, categoriaId: null, dataCompra: null, parcelas: [], dataRecebimento: null, itens: [{ descricao: "Filtro", quantidade: 1, unidade: "un" }] });
    expect(p.status).toBe("COTANDO");
    expect(await previsoesDeCompra("e1", somarDias(HOJE, 90), prisma)).toEqual([]);
  });

  it("editar a Compra lançada: refaz sem dobrar o estoque nem as contas; só o cabeçalho não refaz", async () => {
    const p = await nova();
    const so = await editar(p, { observacao: "Entregue no balcão" });
    expect(so.status, JSON.stringify(so.json)).toBe(200);
    expect(await contas()).toHaveLength(2);
    const r = await editar(so.json, { itens: [{ id: p.itens[0].id, produtoId: "p1", descricao: "Filtro", quantidade: 6, unidade: "un", valorEstimado: 10 }], frete: 0, parcelas: [{ vencimento: VENC[0], valor: 60 }] });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await saldo()).toEqual([6, 10]);
    expect((await vivas()).map((c: any) => Number(c.valorTotal))).toEqual([60]);
    expect(r.json.compra.total).toBe(60);
    expect(r.json.recebimentos).toHaveLength(1);
  });

  it("com parcela paga, mudar valores é recusado e nada muda", async () => {
    const p = await nova();
    const [c] = await contas();
    await prisma.contaPagar.update({ where: { id: c.id }, data: { status: "PAGO_TOTAL", valorPago: 50, saldoRestante: 0 } });
    const r = await editar(p, { frete: 0, parcelas: [{ vencimento: VENC[0], valor: 100 }] });
    expect(r.status).toBe(409);
    expect(await saldo()).toEqual([10, 12]);
    expect(await vivas()).toHaveLength(2);
  });

  it("o tipo troca a qualquer hora enquanto nada entrou no estoque nem nas contas, também a partir de Cancelada (636)", async () => {
    let p = await nova({ movimento: "COTACAO", dataRecebimento: null, horaRecebimento: null });
    const troca = async (movimento: string, extra: Record<string, unknown> = {}) => {
      const r = await editar(p, { movimento, prazoNecessario: somarDias(HOJE, 5), dataRecebimento: null, horaRecebimento: null, ...extra });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      p = r.json;
      expect([p.compra.movimento, p.compra.travaMovimento, p.compra.podeAlterar]).toEqual([movimento, null, true]);
    };
    await troca("PEDIDO");
    expect((await editar(p, { movimento: "CANCELADA" })).json.campos).toHaveProperty("motivoCancelamento");
    await troca("CANCELADA", { motivoCancelamento: "Compra em dobro" });
    expect([p.status, p.compra.soTipo]).toEqual(["CANCELADO", true]);
    expect((await editar(p, { movimento: "CANCELADA", motivoCancelamento: "De novo" })).json.campos.movimento).toBe("Escolha outro tipo de movimento.");
    await troca("COTACAO");
    await troca("CANCELADA", { motivoCancelamento: "Compra em dobro" });
    expect([await saldo(), (await contas()).length]).toEqual([[0, 0], 0]);
    const compra = await editar(p);
    expect(compra.status, JSON.stringify(compra.json)).toBe(200);
    expect([compra.json.status, (await saldo())[0], (await vivas()).length]).toEqual(["CONCLUIDO", 10, 2]);
  });

  it("com mercadoria recebida ou conta a pagar o tipo não troca, e nada muda (636)", async () => {
    const p = await nova();
    expect(p.compra).toMatchObject({ podeAlterar: true, soTipo: false, travaMovimento: "Mercadoria já recebida: o tipo não muda. Para voltar atrás, use Devolver ou Excluir." });
    for (const x of [{ movimento: "PEDIDO", prazoNecessario: HOJE }, { movimento: "COTACAO" }, { movimento: "CANCELADA", motivoCancelamento: "Compra em dobro" }]) {
      const r = await editar(p, x);
      expect([r.status, r.json.campos.movimento]).toEqual([409, p.compra.travaMovimento]);
    }
    expect([await saldo(), (await vivas()).length]).toEqual([[10, 12], 2]);
    // Serviço: nada no estoque, mas a conta a pagar trava; sem ela, troca
    const servico = { tipoCompra: "SERVICO", itens: [{ descricao: "Conserto", quantidade: 1, unidade: "un", valorEstimado: 120 }], frete: 0, codigoReferencia: "SV" };
    const s = await nova({ ...servico, parcelas: [{ vencimento: VENC[0], valor: 120 }] });
    expect(s.compra.travaMovimento).toMatch(/^Conta a pagar .+ já lançada: o tipo não muda\./);
    const livre = await nova({ ...servico, codigoReferencia: "SV2", gerarFinanceiro: false, parcelas: [] });
    expect(livre.compra.travaMovimento).toBeNull();
    const r = await editar(livre, { ...servico, movimento: "CANCELADA", motivoCancelamento: "Não foi feito" });
    expect([r.status, r.json.status]).toEqual([200, "CANCELADO"]);
    // A conta lançada à mão para o pedido também trava
    const aberto = await nova({ movimento: "PEDIDO", prazoNecessario: HOJE, dataRecebimento: null, horaRecebimento: null, codigoReferencia: "AB" });
    await prisma.contaPagar.create({ data: { empresaId: "e1", numero: "CP-MAO", fornecedor: "X", descricao: "Sinal", valorTotal: 10, saldoRestante: 10, pedidoCompraId: aberto.id } });
    expect((await editar(aberto, { movimento: "COTACAO" })).json.campos.movimento).toContain("CP-MAO");
  });

  it("compra com nota: o tipo fica travado, e volta a trocar depois de desvincular (636)", async () => {
    await prisma.notaCompra.deleteMany({ where: { empresaId: "e1" } });
    await prisma.notaCompra.create({ data: { id: "nt1", empresaId: "e1", fornecedorId: "f1", serie: "1", dataEmissao: new Date(`${HOJE}T12:00:00Z`), valorTotal: 100, xml: "<x/>", emitenteNome: "Frigelar", emitenteCnpj: "1", chaveAcesso: "5".repeat(44), numero: "30", status: "LANCADA",
      itens: { create: [{ numeroItem: 1, codigoFornecedor: "A", descricaoFornecedor: "FILTRO", unidade: "UN", quantidade: 10, valorUnitario: 10, valorTotal: 100, produtoId: "p1" }] } } });
    const p = await nova({ notaCompraId: "nt1", categoriaId: null, parcelas: [] });
    expect(p.compra.travaMovimento).toMatch(/^A nota desta compra já foi lançada: o tipo não muda\./);
    expect((await editar(p, { movimento: "CANCELADA", motivoCancelamento: "Compra em dobro" })).status).toBe(409);
    expect((await chamar("compras/notas/[id]/vinculos", "DELETE", undefined, { id: "nt1" }, `?pedidoId=${p.id}`)).status).toBe(200);
    const solta = (await chamar("pedidos-compra/[id]", "GET", undefined, { id: p.id })).json;
    expect(solta.compra.travaMovimento).toBeNull();
    const r = await editar(solta, { movimento: "COTACAO" });
    expect([r.status, r.json.compra.movimento]).toEqual([200, "COTACAO"]);
    await prisma.notaCompra.deleteMany({ where: { empresaId: "e1" } });
  });

  it("mês fechado pela data da compra: não lança, não refaz nem exclui; nada muda", async () => {
    const ANTIGA = somarDias(HOJE, -40);
    const p = await nova({ dataCompra: ANTIGA });
    const ato = await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: ANTIGA.slice(0, 7), acao: "FECHAR", usuarioId: "uAdm", usuarioNome: "Ana" } });
    try {
      const recusas = [
        // Confirmar o repetido ou o gravar por cima não passa pelo mês fechado
        await chamar("pedidos-compra", "POST", { ...corpo({ dataCompra: ANTIGA }), confirmarRepetida: true }),
        await chamar("pedidos-compra/[id]", "PUT", { ...corpo({ dataCompra: ANTIGA, frete: 40, parcelas: [{ vencimento: VENC[0], valor: 140 }] }), versao: "2020-01-01T00:00:00.000Z", gravarPorCima: true }, { id: p.id }),
        await editar(p, { dataCompra: ANTIGA, frete: 40, parcelas: [{ vencimento: VENC[0], valor: 140 }] }),
      ];
      for (const r of recusas) { expect(r.status, JSON.stringify(r.json)).toBe(409); expect(r.json.erro).toMatch(/fechado/i); }
      const { excluirRegistro } = await import("@/lib/exclusao/servidor");
      expect(await excluirRegistro("pedido-compra", p.id, { id: "uAdm", empresaId: "e1", permissoes: permissoesTotais() } as any)).toMatchObject({ ok: false, status: 409, erro: expect.stringMatching(/fechado/i) });
      expect(await prisma.pedidoCompraInterno.count({ where: { empresaId: "e1" } })).toBe(1);
      expect(await saldo()).toEqual([10, 12]);
      expect(await vivas()).toHaveLength(2);
    } finally { await prisma.financeiroFechamento.delete({ where: { id: ato.id } }); }
  });

  it("clique duplo na Nova compra: uma compra só; quem chega depois sabe quem lançou e confirma se quer outra", async () => {
    const rs = await Promise.all([1, 2, 3, 4].map(() => chamar("pedidos-compra", "POST", corpo())));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    for (const r of rs.filter((x) => x.status === 409)) expect([r.json.repetida, /^Compra \S+ já registrada por Ana às \d\d:\d\d\.$/.test(r.json.erro)], r.json.erro).toEqual([true, true]);
    expect(await saldo()).toEqual([10, 12]);
    expect(await vivas()).toHaveLength(2);
    // Outro código ou outra quantidade é outra compra; igual, só com a confirmação
    expect((await chamar("pedidos-compra", "POST", corpo({ codigoReferencia: "REF-78" }))).status).toBe(201);
    expect((await chamar("pedidos-compra", "POST", { ...corpo(), confirmarRepetida: true })).status).toBe(201);
    expect((await saldo())[0]).toBe(30);
  });

  it("duas pessoas na mesma compra: diz quem mudou e o quê; só grava por cima com a confirmação", async () => {
    const p = await nova();
    expect((await editar(p, { codigoReferencia: "REF-80" })).status).toBe(200);
    const atrasada = { frete: 40, parcelas: [{ vencimento: VENC[0], valor: 140 }] };
    const antiga = await editar(p, atrasada);
    expect([antiga.status, antiga.json.mudou], JSON.stringify(antiga.json)).toEqual([409, true]);
    expect(antiga.json.erro).toMatch(/^Alterado por Ana às \d\d:\d\d\. .*REF-80/);
    expect((await vivas()).map((c: any) => Number(c.valorTotal))).toEqual([50, 70]);
    expect((await chamar("pedidos-compra/[id]", "PUT", { ...corpo(atrasada), versao: p.versao, gravarPorCima: true }, { id: p.id })).status).toBe(200);
    expect((await vivas()).map((c: any) => Number(c.valorTotal))).toEqual([140]);
    expect((await saldo())[0]).toBe(10);
  });

  it("serviço gera só o financeiro; Gerar financeiro desligado mexe só no estoque", async () => {
    await nova({ tipoCompra: "SERVICO", frete: 0, itens: [{ descricao: "Frete de retorno", quantidade: 1, unidade: "un", valorEstimado: 120 }] });
    expect(await prisma.movimentacaoEstoque.count()).toBe(0);
    expect(await vivas()).toHaveLength(2);
    await nova({ gerarFinanceiro: false, categoriaId: null, parcelas: [] });
    expect((await saldo())[0]).toBe(10);
    expect(await vivas()).toHaveLength(2);
  });

  it("recusa o que falta por campo, a categoria de receita e cadastro de outra empresa; nada é gravado", async () => {
    const r = await chamar("pedidos-compra", "POST", corpo({ fornecedorId: null, categoriaId: null }));
    expect(r.status).toBe(400);
    expect(r.json.campos).toMatchObject({ fornecedorId: expect.any(String), categoriaId: expect.any(String) });
    expect((await chamar("pedidos-compra", "POST", corpo({ categoriaId: "catR" }))).status).toBe(400);
    expect((await chamar("pedidos-compra", "POST", corpo({ fornecedorId: "f2" }))).status).toBe(400);
    expect((await chamar("pedidos-compra", "POST", corpo({ parcelas: [{ vencimento: VENC[0], valor: 100 }] }))).status).toBe(400);
    expect(await prisma.pedidoCompraInterno.count({ where: { empresaId: "e1" } })).toBe(0);
    expect((await saldo())[0]).toBe(0);
  });

  it("sem Compras › Gerenciar não lança; de outra empresa não vê nem altera", async () => {
    logar(montarPermissoes({ compras: ["visualizar"] }));
    expect((await chamar("pedidos-compra", "POST", corpo())).status).toBe(403);
    logar();
    const p = await nova();
    logar(permissoesTotais(), "uOutra", "e2");
    expect((await editar(p)).status).toBe(404);
    expect((await chamar("pedidos-compra/[id]/notas-disponiveis", "GET", undefined, { id: p.id })).status).toBe(404);
    expect((await chamar("pedidos-compra/[id]/anexos", "GET", undefined, { id: p.id })).status).toBe(404);
  });

  it("Repetir compra cria o pedido recorrente ligado à compra", async () => {
    const p = await nova({ repetir: { frequencia: "MENSAL", intervalo: 1, proximaEm: somarDias(HOJE, 30), fimEm: null } });
    expect(p.compra.recorrencia).toMatchObject({ nome: expect.any(String) });
  });

  it("Cancelada ao criar: fica na lista como cancelada, com o motivo, sem estoque nem contas (636)", async () => {
    const falta = await chamar("pedidos-compra", "POST", corpo({ movimento: "CANCELADA", fornecedorId: null }));
    expect(falta.status).toBe(400);
    expect(Object.keys(falta.json.campos).sort()).toEqual(["fornecedorId", "motivoCancelamento"]);
    expect((await chamar("pedidos-compra", "POST", corpo({ movimento: "CANCELADA", motivoCancelamento: "Sem estoque", categoriaId: "catX" }))).status).toBe(400);
    const p = await nova({ movimento: "CANCELADA", motivoCancelamento: "Sem estoque", repetir: { frequencia: "MENSAL", intervalo: 1, proximaEm: VENC[0] } });
    expect(p.status).toBe("CANCELADO");
    expect(p.compra.movimento).toBe("CANCELADA");
    expect(p.compra.recorrencia).toBeNull();
    expect(p.eventos.map((e: any) => [e.tipo, e.detalhe])).toContainEqual(["CANCELADO", "Sem estoque"]);
    expect(await contas()).toHaveLength(0);
    expect(await prisma.movimentacaoEstoque.count()).toBe(0);
  });

  it("a nota ligada na compra nova: conclui pela nota, sem lançar de novo; o que não cabe é recusado (641)", async () => {
    await prisma.notaCompra.deleteMany({ where: { empresaId: "e1" } });
    const base = { empresaId: "e1", fornecedorId: "f1", serie: "1", dataEmissao: new Date(`${ONTEM}T12:00:00Z`), valorTotal: 100, xml: "<x/>", emitenteNome: "Frigelar", emitenteCnpj: "1" };
    const item = { numeroItem: 1, codigoFornecedor: "A", descricaoFornecedor: "FILTRO SEC", unidade: "UN", quantidade: 10, valorUnitario: 9, valorTotal: 90, produtoId: "p1" };
    await prisma.notaCompra.create({ data: { ...base, id: "nl1", chaveAcesso: "3".repeat(44), numero: "20", status: "LANCADA", itens: { create: [item] } } });
    await prisma.notaCompra.create({ data: { ...base, id: "nl2", chaveAcesso: "4".repeat(44), numero: "21", itens: { create: [item] } } });
    const disponiveis = await chamar("compras/notas-disponiveis", "GET", undefined, {}, "?fornecedorId=f1");
    expect(disponiveis.json.map((n: any) => [n.id, n.itens])).toEqual([["nl1", [{ produtoId: "p1", descricao: "Filtro", quantidade: 10, unidade: "un", valorUnitario: 9 }]]]);
    // Não lançada; e a compra com mais do que veio na nota: nada é gravado
    expect((await chamar("pedidos-compra", "POST", corpo({ notaCompraId: "nl2" }))).status).toBe(400);
    const demais = await chamar("pedidos-compra", "POST", corpo({ notaCompraId: "nl1", itens: [{ produtoId: "p1", descricao: "Filtro", quantidade: 12, unidade: "un", valorEstimado: 9 }] }));
    expect([demais.status, demais.json.campos.notaCompraId]).toEqual([409, expect.stringContaining("não tem todos os itens")]);
    expect(await prisma.pedidoCompraInterno.count({ where: { empresaId: "e1" } })).toBe(0);
    const p = await nova({ notaCompraId: "nl1", categoriaId: null, parcelas: [] });
    expect(p.status).toBe("CONCLUIDO");
    expect(p.notas.map((n: any) => n.notaId)).toEqual(["nl1"]);
    expect(await contas()).toHaveLength(0);
    expect(await prisma.movimentacaoEstoque.count()).toBe(0);
    expect((await chamar("pedidos-compra", "POST", corpo({ notaCompraId: "nl1", codigoReferencia: "outra" }))).status).toBe(409);
    expect((await chamar("compras/notas-disponiveis", "GET", undefined, {}, "?fornecedorId=f1")).json).toEqual([]);
    logar(montarPermissoes({ compras: ["visualizar"] }));
    expect((await chamar("compras/notas-disponiveis", "GET", undefined, {}, "?fornecedorId=f1")).status).toBe(403);
    await prisma.notaCompra.deleteMany({ where: { empresaId: "e1" } });
  });

  it("vincular a nota na compra já lançada: só documenta, sem dobrar o estoque, as contas nem o relatório; desvincular e excluir soltam a nota (641)", async () => {
    await prisma.notaCompra.deleteMany({ where: { empresaId: "e1" } });
    const base = { empresaId: "e1", fornecedorId: "f1", serie: "1", dataEmissao: new Date(`${ONTEM}T12:00:00Z`), valorTotal: 120, xml: "<x/>", emitenteNome: "Frigelar", emitenteCnpj: "1" };
    const item = { numeroItem: 1, codigoFornecedor: "A", descricaoFornecedor: "FILTRO SEC", unidade: "UN", quantidade: 10, valorUnitario: 12, valorTotal: 120, produtoId: "p1" };
    await prisma.notaCompra.create({ data: { ...base, id: "nPor", chaveAcesso: "6".repeat(44), numero: "40", itens: { create: [item] } } });
    await prisma.notaCompra.create({ data: { ...base, id: "nSo", chaveAcesso: "7".repeat(44), numero: "41", itens: { create: [item] } } });
    const ver = async (id: string) => (await chamar("pedidos-compra/[id]", "GET", undefined, { id })).json;
    const vincular = (nota: string, pedidoId: string) => chamar("compras/notas/[id]/vinculos", "POST", { pedidoId }, { id: nota });
    const nota = (id: string) => prisma.notaCompra.findUniqueOrThrow({ where: { id }, include: { vinculosPedido: true } });
    const { comprasDaEmpresa } = await import("@/lib/financeiro/compras-relatorio-server");
    const relatorio = async () => (await comprasDaEmpresa("e1", { periodo: "todos" })).total;

    const p = await nova();
    expect([p.podeVincularNaLancada, await saldo(), (await vivas()).length]).toEqual([true, [10, 12], 2]);
    const antes = await relatorio();
    const lista = await chamar("pedidos-compra/[id]/notas-disponiveis", "GET", undefined, { id: p.id });
    expect(lista.json.map((n: any) => [n.id, n.sozinha]).sort()).toEqual([["nPor", false], ["nSo", false]]);
    // Por lançar: vira lançada pela compra
    const r = await vincular("nPor", p.id);
    expect([r.status, r.json.criados, r.json.desfeita], JSON.stringify(r.json)).toEqual([201, 1, false]);
    expect(await nota("nPor")).toMatchObject({ status: "LANCADA", lancadaPelaCompra: true, pedidoCompraId: p.id, vinculosPedido: [] });
    expect([await saldo(), (await vivas()).length, await relatorio()]).toEqual([[10, 12], 2, antes]);
    const com = await ver(p.id);
    expect(com).toMatchObject({ status: "CONCLUIDO", podeVincularNaLancada: false, compra: { podeAlterar: true, total: p.compra.total, resumo: p.compra.resumo } });
    expect(com.notas).toMatchObject([{ notaId: "nPor", soDocumenta: true, itens: [] }]);
    // De novo não duplica; a segunda nota, a de outra compra e a devolução pela nota são recusadas
    expect([(await vincular("nPor", p.id)).json.criados, (await vincular("nSo", p.id)).status]).toEqual([0, 409]);
    const outra = await nova({ codigoReferencia: "OUTRA" });
    expect((await vincular("nPor", outra.id)).json.erro).toContain(`já está na compra ${p.numero}`);
    // Na compra em aberto do mesmo fornecedor, ela não aparece para escolher
    const { notasDisponiveis } = await import("@/lib/compras/notas-disponiveis-server");
    expect((await notasDisponiveis("e1", "f1")).map((n) => n.id)).not.toContain("nPor");
    const { devolverNota } = await import("@/lib/compras/devolucao-nota-server");
    await expect(devolverNota({ empresaId: "e1", usuarioId: "uAdm", notaId: "nPor", corpo: { itens: [{ itemId: "p1", quantidade: 1 }] } as any })).rejects.toThrow(/Use Devolver na compra/);

    // Já lançada sozinha: a entrada e a conta dela saem, e ficam só as da compra
    const lancar = await chamar("compras/notas/[id]/lancar", "POST", {}, { id: "nSo" });
    expect(lancar.status, JSON.stringify(lancar.json)).toBe(201);
    expect([(await saldo())[0], (await vivas()).length]).toEqual([30, 5]);
    expect((await chamar("pedidos-compra/[id]/notas-disponiveis", "GET", undefined, { id: outra.id })).json).toMatchObject([{ id: "nSo", sozinha: true }]);
    // Com pagamento na conta dela, recusa e nada muda
    const dela = await prisma.contaPagar.findFirstOrThrow({ where: { notaCompraId: "nSo" } });
    await prisma.contaPagar.update({ where: { id: dela.id }, data: { valorPago: 10, status: "PAGO_PARCIAL" } });
    expect((await vincular("nSo", outra.id)).json.erro).toContain("tem pagamento");
    expect([(await saldo())[0], (await vivas()).length]).toEqual([30, 5]);
    await prisma.contaPagar.update({ where: { id: dela.id }, data: { valorPago: 0, status: "PENDENTE" } });
    const so = await vincular("nSo", outra.id);
    expect([so.status, so.json.desfeita], JSON.stringify(so.json)).toEqual([201, true]);
    expect([(await saldo())[0], (await vivas()).length]).toEqual([20, 4]);

    // Editar o valor refaz a compra e a nota continua; desvincular devolve a nota para lançar, sem mexer na compra
    const ed = await editar(com, { frete: 0, parcelas: [{ vencimento: VENC[0], valor: 100 }] });
    expect([ed.status, ed.json.notas.length], JSON.stringify(ed.json)).toEqual([200, 1]);
    expect((await chamar("compras/notas/[id]/vinculos", "DELETE", undefined, { id: "nPor" }, `?pedidoId=${p.id}`)).status).toBe(200);
    expect(await nota("nPor")).toMatchObject({ status: "CONCILIADA", lancadaPelaCompra: false, lancadaEm: null, pedidoCompraId: null });
    expect([(await saldo())[0], (await vivas()).length, (await ver(p.id)).status]).toEqual([20, 3, "CONCLUIDO"]);
    // Excluir a compra leva a entrada e as contas dela, e solta a nota
    const { excluirRegistro } = await import("@/lib/exclusao/servidor");
    expect(await excluirRegistro("pedido-compra", outra.id, { id: "uAdm", empresaId: "e1", permissoes: permissoesTotais() } as any)).toMatchObject({ ok: true });
    expect([(await saldo())[0], (await vivas()).length]).toEqual([10, 1]);
    expect(await nota("nSo")).toMatchObject({ status: "CONCILIADA", lancadaPelaCompra: false, pedidoCompraId: null });
    logar(montarPermissoes({ compras: ["visualizar"] }));
    expect((await vincular("nSo", p.id)).status).toBe(403);
    await prisma.notaCompra.deleteMany({ where: { empresaId: "e1" } });
  });

  it("o padrão do fornecedor vem para a tela; a nota lançada dele aparece para vincular", async () => {
    await prisma.fornecedor.update({ where: { id: "f1" }, data: { categoriaPadraoId: "catD", centroCustoPadraoId: "cc1" } });
    expect((await chamar("compras/padrao-fornecedor", "GET", undefined, {}, "?fornecedorId=f1")).json).toEqual({ categoriaId: "catD", centroCustoId: "cc1" });
    expect((await chamar("compras/padrao-fornecedor", "GET", undefined, {}, "?fornecedorId=f2")).json).toEqual({ categoriaId: null, centroCustoId: null });
    const nota = { empresaId: "e1", fornecedorId: "f1", serie: "1", dataEmissao: new Date(`${ONTEM}T12:00:00Z`), valorTotal: 99, xml: "<x/>", emitenteNome: "Frigelar", emitenteCnpj: "1" };
    await prisma.notaCompra.createMany({ data: [{ ...nota, id: "n1", chaveAcesso: "1".repeat(44), numero: "10", status: "LANCADA" }, { ...nota, id: "n2", chaveAcesso: "2".repeat(44), numero: "11" }] });
    const p = await nova({ movimento: "PEDIDO", prazoNecessario: somarDias(HOJE, 5), dataRecebimento: null, horaRecebimento: null });
    expect((await chamar("pedidos-compra/[id]/notas-disponiveis", "GET", undefined, { id: p.id })).json.map((n: any) => n.numero)).toEqual(["10"]);
  });

  it("Receber com data, forma, conta, categoria e parcelas próprias; sem financeiro, nenhuma conta", async () => {
    const p = await nova({ movimento: "PEDIDO", prazoNecessario: somarDias(HOJE, 5), dataRecebimento: null, horaRecebimento: null });
    const receber = (extra: Record<string, unknown>) => chamar("pedidos-compra/[id]/recebimentos", "POST", { itens: [{ pedidoItemId: p.itens[0].id, quantidade: 5, valorUnitario: 10 }], data: ONTEM, hora: "08:00", ...extra }, { id: p.id });
    const a = await receber({ gerarFinanceiro: true, planoParcelas: [{ vencimento: VENC[0], valor: 20 }, { vencimento: VENC[1], valor: 30 }], formaPagamento: "BOLETO", contaBancariaId: "cb2", categoriaId: "catD", centroCustoId: null });
    expect(a.status, JSON.stringify(a.json)).toBeLessThan(300);
    expect((await vivas()).map((c: any) => [Number(c.valorTotal), c.formaPagamento, c.contaBancariaId, c.categoriaId])).toEqual([[20, "BOLETO", "cb2", "catD"], [30, "BOLETO", "cb2", "catD"]]);
    // Falta metade dos itens (R$ 50) e o frete inteiro (R$ 20), que este recebimento não levou: 50 recebido + 70 previsto = 120
    const { previsoesDeCompra } = await import("@/lib/compras/previsao-server");
    expect((await previsoesDeCompra("e1", null, prisma)).reduce((t: number, x: any) => t + x.valor, 0)).toBe(70);
    // O detalhe do pedido mostra as mesmas parcelas e o mesmo total
    const { carregarPedido, compraDoPedido } = await import("@/lib/compras/pedido-server");
    const c = compraDoPedido((await carregarPedido(p.id, "e1"))!, { id: "uAdm", permissoes: {}, role: "ADMIN" } as any);
    expect(c.previstas!.reduce((t, x) => t + x.valor, 0)).toBe(70);
    expect([c.resumo!.total, c.total, c.faltaCustos!.frete]).toEqual([120, 120, 20]);
    // A segunda metade é igual à primeira: pergunta antes, e só entra com a confirmação
    expect((await receber({ gerarFinanceiro: false })).json.repetida).toBe(true);
    const b = await receber({ gerarFinanceiro: false, confirmarRepetida: true });
    expect(b.status, JSON.stringify(b.json)).toBeLessThan(300);
    expect(await vivas()).toHaveLength(2);
    expect((await saldo())[0]).toBe(10);
  });

  it("o segundo recebimento já vem com a categoria e o centro escolhidos no primeiro; a do pedido não muda", async () => {
    const receber = (id: string, item: string, extra: object) => chamar("pedidos-compra/[id]/recebimentos", "POST",
      { itens: [{ pedidoItemId: item, quantidade: 4, valorUnitario: 10 }], data: HOJE, primeiroVencimento: VENC[0], ...extra }, { id });
    const classificacao = async (id: string) => { const c = (await chamar("pedidos-compra/[id]", "GET", undefined, { id })).json.compra; return [c.categoria?.id ?? null, c.centroCusto?.id ?? null]; };
    const p = await nova({ movimento: "PEDIDO", prazoNecessario: somarDias(HOJE, 5), dataRecebimento: null, horaRecebimento: null });
    await prisma.pedidoCompraInterno.update({ where: { id: p.id }, data: { categoriaId: null, centroCustoId: null } }); // o pedido da OS nasce sem elas
    expect(await classificacao(p.id)).toEqual([null, null]);
    expect((await receber(p.id, p.itens[0].id, { categoriaId: "catD", centroCustoId: "cc1" })).status).toBeLessThan(300);
    expect(await classificacao(p.id)).toEqual(["catD", "cc1"]);
    expect((await receber(p.id, p.itens[0].id, { itens: [{ pedidoItemId: p.itens[0].id, quantidade: 3, valorUnitario: 10 }] })).status).toBeLessThan(300);
    expect((await vivas()).map((c: any) => [c.categoriaId, c.centroCustoId])).toEqual([["catD", "cc1"], ["catD", "cc1"]]);

    await prisma.categoriaFinanceira.upsert({ where: { id: "catF" }, update: {}, create: { id: "catF", empresaId: "e1", nome: "Ferramentas", tipo: "DESPESA" } });
    const q = await nova({ movimento: "PEDIDO", codigoReferencia: "REF-78", itens: [{ produtoId: "p1", descricao: "Filtro", quantidade: 9, unidade: "un", valorEstimado: 10 }], parcelas: [{ vencimento: VENC[0], valor: 110 }], prazoNecessario: somarDias(HOJE, 5), dataRecebimento: null, horaRecebimento: null });
    expect((await receber(q.id, q.itens[0].id, { categoriaId: "catF" })).status).toBeLessThan(300);
    expect(await classificacao(q.id)).toEqual(["catD", "cc1"]);
  });

  it("serviço de terceiro pedido pela OS: recebe sem produto e vira conta a pagar; como produto, não recebe", async () => {
    await prisma.cliente.upsert({ where: { id: "cOs" }, update: {}, create: { id: "cOs", empresaId: "e1", nome: "Clínica Exemplo", cpfCnpj: "" } });
    await prisma.ordemServico.upsert({ where: { id: "osP" }, update: {}, create: { id: "osP", empresaId: "e1", numero: "OS-P", clienteId: "cOs", criadoPorId: "uAdm", descricao: "x" } });
    const itens = [{ id: null as string | null, produtoId: null, descricao: "Instalação pelo parceiro", quantidade: 1, unidade: "sv", valorEstimado: 900 }];
    const receber = async (p: any) => chamar("pedidos-compra/[id]/recebimentos", "POST", { itens: [{ pedidoItemId: p.itens[0].id, quantidade: 1, valorUnitario: 900 }], data: HOJE, primeiroVencimento: VENC[0], categoriaId: "catD" }, { id: p.id });
    const antes = (await vivas()).length;
    // O pedido de antes, sem dizer o tipo, é de produto: não recebe o que não tem produto. Trocado para serviço, recebe
    const velho = (await chamar("pedidos-compra", "POST", { ordemServicoId: "osP", fornecedorId: "f1", itens })).json;
    expect((await receber(velho)).status).toBe(400);
    const editado = await chamar("pedidos-compra/[id]", "PUT", { fornecedorId: "f1", tipoCompra: "SERVICO", itens: [{ ...itens[0], id: velho.itens[0].id }] }, { id: velho.id });
    expect(editado.json.compra.tipoCompra).toBe("SERVICO");
    expect(editado.json.mudancas.join()).toContain("Compra de serviços");
    expect((await receber(editado.json)).status).toBeLessThan(300);
    // Já nasce como serviço
    const novo = (await chamar("pedidos-compra", "POST", { ordemServicoId: "osP", fornecedorId: "f1", tipoCompra: "SERVICO", itens })).json;
    const r = await receber(novo);
    expect(r.json).toMatchObject({ status: "CONCLUIDO", valorTotal: 900, entradas: [] });
    expect((await vivas()).length).toBe(antes + 2);
    // A edição sem o tipo não muda o que estava escolhido
    const solto = (await chamar("pedidos-compra", "POST", { ordemServicoId: "osP", fornecedorId: "f1", tipoCompra: "SERVICO", itens })).json;
    expect((await chamar("pedidos-compra/[id]", "PUT", { fornecedorId: "f1", itens: [{ ...itens[0], id: solto.itens[0].id }] }, { id: solto.id })).json.compra.tipoCompra).toBe("SERVICO");
  });

  it("veio a mais: entra o que chegou, o pedido sobe junto e o histórico diz; se a tela não mostrou a sobra, recusa", async () => {
    const p = await nova({ movimento: "PEDIDO", prazoNecessario: somarDias(HOJE, 5), dataRecebimento: null, horaRecebimento: null });
    const receber = (quantidade: number, extra: object = {}) => chamar("pedidos-compra/[id]/recebimentos", "POST",
      { itens: [{ pedidoItemId: p.itens[0].id, quantidade, valorUnitario: 10, ...extra }], data: HOJE, primeiroVencimento: VENC[0] }, { id: p.id });
    expect((await receber(4)).status).toBeLessThan(300);
    // Faltam 6. Quem abriu a tela antes ainda via 10 e digitou 10 (sem sobra na tela dele), ou via 1 a mais
    expect(await receber(10)).toMatchObject({ status: 400, json: { erro: expect.stringMatching(/falta receber 6 un; informado 10\.$/) } });
    expect((await receber(10, { aMais: 1 })).status).toBe(400);
    expect((await saldo())[0]).toBe(4);
    const r = await receber(7, { aMais: 1 });
    expect(r.json).toMatchObject({ status: "CONCLUIDO", valorTotal: 70 });
    expect((await saldo())[0]).toBe(11);
    const depois = await prisma.pedidoCompraInterno.findUnique({ where: { id: p.id }, include: { itens: true, eventos: { orderBy: { criadoEm: "asc" } } } });
    expect(Number(depois.itens[0].quantidade)).toBe(11);
    expect(depois.eventos.at(-1).detalhe).toContain("7 un (veio a mais: o pedido passou de 10 para 11)");
    expect((await vivas()).reduce((t: number, c: any) => t + Number(c.valorTotal), 0)).toBe(110);
  });
});

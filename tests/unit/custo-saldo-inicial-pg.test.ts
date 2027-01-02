/**
 * O custo que a planilha de saldo dá ao produto sem custo fica marcado como "Saldo inicial", com quem importou e quando,
 * no histórico e na prévia. Quem já tem custo médio não muda. Desfazer a importação tira o custo e a marca; a quantidade
 * fica. Pelas rotas reais, num PostgreSQL real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { rotuloSituacao, situacaoDoLote } from "@/lib/importacao/lotes-regras";
import { textoSaldoInicial } from "@/lib/estoque/regras";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_custo_inicial_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (id = "u1", nome = "Zé", empresaId = "e1", permissoes: unknown = permissoesTotais()) => {
  sessao.atual = { user: { id, name: nome, email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes } };
};
const CAB = ["produto", "quantidade", "custo_unitario"];
async function importar(etapa: "previa" | "confirmar", linhas: string[][]) {
  const fd = new FormData();
  fd.append("arquivo", new File([gerarCsv([CAB, ...linhas])], "saldo.csv", { type: "text/csv" }));
  fd.append("etapa", etapa);
  const { POST } = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await POST(new NextRequest("http://localhost/api/importacao/estoque", { method: "POST", body: fd }), { params: Promise.resolve({ entidade: "estoque" }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const doLote = (id: string) => ({ params: Promise.resolve({ id }) });
async function previaDesfazer(id: string) {
  const { GET } = await import("@/app/api/importacao/lotes/[id]/route");
  const r: Response = await GET(new Request("http://localhost/x"), doLote(id));
  return { status: r.status, json: (await r.json()) as any };
}
async function desfazer(id: string) {
  const { POST } = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
  const r: Response = await POST(new Request("http://localhost/x", { method: "POST" }), doLote(id));
  return { status: r.status, json: (await r.json()) as any };
}

it("o texto do histórico: o valor só para quem vê custo; quem saiu da empresa não vira 'null'", () => {
  const m = { custoUnitario: 87.5, usuario: "Zé", quando: "31/12/2026, 10:20" };
  expect(textoSaldoInicial(m, true).replace(/\s/g, " ")).toBe("Custo médio de R$ 87,50, importado por Zé em 31/12/2026, 10:20.");
  expect(textoSaldoInicial({ ...m, usuario: null }, false)).toBe("Custo médio, importado em 31/12/2026, 10:20.");
});

describe.skipIf(!URL_PG)("custo de saldo inicial (PostgreSQL real)", () => {
  let prisma: any, mover: any, custosMedios: any, extratoProduto: any;
  const ids: Record<string, string> = { gas: "p-gas", fita: "p-fita", tubo: "p-tubo" };
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ movimentar: mover, extratoProduto } = await import("@/lib/estoque/servidor"));
    ({ custosMedios } = await import("@/lib/estoque/custo"));
    await import("@/app/api/importacao/[entidade]/route");
    await import("@/app/api/importacao/lotes/[id]/desfazer/route");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  /** Gás e Tubo contados pelo celular, sem custo; Fita comprada a R$ 4,00 */
  beforeEach(async () => {
    for (const m of ["comissaoLancamento", "comissao", "comissaoRegra", "orcamento", "pedidoCompraInterno", "projeto", "cliente", "importacaoLoteItem", "importacaoLote", "movimentacaoEstoque", "produto", "usuario", "empresa"]) await prisma[m].deleteMany({});
    for (const [e, u, nome] of [["e1", "u1", "Zé"], ["e2", "u9", "Outra"]]) {
      await prisma.empresa.create({ data: { id: e, nome: e, cnpj: `1234567800019${e[1]}`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: u, empresaId: e, nome, email: `${u}@x.com`, senha: "x" } });
    }
    await prisma.produto.createMany({ data: [["p-gas", "Gás R-410A"], ["p-fita", "Fita"], ["p-tubo", "Tubo"]].map(([id, nome]) => ({ id, nome, empresaId: "e1", unidade: "un" })) });
    await mover({ empresaId: "e1", produtoId: ids.gas, operacao: "DIFERENCA_CONTAGEM", valor: 32.5, usuarioId: "u1", refId: "contagem1" });
    await mover({ empresaId: "e1", produtoId: ids.tubo, operacao: "DIFERENCA_CONTAGEM", valor: 8, usuarioId: "u1", refId: "contagem1" });
    await mover({ empresaId: "e1", produtoId: ids.fita, operacao: "ENTRADA", valor: 10, custoUnitario: 4, usuarioId: "u1" });
    logar();
  });
  const custos = async () => { const m = await custosMedios("e1", Object.values(ids)); return Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, m.get(id) ?? null])); };
  const saldos = async () => Object.fromEntries((await prisma.produto.findMany({ where: { empresaId: "e1" } })).map((p: any) => [p.id.slice(2), Number(p.saldo)]));
  const marcas = () => prisma.movimentacaoEstoque.count({ where: { refId: { startsWith: "saldo-inicial:" } } });
  const linhas = (r: any) => r.json.analise.linhas.map((l: any) => [l.muda ?? null, ...(l.avisos ?? [])]);
  const PLANILHA = [["Gás R-410A", "32,5", "87,50"], ["Tubo", "10", "6,00"], ["Fita", "10", "9,00"]];

  it("a prévia diz que o custo entra como Saldo inicial e em nome de quem; o histórico mostra a origem, quem e quando", async () => {
    const p = await importar("previa", PLANILHA);
    expect(p.json.analise.nota).toBe("2 custos entram como Saldo inicial, com o nome de Zé e a data e a hora da importação.");
    expect(linhas(p)).toEqual([
      ["Saldo inicial: custo médio de R$ 87,50. A quantidade não muda."],
      ["Saldo inicial: custo médio de R$ 6,00.", "Este produto já tem movimentações: entra só a diferença (+2)."],
      [null, "O saldo já é 10: nada a lançar.", "O produto já tem custo médio, e ele não muda."],
    ]);
    expect(await marcas()).toBe(0);

    const antes = Date.now();
    const r = (await importar("confirmar", PLANILHA)).json;
    expect(r).toMatchObject({ atualizados: 2, custosIniciais: 2 });
    expect(r.observacoes).toContain("2 custos entraram como Saldo inicial.");
    expect(await custos()).toEqual({ gas: 87.5, fita: 4, tubo: 6 });
    expect(await saldos()).toEqual({ gas: 32.5, fita: 10, tubo: 10 });

    const doGas = await extratoProduto("e1", ids.gas, {});
    expect(doGas.movimentacoes.map((m: any) => [m.tipo, m.origem, m.quantidade, m.custoUnitario, m.usuario])).toEqual([["AJUSTE", "SALDO_INICIAL", 0, 87.5, "Zé"], ["AJUSTE", "INVENTARIO", 32.5, null, "Zé"]]);
    expect(Math.abs(doGas.movimentacoes[0].data.getTime() - antes)).toBeLessThan(30_000);
    expect(doGas.movimentacoes[0].refId).toBe(`saldo-inicial:${r.loteId}`);
    const doTubo = await extratoProduto("e1", ids.tubo, {});
    expect(doTubo.movimentacoes.map((m: any) => [m.tipo, m.origem, m.quantidade, m.custoUnitario])).toEqual([["ENTRADA", "SALDO_INICIAL", 2, 6], ["AJUSTE", "INVENTARIO", 8, null]]);
    // O filtro de origem separa os três
    const porOrigem = async (origem: string) => (await extratoProduto("e1", ids.gas, { origem })).total;
    expect([await porOrigem("SALDO_INICIAL"), await porOrigem("INVENTARIO"), await porOrigem("AJUSTE")]).toEqual([1, 1, 0]);
  });

  it("o custo importado não é movimentação manual: não aparece nem se edita ali (sai pelo desfazer)", async () => {
    await importar("confirmar", PLANILHA);
    const { listarManuais, manualParaEditar } = await import("@/lib/estoque/movimentacoes-lista-server");
    const l = await listarManuais("e1", { periodo: "todos" }, { comCusto: true });
    expect(l.linhas.map((x: any) => x.produto)).toEqual(["Fita"]);
    const m = await prisma.movimentacaoEstoque.findFirst({ where: { produtoId: ids.gas, quantidade: 0 } });
    expect(await manualParaEditar("e1", `mov_${m.id}`)).toBeNull();
  });

  it("quem já tem custo médio não muda: com o saldo igual, menor ou maior", async () => {
    for (const q of ["10", "7", "25"]) {
      const r = await importar("confirmar", [["Fita", q, "9,00"]]);
      expect([q, r.status, r.json.custosIniciais, (await custos()).fita, (await saldos()).fita]).toEqual([q, 200, undefined, 4, Number(q)]);
    }
    expect(await marcas()).toBe(0);
    // E a segunda planilha não troca o custo da primeira; a prévia diz de quem ele é
    await importar("confirmar", [["Gás R-410A", "32,5", "87,50"]]);
    logar("u1", "Outro nome na sessão");
    const p = await importar("previa", [["Gás R-410A", "40", "99,00"]]);
    expect(linhas(p)[0][0]).toBeNull();
    expect(linhas(p)[0][2]).toMatch(/^O custo médio não muda: é o Saldo inicial importado por Zé em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}\.$/);
    expect(p.json.analise.nota).toBeUndefined();
    await importar("confirmar", [["Gás R-410A", "40", "99,00"]]);
    expect([(await custos()).gas, (await saldos()).gas]).toEqual([87.5, 40]);
  });

  it("custo zero não entra, e o verdadeiro entra depois", async () => {
    const p = await importar("previa", [["Gás R-410A", "32,5", "0,00"]]);
    expect(linhas(p)).toEqual([[null, "O saldo já é 32,5: nada a lançar.", "Custo zero não entra."]]);
    await importar("confirmar", [["Gás R-410A", "33", "0,00"]]);
    expect([(await custos()).gas, await marcas()]).toEqual([null, 0]);
    await importar("confirmar", [["Gás R-410A", "33", "87,50"]]);
    expect((await custos()).gas).toBe(87.5);
  });

  it("desfazer tira o custo e a marca, e a quantidade fica; o certo entra de novo", async () => {
    const { loteId } = (await importar("confirmar", PLANILHA)).json;
    const { listarLotes } = await import("@/lib/importacao/lotes");
    expect(situacaoDoLote((await listarLotes("e1"))[0])).toBe("ativo");
    const p = (await previaDesfazer(loteId)).json;
    expect(p.apagar.map((i: any) => [i.rotulo, i.linha])).toEqual([["Gás R-410A", 2], ["Tubo", 3]]);
    expect(p.ficam).toEqual([]);
    expect(p.nota).toMatch(/tira o custo que entrou como Saldo inicial\. A quantidade fica/);

    expect((await desfazer(loteId)).json).toMatchObject({ ok: true, apagados: 2, restantes: 0 });
    expect(await custos()).toEqual({ gas: null, fita: 4, tubo: null });
    expect(await saldos()).toEqual({ gas: 32.5, fita: 10, tubo: 10 });
    expect(await marcas()).toBe(0);
    const doTubo = await extratoProduto("e1", ids.tubo, {});
    expect(doTubo.movimentacoes.map((m: any) => [m.tipo, m.origem, m.quantidade, m.custoUnitario])).toEqual([["ENTRADA", "INVENTARIO", 2, null], ["AJUSTE", "INVENTARIO", 8, null]]);
    expect(doTubo.movimentacoes[0].observacao).toBe("Quantidade da planilha de saldos (custo desfeito)");
    expect(doTubo.somaRazao).toBe(10);
    const [lote] = await listarLotes("e1");
    expect([situacaoDoLote(lote), rotuloSituacao(lote), lote.apagados, lote.desfeitoPor]).toEqual(["desfeito", "Custo desfeito", 2, "Zé"]);
    // De novo: não há o que tirar
    expect((await desfazer(loteId)).json).toMatchObject({ apagados: 0 });

    await importar("confirmar", [["Gás R-410A", "32,5", "90,00"], ["Tubo", "10", "7,00"]]);
    expect(await custos()).toEqual({ gas: 90, fita: 4, tubo: 7 });
  });

  it("desfazer depois de uma compra: sai só o custo da planilha, e a compra fica", async () => {
    const { loteId } = (await importar("confirmar", PLANILHA)).json;
    await mover({ empresaId: "e1", produtoId: ids.tubo, operacao: "ENTRADA", valor: 10, custoUnitario: 8, usuarioId: "u1", refId: "nota1" });
    expect((await custos()).tubo).toBe(7); // (10 × 6 + 10 × 8) ÷ 20
    await desfazer(loteId);
    expect(await custos()).toEqual({ gas: null, fita: 4, tubo: 8 });
    expect(await saldos()).toEqual({ gas: 32.5, fita: 10, tubo: 20 });
  });

  it("duas confirmações ao mesmo tempo dão um custo só; dois desfazer, também", async () => {
    const rs = await Promise.all([importar("confirmar", PLANILHA), importar("confirmar", PLANILHA)]);
    expect(rs.map((r) => r.json.custosIniciais ?? 0).sort()).toEqual([0, 2]);
    expect([await marcas(), (await saldos()).tubo]).toEqual([2, 10]);
    const { loteId } = rs.find((r) => r.json.custosIniciais)!.json;
    const ds = await Promise.all([desfazer(loteId), desfazer(loteId)]);
    expect(ds.map((d) => d.json.apagados).sort()).toEqual([0, 2]);
    expect([await custos(), await saldos()]).toEqual([{ gas: null, fita: 4, tubo: null }, { gas: 32.5, fita: 10, tubo: 10 }]);
  });

  it("quem não lança estoque não tira o custo; outra empresa não vê o lote", async () => {
    const { loteId } = (await importar("confirmar", PLANILHA)).json;
    logar("u1", "Zé", "e1", montarPermissoes({ configuracoes: ["gerenciar"], estoque: ["visualizar"] }));
    expect((await previaDesfazer(loteId)).json.ficam.map((i: any) => i.motivos)).toEqual([["você não tem permissão para lançar estoque"], ["você não tem permissão para lançar estoque"]]);
    expect((await desfazer(loteId)).json.apagados).toBe(0);
    logar("u9", "Outra", "e2");
    expect((await desfazer(loteId)).status).toBe(404);
    expect(await custos()).toEqual({ gas: 87.5, fita: 4, tubo: 6 });
  });

  it("o custo da planilha vale na comissão por lucro da peça e no comprometido da obra; com compra, entra na média", async () => {
    const { gerarComissoesDoOrcamento } = await import("@/lib/comissoes/servidor");
    const { orcadoRealizadoDasObras } = await import("@/lib/projetos/orcado-realizado-server");
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" } });
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "TODOS", papel: "VENDEDOR", sobreTipo: "PECAS", base: "PERC_LUCRO", valor: 10 } });
    const obra = await prisma.projeto.create({ data: { empresaId: "e1", numero: "OBR-1", titulo: "Obra (fictícia)", clienteId: "c1" } });
    const pecas = [["p-gas", "Gás R-410A", 2, 150], ["p-tubo", "Tubo", 1, 26], ["p-fita", "Fita", 1, 14]] as const;
    let n = 0;
    /** Vende 2 de gás a 150,00, 1 de tubo a 26,00 e 1 de fita a 14,00, e devolve a comissão de cada peça */
    const vender = async () => {
      const o = await prisma.orcamento.create({ data: {
        empresaId: "e1", codigo: `ORC-${++n}`, nome: "Peças", clienteId: "c1", criadoPorId: "u1", vendedorId: "u1", status: "APROVADO", tipo: "COMUM", tokenPublico: `tok-${n}`, totalProdutos: 340, totalGeral: 340,
        produtos: { create: pecas.map(([produtoId, descricao, quantidade, valorUnitario], ordem) => ({ produtoId, descricao, quantidade, valorUnitario, valorTotal: quantidade * valorUnitario, ordem })) },
      } });
      await gerarComissoesDoOrcamento("e1", o.id);
      return Object.fromEntries((await prisma.comissao.findMany({ where: { orcamentoId: o.id } })).map((c: any) => [c.descricao, Number(c.valor)]));
    };
    // Sem custo nenhum, o gás e o tubo não têm lucro conhecido (sem comissão); a fita, (14 - 4) x 10% = 1,00
    expect(await vender()).toEqual({ Fita: 1 });
    // Gás com o saldo igual (só o custo entra) e Tubo de 8 para 10 (a quantidade também sobe): (300 - 175) x 10% = 12,50 e (26 - 6) x 10% = 2,00
    const { loteId } = (await importar("confirmar", PLANILHA)).json;
    expect(await vender()).toEqual({ "Gás R-410A": 12.5, Tubo: 2, Fita: 1 });
    // O pedido da obra sem valor: 3 de gás x 87,50 = 262,50
    await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: "PCI-1", projetoId: obra.id, solicitanteId: "u1", status: "COTANDO", itens: { create: [{ produtoId: "p-gas", descricao: "Gás", quantidade: 3, unidade: "un" }] } } });
    const comprometido = async () => (await orcadoRealizadoDasObras("e1", [obra.id], true)).get(obra.id)!.comparacao.total.comprometido;
    expect(await comprometido()).toBe(262.5);
    // Comprou 1 de gás a 100,00: a média vai a (32,5 x 87,50 + 100) ÷ 33,5 = 87,8731: (300 - 175,75) x 10% = 12,43 e 3 x 87,8731 = 263,62
    await mover({ empresaId: "e1", produtoId: ids.gas, operacao: "ENTRADA", valor: 1, custoUnitario: 100, usuarioId: "u1", origem: "COMPRA" });
    expect([(await vender())["Gás R-410A"], await comprometido()]).toEqual([12.43, 263.62]);
    // Desfeita a importação, o tubo volta a não ter custo; as comissões já geradas não mudam
    await desfazer(loteId);
    expect(await vender()).toEqual({ "Gás R-410A": 10, Fita: 1 });
    expect((await prisma.comissao.findMany({ where: { orcamento: { codigo: "ORC-2" } } })).reduce((t: number, c: any) => t + Number(c.valor), 0)).toBe(15.5);
  });
});

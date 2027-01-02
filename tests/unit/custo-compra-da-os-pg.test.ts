import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { chaveHojeBR } from "@/lib/fuso";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_cosd_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (o) => ({ ...(await o<typeof import("next/navigation")>()), useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/email", async (o) => ({ ...(await o<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
const esc = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
const tec = () => { sessao.atual = { user: { id: "uT", name: "João", email: "j@x.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
async function api(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, q = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x" + q, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { s: res.status, j: await res.json().catch(() => null) as any };
}
const L = (...a: unknown[]) => console.log("##", ...a.map((x) => typeof x === "string" ? x : JSON.stringify(x)));
// Hoje em Brasília: depois das 21h o dia do UTC já é o seguinte, e o recebimento recusa data futura
const hojeIso = chaveHojeBR();
const PERIODO = { de: "2026-12-01", ate: "2027-12-31" };
describe.skipIf(!URL_PG)("A compra direta para a OS entra no custo dela (PostgreSQL real)", () => {
  let prisma: any, N: typeof import("@/lib/compras/notas"), M: typeof import("@/lib/financeiro/margem-server"), dv: (s: string) => unknown;
  let seq = 6000;
  const nf = async (itens: { cod: string; desc: string; un: string; q: number; v: number }[], frete = 0) => {
    const n = ++seq, base = `352701334445550001625500100${String(n).padStart(7, "0")}1${String(n).padStart(8, "0")}`, chave = base + dv(base);
    const prod = itens.reduce((s, i) => s + i.q * i.v, 0), tot = (prod + frete).toFixed(2);
    return { n, chave, xml: `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00"><ide><cUF>35</cUF><cNF>1</cNF><natOp>VENDA</natOp><mod>55</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>${new Date().toISOString().slice(0, 19)}-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb><finNFe>1</finNFe></ide><emit><CNPJ>33444555000162</CNPJ><xNome>REFRIGAS LTDA</xNome><IE>110042490999</IE><CRT>3</CRT></emit><dest><CNPJ>12345678000190</CNPJ><xNome>CLIMA</xNome></dest>${itens.map((i, k) => `<det nItem="${k + 1}"><prod><cProd>${i.cod}</cProd><cEAN>SEM GTIN</cEAN><xProd>${i.desc}</xProd><NCM>74111010</NCM><CFOP>5102</CFOP><uCom>${i.un}</uCom><qCom>${i.q}</qCom><vUnCom>${i.v}</vUnCom><vProd>${(i.q * i.v).toFixed(2)}</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>${i.un}</uTrib><qTrib>${i.q}</qTrib><vUnTrib>${i.v}</vUnTrib>${frete ? `<vFrete>${(frete * i.q * i.v / prod).toFixed(2)}</vFrete>` : ""}<indTot>1</indTot></prod><imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST></ICMS00></ICMS></imposto></det>`).join("")}<total><ICMSTot><vProd>${prod.toFixed(2)}</vProd><vFrete>${frete.toFixed(2)}</vFrete><vDesc>0.00</vDesc><vOutro>0.00</vOutro><vNF>${tot}</vNF></ICMSTot></total><transp><modFrete>0</modFrete></transp><cobr><dup><nDup>001</nDup><dVenc>2027-02-05</dVenc><vDup>${tot}</vDup></dup></cobr><pag><detPag><tPag>15</tPag><vPag>${tot}</vPag></detPag></pag></infNFe></NFe><protNFe versao="4.00"><infProt><chNFe>${chave}</chNFe><nProt>1</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>` };
  };
  const lancar = async (itens: Parameters<typeof nf>[0], prods: { produtoId: string; fator?: number }[], o: any = {}) => {
    const x = await nf(itens, o.frete);
    const i = await N.importarNota({ empresaId: "e1", usuarioId: "uA", xml: x.xml });
    const its = await prisma.notaCompraItem.findMany({ where: { notaId: i.nota.id }, orderBy: { numeroItem: "asc" } });
    const r = await N.lancarNota({ empresaId: "e1", usuarioId: "uA", notaId: i.nota.id, escolhas: its.map((it: any, k: number) => ({ itemId: it.id, produtoId: prods[k].produtoId, fator: prods[k].fator })), podeVincularPedido: true, ...o.lanc });
    L("  NF lancada", x.n, { entradas: r.entradas, contas: r.contas.map((c: any) => c.valor), vinc: r.vinculoPedido?.status ?? null, avisos: r.avisos, avisosCusto: r.avisosCusto.length });
    return { id: i.nota.id, chave: x.chave, n: x.n, r, avisosImport: i.avisos };
  };
  const os = async (nome: string) => { const n = ++seq; await prisma.ordemServico.create({ data: { id: `os${n}`, empresaId: "e1", numero: String(n), clienteId: "c1", criadoPorId: "uA", descricao: nome } }); await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: "e1", ordemServicoId: `os${n}`, titulo: "Visita", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO" } }); return { id: `os${n}`, a: `a${n}` }; };
  const prod = (id: string, o: any = {}) => prisma.produto.create({ data: { id, empresaId: "e1", codigo: ++seq, nome: id, unidade: "un", valorPadrao: 60, controlaEstoque: true, ...o } });
  const estado = async (rot: string, p: string, osId?: string) => {
    const { custosMedios } = await import("@/lib/estoque/custo"), { reservadosDe } = await import("@/lib/estoque/servidor");
    const pr = await prisma.produto.findUnique({ where: { id: p } }), mv = await prisma.movimentacaoEstoque.findMany({ where: { produtoId: p } });
    const marg = (await M.fontesDaMargem("e1", { de: "2026-12-01", ate: "2027-12-31" })).lancamentos.filter((l) => osId && l.os === osId).map((l) => [l.tipo, l.valor]);
    const contas = await prisma.contaPagar.findMany({ where: { status: { not: "CANCELADO" }, OR: [{ notaCompra: { itens: { some: { produtoId: p } } } }, { recebimentoCompra: { itens: { some: { produtoId: p } } } }] }, select: { numero: true, valorTotal: true } });
    L(rot, { saldo: Number(pr.saldo), razao: mv.reduce((s: number, m: any) => s + Number(m.quantidade), 0), reserv: (await reservadosDe("e1", [p])).get(p) ?? 0, cm: (await custosMedios("e1", [p])).get(p), margem: marg, pagar: contas.map((c: any) => Number(c.valorTotal)) });
  };
  const pedido = async (o: any) => { esc(); const r = await api("pedidos-compra", "POST", {}, o); if (r.s >= 300) L("  PEDIDO ERRO", r); return r.j; };
  const receber = async (p: any, itens: any[], o: any = {}) => { esc(); const r = await api("pedidos-compra/[id]/recebimentos", "POST", { id: p.id }, { itens, data: hojeIso, categoriaId: "cat", parcelas: 1, primeiroVencimento: "2027-02-01", ...o }); L("  RECEBER", r.s, r.s >= 300 ? r.j : { st: r.j.status, v: r.j.valorTotal }); return r.j; };
  const itemOs = async (o: string, produtoId: string, q: number, v = 60) => { esc(); const r = await api("ordens/[id]/orcamento", "POST", { id: o }, { tipo: "PRODUTO", produtoId, descricao: produtoId, quantidade: q, valorUnitario: v }); if (r.s >= 300) L("  ITEM ERRO", r); return prisma.osMaterial.findFirst({ where: { osItemId: r.j?.id } }); };
  const usar = async (a: string, produtoId: string, q: number) => { tec(); const r = await api("tecnico/sync", "POST", {}, { operacoes: [{ id: randomUUID(), tipo: "material", atividadeId: a, em: new Date().toISOString(), dados: { clientId: randomUUID(), produtoId, quantidade: q } }] }); L("  USO APP", r.j?.resultados?.[0]); };
  const mat = (acao: string, o: string, id: string, q?: number) => { esc(); return api(`ordens/[id]/${acao}`, "POST", { id: o }, { materiais: acao === "devolucao" ? [id] : [{ id, quantidade: q }] }).then((r) => L(`  ${acao}`, r.s, r.s >= 300 ? r.j : r.j.avisos)); };

  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef"; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma")); N = await import("@/lib/compras/notas"); M = await import("@/lib/financeiro/margem-server"); dv = (await import("@/lib/compras/nfe")).dvChave;
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", orcamentoCobrancaMateriais: "A_PARTE", controlarEstoqueVeiculo: true } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x", role: "ADMIN" }, { id: "uT", empresaId: "e1", nome: "João", email: "j@x.test", senha: "x", role: "TECNICO" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "j@x.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel", cpfCnpj: "11222333000181" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "REFRIGAS LTDA", documento: "33444555000162" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  const daOs = async (osId: string) => (await M.fontesDaMargem("e1", PERIODO)).lancamentos.filter((l) => l.os === osId).map((l) => [l.tipo, l.valor]);
  const comprar = async (o: any, valor: number) => {
    const p = await pedido(o);
    const i = await prisma.pedidoCompraItem.findFirst({ where: { pedidoId: p.id } });
    await receber(p, [{ pedidoItemId: i.id, quantidade: o.itens[0].quantidade, valorUnitario: valor }]);
    return p;
  };

  const servico = (ordemServicoId: string, descricao: string, quantidade: number, valor: number) => comprar({
    ordemServicoId, fornecedorId: "f1", tipoCompra: "SERVICO", movimento: "PEDIDO", dataCompra: hojeIso, prazoNecessario: hojeIso, categoriaId: "cat", gerarFinanceiro: false,
    itens: [{ descricao, quantidade, unidade: "un", valorEstimado: valor }],
  }, valor);

  it("a peça que não controla estoque, comprada para a OS, entra no custo dela pela compra", async () => {
    await prod("placa", { controlaEstoque: false });
    const o = await os("direta");
    await comprar({ ordemServicoId: o.id, fornecedorId: "f1", itens: [{ produtoId: "placa", descricao: "placa", quantidade: 1, unidade: "un", valorEstimado: 400 }] }, 400);
    expect(await daOs(o.id)).toEqual([["material", 400]]);
    const { custoDaGarantia } = await import("@/lib/garantia/servidor");
    expect(await custoDaGarantia("e1", o.id)).toMatchObject({ materiais: 400, total: 400 });
  });

  it("o serviço de terceiro comprado para a OS entra no custo dela, e o devolvido ou desfeito sai", async () => {
    const o = await os("usinagem");
    await servico(o.id, "Usinagem do flange", 2, 125);
    expect(await daOs(o.id)).toEqual([["terceiros", 250]]);
    await prisma.pedidoCompraRecebimentoItem.updateMany({ where: { recebimento: { pedido: { ordemServicoId: o.id } } }, data: { quantidadeDevolvida: 1 } });
    expect(await daOs(o.id)).toEqual([["terceiros", 125]]);
  });

  it("Terceiros sai com o mesmo valor na tela da Margem de lucro e no Exportar, pela OS e pelo cliente", async () => {
    const o = await os("parceiro na margem");
    await servico(o.id, "Parceiro da elétrica", 1, 321.5);
    esc();
    const { GET } = await import("@/app/api/financeiro/relatorios/margem/route"), { MargemView } = await import("@/components/financeiro/margem-view");
    const mes = hojeIso.slice(0, 7), { numero } = await prisma.ordemServico.findUnique({ where: { id: o.id } });
    for (const [visao, id, rotulo] of [["os", o.id, numero], ["cliente", "c1", "Hotel"]] as const) {
      const csv = (await (await GET(new NextRequest(`http://localhost/x?formato=csv&mes=${mes}&visao=${visao}`))).text()).split(/\r?\n/).map((l) => l.split(";"));
      const col = csv.find((l) => l.includes("Terceiros"))!.indexOf("Terceiros"), noArquivo = csv.find((l) => l[0].includes(rotulo))![col];
      const html = renderToStaticMarkup(createElement(MargemView, await M.margemDaEmpresa("e1", { mes, visao }) as any));
      const linha = html.slice(html.indexOf(`data-linha-margem="${id}"`)), naTela = /data-margem="terceiros"[^>]*>([^<]+)</.exec(linha)![1];
      expect(naTela.replace(/\./g, ""), visao).toBe(noArquivo);
      if (visao === "os") expect(noArquivo).toBe("-321,50"); else expect(Number(noArquivo.replace(",", "."))).toBeLessThan(-321.5); // com os outros do cliente
    }
  });

  it("com a nota: conta o custo do item com frete, uma vez, e a nota sem pedido não entra", async () => {
    await prod("sensor", { controlaEstoque: false });
    const o = await os("com nota");
    const p = await pedido({ ordemServicoId: o.id, fornecedorId: "f1", itens: [{ produtoId: "sensor", descricao: "sensor", quantidade: 2, unidade: "un", valorEstimado: 50 }] });
    await lancar([{ cod: "S1", desc: "SENSOR", un: "UN", q: 2, v: 50 }], [{ produtoId: "sensor" }], { frete: 10, lanc: { pedidoCompraId: p.id } });
    expect(await daOs(o.id)).toEqual([["material", 110]]);
  });

  it("o que entrou no estoque conta quando é usado, e não pela compra", async () => {
    await prod("filtro");
    const o = await os("pelo estoque"), m = await itemOs(o.id, "filtro", 2);
    await comprar({ ordemServicoId: o.id, fornecedorId: "f1", itens: [{ produtoId: "filtro", descricao: "filtro", quantidade: 2, unidade: "un", valorEstimado: 30 }] }, 30);
    expect(await daOs(o.id)).toEqual([]);
    await mat("consumo", o.id, m.id, 2);
    expect(await daOs(o.id)).toEqual([["material", 60]]);
  });

  it("a OS da obra leva a compra ao custo da OS e da obra, uma vez em cada", async () => {
    const { custoRealDasObras, contaAceitaObra, SELECT_COMPRA_DA_CONTA } = await import("@/lib/projetos/custo-real-server");
    await prisma.projeto.create({ data: { id: "ob", empresaId: "e1", numero: "OB-1", titulo: "Retrofit", clienteId: "c1", criadoPorId: "uA" } });
    await prod("andaime", { controlaEstoque: false });
    const o = await os("da obra");
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: "ob", ordemServicoId: o.id, origem: "VINCULADA" } });
    const p = await comprar({ ordemServicoId: o.id, fornecedorId: "f1", itens: [{ produtoId: "andaime", descricao: "andaime", quantidade: 1, unidade: "un", valorEstimado: 300 }] }, 300);
    const daObra = async () => (await M.fontesDaMargem("e1", PERIODO)).lancamentos.filter((l) => l.obra === "ob").reduce((s, l) => s + l.valor, 0);
    const conta = await prisma.contaPagar.findFirst({ where: { recebimentoCompra: { pedidoId: p.id } }, select: { id: true, recebimentoCompra: SELECT_COMPRA_DA_CONTA } });
    expect(contaAceitaObra(conta)).toBe(false);
    await prisma.contaPagar.update({ where: { id: conta.id }, data: { projetoId: "ob" } });
    expect([await daObra(), (await custoRealDasObras("e1", ["ob"], true)).get("ob")!.total]).toEqual([300, 300]);
    // O pedido que já aponta para a obra conta nela pelo caminho de sempre, e na OS também
    await prisma.pedidoCompraInterno.update({ where: { id: p.id }, data: { projetoId: "ob" } });
    expect([await daObra(), (await custoRealDasObras("e1", ["ob"], true)).get("ob")!.total, await daOs(o.id)]).toEqual([300, 300, [["material", 300]]]);
  });
});

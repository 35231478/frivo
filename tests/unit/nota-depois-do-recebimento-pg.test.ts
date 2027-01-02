import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chaveHojeBR } from "@/lib/fuso";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_nfdepois_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (o) => ({ ...(await o<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
const esc = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
async function api(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, q = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x" + q, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { s: res.status, j: await res.json().catch(() => null) as any };
}
const hojeIso = chaveHojeBR();
describe.skipIf(!URL_PG)("A NF que chega depois do recebimento (PostgreSQL real)", () => {
  let prisma: any, N: typeof import("@/lib/compras/notas"), dv: (s: string) => unknown;
  let seq = 6000;
  const nf = async (itens: { cod: string; desc: string; un: string; q: number; v: number }[], frete = 0) => {
    const n = ++seq, base = `352701334445550001625500100${String(n).padStart(7, "0")}1${String(n).padStart(8, "0")}`, chave = base + dv(base);
    const prod = itens.reduce((s, i) => s + i.q * i.v, 0), tot = (prod + frete).toFixed(2);
    return { n, chave, xml: `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00"><ide><cUF>35</cUF><cNF>1</cNF><natOp>VENDA</natOp><mod>55</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>${new Date().toISOString().slice(0, 19)}-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb><finNFe>1</finNFe></ide><emit><CNPJ>33444555000162</CNPJ><xNome>REFRIGAS LTDA</xNome><IE>110042490999</IE><CRT>3</CRT></emit><dest><CNPJ>12345678000190</CNPJ><xNome>CLIMA</xNome></dest>${itens.map((i, k) => `<det nItem="${k + 1}"><prod><cProd>${i.cod}</cProd><cEAN>SEM GTIN</cEAN><xProd>${i.desc}</xProd><NCM>74111010</NCM><CFOP>5102</CFOP><uCom>${i.un}</uCom><qCom>${i.q}</qCom><vUnCom>${i.v}</vUnCom><vProd>${(i.q * i.v).toFixed(2)}</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>${i.un}</uTrib><qTrib>${i.q}</qTrib><vUnTrib>${i.v}</vUnTrib>${frete ? `<vFrete>${(frete * i.q * i.v / prod).toFixed(2)}</vFrete>` : ""}<indTot>1</indTot></prod><imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST></ICMS00></ICMS></imposto></det>`).join("")}<total><ICMSTot><vProd>${prod.toFixed(2)}</vProd><vFrete>${frete.toFixed(2)}</vFrete><vDesc>0.00</vDesc><vOutro>0.00</vOutro><vNF>${tot}</vNF></ICMSTot></total><transp><modFrete>0</modFrete></transp><cobr><dup><nDup>001</nDup><dVenc>2027-02-05</dVenc><vDup>${tot}</vDup></dup></cobr><pag><detPag><tPag>15</tPag><vPag>${tot}</vPag></detPag></pag></infNFe></NFe><protNFe versao="4.00"><infProt><chNFe>${chave}</chNFe><nProt>1</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>` };
  };
  const importar = async (itens: Parameters<typeof nf>[0]): Promise<string> => (await N.importarNota({ empresaId: "e1", usuarioId: "uA", xml: (await nf(itens)).xml })).nota.id;
  const prod = (id: string, o: any = {}) => prisma.produto.create({ data: { id, empresaId: "e1", codigo: ++seq, nome: id, unidade: "un", valorPadrao: 60, controlaEstoque: true, ...o } });
  const pedido = async (produtoId: string, quantidade: number, valor: number, fornecedorId = "f1") => {
    esc(); const r = await api("pedidos-compra", "POST", {}, { fornecedorId, motivo: "x", itens: [{ produtoId, descricao: produtoId, quantidade, unidade: "un", valorEstimado: valor }] }); expect(r.s).toBeLessThan(300); return r.j;
  };
  const receber = async (p: any, quantidade: number, valorUnitario: number) => {
    const it = await prisma.pedidoCompraItem.findFirst({ where: { pedidoId: p.id } });
    const r = await api("pedidos-compra/[id]/recebimentos", "POST", { id: p.id }, { itens: [{ pedidoItemId: it.id, quantidade, valorUnitario }], data: hojeIso, categoriaId: "cat", parcelas: 1, primeiroVencimento: "2027-02-01" }); expect(r.s).toBeLessThan(300);
  };

  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef"; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma")); N = await import("@/lib/compras/notas"); dv = (await import("@/lib/compras/nfe")).dvChave;
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", orcamentoCobrancaMateriais: "A_PARTE", controlarEstoqueVeiculo: true } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x", role: "ADMIN" }, { id: "uT", empresaId: "e1", nome: "João", email: "j@x.test", senha: "x", role: "TECNICO" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "j@x.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel", cpfCnpj: "11222333000181" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "REFRIGAS LTDA", documento: "33444555000162" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  const recebidas = async (notaId: string, produtoId: string | null = null) => {
    esc(); const it = await prisma.notaCompraItem.findFirst({ where: { notaId } });
    const r = await api("compras/notas/[id]/sugestoes", "POST", { id: notaId }, { itens: [{ itemId: it.id, produtoId }] }); expect(r.s).toBe(200);
    return r.j.recebidas.map((c: any) => [c.numero, c.completa, c.valor, c.itens]);
  };
  const entrou = async (p: string) => ({ saldo: Number((await prisma.produto.findUnique({ where: { id: p } })).saldo), pagar: Number((await prisma.contaPagar.aggregate({ where: { status: { not: "CANCELADO" }, recebimentoCompra: { itens: { some: { produtoId: p } } } }, _sum: { valorTotal: true } }))._sum.valorTotal ?? 0), daNota: await prisma.contaPagar.count({ where: { status: { not: "CANCELADO" }, notaCompra: { itens: { some: { codigoFornecedor: p } } } } }) });
  const vincular = (notaId: string, pedidoId: string) => { esc(); return api("compras/notas/[id]/vinculos", "POST", { id: notaId }, { pedidoId }); };

  it("a NF que chega depois do recebimento mostra a compra, e vincular não conta de novo", async () => {
    await prod("comp"); const p = await pedido("comp", 2, 500); await receber(p, 2, 500);
    const n = await importar([{ cod: "comp", desc: "COMPRESSOR", un: "UN", q: 2, v: 500 }]);
    expect(await recebidas(n)).toEqual([[p.numero, true, 1000, ["comp: 2 un"]]]); // mesmo valor, sem produto escolhido ainda
    expect((await vincular(n, p.id)).s).toBe(201);
    expect(await entrou("comp")).toEqual({ saldo: 2, pagar: 1000, daNota: 0 });
    expect(await recebidas(n)).toEqual([]);
  });
  it("comprada em rolo: a NF em rolo que chega depois não dobra o metro nem a conta, e a cancelada mostra o que desfazer em metro", async () => {
    const { aDesfazerDaNota } = await import("@/lib/compras/nota-cancelada-server");
    await prod("cobre", { unidade: "m" }); esc();
    const r = await api("pedidos-compra", "POST", {}, { fornecedorId: "f1", motivo: "x", itens: [{ produtoId: "cobre", descricao: "cobre", quantidade: 2, unidade: "rolo", valorEstimado: 100, fatorConversao: 15 }] }); expect(r.s).toBeLessThan(300);
    await receber(r.j, 30, 100 / 15);
    expect(await entrou("cobre")).toEqual({ saldo: 30, pagar: 200, daNota: 0 });
    const n = await importar([{ cod: "cobre", desc: "TUBO COBRE", un: "RL", q: 2, v: 100 }]);
    expect(await recebidas(n, "cobre")).toEqual([[r.j.numero, true, 200, ["cobre: 30 m"]]]);
    expect((await vincular(n, r.j.id)).s).toBe(201);
    expect(await entrou("cobre")).toEqual({ saldo: 30, pagar: 200, daNota: 0 });
    // Ligada à compra: nada é da nota, e a tela leva à compra
    expect(await aDesfazerDaNota("e1", n)).toEqual({ estoque: [], contas: [], compra: { id: r.j.id, numero: r.j.numero } });
    // Lançada sozinha, com 1 rolo = 15 m: o estoque a desfazer é em metro, e a conta é a da nota
    const s = await importar([{ cod: "cobre2", desc: "TUBO COBRE", un: "RL", q: 2, v: 100 }]), it = await prisma.notaCompraItem.findFirst({ where: { notaId: s } });
    await N.lancarNota({ empresaId: "e1", usuarioId: "uA", notaId: s, escolhas: [{ itemId: it.id, produtoId: "cobre", fator: 15 }] } as any);
    expect((await entrou("cobre")).saldo).toBe(60);
    const d = await aDesfazerDaNota("e1", s);
    expect([d.estoque.map((e) => [e.nome, e.quantidade, e.unidade]), d.contas.reduce((t, c) => t + c.valor, 0), d.compra]).toEqual([[["cobre", 30, "m"]], 200, null]);
  });
  it("recebida em parte sem NF: avisa que falta o restante e só vincula depois dele", async () => {
    await prod("valv"); const p = await pedido("valv", 10, 50); await receber(p, 6, 50);
    const n = await importar([{ cod: "valv", desc: "VALVULA", un: "UN", q: 10, v: 50 }]);
    expect(await recebidas(n)).toEqual([]); // nem produto nem valor em comum ainda
    expect(await recebidas(n, "valv")).toEqual([[p.numero, false, 300, ["valv: 6 un"]]]);
    await receber(p, 4, 50); expect(await recebidas(n, "valv")).toEqual([[p.numero, true, 500, ["valv: 10 un"]]]);
    expect((await vincular(n, p.id)).s).toBe(201);
    expect(await entrou("valv")).toEqual({ saldo: 10, pagar: 500, daNota: 0 });
  });
  it("não mostra compra de outro fornecedor, cancelada, antiga, já com nota nem sem relação com a nota", async () => {
    await prod("tubo"); await prisma.fornecedor.create({ data: { id: "f2", empresaId: "e1", nome: "OUTRO", documento: "99888777000166" } });
    const outro = await pedido("tubo", 1, 90, "f2"); await receber(outro, 1, 90);
    const velha = await pedido("tubo", 1, 90); await receber(velha, 1, 90); await prisma.pedidoCompraRecebimento.updateMany({ where: { pedidoId: velha.id }, data: { data: new Date(Date.now() - 90 * 86_400_000) } });
    const n = await importar([{ cod: "tubo", desc: "TUBO", un: "UN", q: 1, v: 90 }]);
    expect(await recebidas(n, "tubo")).toEqual([]);
    const atual = await pedido("tubo", 1, 90); await receber(atual, 1, 90); expect((await recebidas(n, "tubo")).map((c: any) => c[0])).toEqual([atual.numero]);
    await vincular(n, atual.id); const n2 = await importar([{ cod: "tubo", desc: "TUBO", un: "UN", q: 1, v: 90 }]);
    expect(await recebidas(n2, "tubo")).toEqual([]);
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_campo81_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (o) => ({ ...(await o<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
const esc = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
const tec = () => { sessao.atual = { user: { id: "uT", name: "João", email: "j@x.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
async function api(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, q = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x" + q, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { s: res.status, j: await res.json().catch(() => null) as any };
}
const PERIODO = { de: "2026-12-01", ate: "2027-12-31" };
describe.skipIf(!URL_PG)("O material da OS é cobrado e baixado uma vez (PostgreSQL real)", () => {
  let prisma: any, N: typeof import("@/lib/compras/notas"), M: typeof import("@/lib/financeiro/margem-server"), dv: (s: string) => unknown;
  let seq = 6000;
  const nf = async (itens: { cod: string; desc: string; un: string; q: number; v: number }[], frete = 0) => {
    const n = ++seq, base = `352701334445550001625500100${String(n).padStart(7, "0")}1${String(n).padStart(8, "0")}`, chave = base + dv(base);
    const prod = itens.reduce((s, i) => s + i.q * i.v, 0), tot = (prod + frete).toFixed(2);
    return { n, chave, xml: `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00"><ide><cUF>35</cUF><cNF>1</cNF><natOp>VENDA</natOp><mod>55</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>${new Date().toISOString().slice(0, 19)}-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb><finNFe>1</finNFe></ide><emit><CNPJ>33444555000162</CNPJ><xNome>REFRIGAS LTDA</xNome><IE>110042490999</IE><CRT>3</CRT></emit><dest><CNPJ>12345678000190</CNPJ><xNome>CLIMA</xNome></dest>${itens.map((i, k) => `<det nItem="${k + 1}"><prod><cProd>${i.cod}</cProd><cEAN>SEM GTIN</cEAN><xProd>${i.desc}</xProd><NCM>74111010</NCM><CFOP>5102</CFOP><uCom>${i.un}</uCom><qCom>${i.q}</qCom><vUnCom>${i.v}</vUnCom><vProd>${(i.q * i.v).toFixed(2)}</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>${i.un}</uTrib><qTrib>${i.q}</qTrib><vUnTrib>${i.v}</vUnTrib>${frete ? `<vFrete>${(frete * i.q * i.v / prod).toFixed(2)}</vFrete>` : ""}<indTot>1</indTot></prod><imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST></ICMS00></ICMS></imposto></det>`).join("")}<total><ICMSTot><vProd>${prod.toFixed(2)}</vProd><vFrete>${frete.toFixed(2)}</vFrete><vDesc>0.00</vDesc><vOutro>0.00</vOutro><vNF>${tot}</vNF></ICMSTot></total><transp><modFrete>0</modFrete></transp><cobr><dup><nDup>001</nDup><dVenc>2027-02-05</dVenc><vDup>${tot}</vDup></dup></cobr><pag><detPag><tPag>15</tPag><vPag>${tot}</vPag></detPag></pag></infNFe></NFe><protNFe versao="4.00"><infProt><chNFe>${chave}</chNFe><nProt>1</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>` };
  };
  const comprar = async (p: string, q: number) => {
    const x = await nf([{ cod: p, desc: p, un: "UN", q, v: 10 }]), i = await N.importarNota({ empresaId: "e1", usuarioId: "uA", xml: x.xml });
    const it = await prisma.notaCompraItem.findFirst({ where: { notaId: i.nota.id } });
    await N.lancarNota({ empresaId: "e1", usuarioId: "uA", notaId: i.nota.id, escolhas: [{ itemId: it.id, produtoId: p }] } as any);
  };
  const os = async (nome: string) => { const n = ++seq; await prisma.ordemServico.create({ data: { id: `os${n}`, empresaId: "e1", numero: String(n), clienteId: "c1", criadoPorId: "uA", descricao: nome } }); await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: "e1", ordemServicoId: `os${n}`, titulo: "Visita", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO" } }); return { id: `os${n}`, a: `a${n}` }; };
  const prod = (id: string, o: any = {}) => prisma.produto.create({ data: { id, empresaId: "e1", codigo: ++seq, nome: id, unidade: "un", valorPadrao: 60, controlaEstoque: true, ...o } });
  const itemOs = async (o: string, produtoId: string, q: number, v = 60) => { esc(); const r = await api("ordens/[id]/orcamento", "POST", { id: o }, { tipo: "PRODUTO", produtoId, descricao: produtoId, quantidade: q, valorUnitario: v }); expect(r.s).toBeLessThan(300); return prisma.osMaterial.findFirst({ where: { osItemId: r.j?.id } }); };
  const usar = async (a: string, produtoId: string, q: number) => { tec(); const r = await api("tecnico/sync", "POST", {}, { operacoes: [{ id: randomUUID(), tipo: "material", atividadeId: a, em: new Date().toISOString(), dados: { clientId: randomUUID(), produtoId, quantidade: q } }] }); expect(r.j.resultados[0].status).toBe(201); };
  const mat = (acao: string, o: string, id: string, q?: number) => { esc(); return api(`ordens/[id]/${acao}`, "POST", { id: o }, { materiais: acao === "devolucao" ? [id] : [{ id, quantidade: q }] }); };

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
  const cobrados = async (osId: string) => (await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: osId }, orderBy: { ordem: "asc" }, select: { quantidade: true, conferirCampo: true } })).map((i: any) => [Number(i.quantidade), i.conferirCampo]);
  const controlar = (sim: boolean) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: sim } });
  const uso = (a: string) => prisma.atividadeMaterial.findFirst({ where: { atividadeId: a, removidoEm: null }, orderBy: { criadoEm: "desc" } });
  const corrigir = async (o: string, linha: string, quantidade: number) => { const { corrigirMaterialEscritorio } = await import("@/lib/execucao/materiais-campo"); expect((await corrigirMaterialEscritorio("e1", o, linha, "uA", quantidade)).ok).toBe(true); };
  const estornar = async (o: string, linha: string) => { const { estornarMaterialEscritorio } = await import("@/lib/execucao/materiais-campo"); expect((await estornarMaterialEscritorio("e1", o, linha, "uA")).ok).toBe(true); };

  for (const veiculo of [true, false]) it(`a peça que já é item da OS não é cobrada de novo; o que passar dela, sim (controle do veículo ${veiculo ? "ligado" : "desligado"})`, async () => {
    await controlar(veiculo); const p = `peca${veiculo}`; await prod(p); await comprar(p, 20);
    const o = await os("peca"); const m = await itemOs(o.id, p, 4); await mat("separacao", o.id, m.id, 4);
    await usar(o.a, p, 3); expect(await cobrados(o.id)).toEqual([[4, false]]);
    await usar(o.a, p, 2); expect(await cobrados(o.id)).toEqual([[4, false], [1, true]]); // 5 usados, 4 cobrados: 1 a conferir
    const u = await uso(o.a);
    await corrigir(o.id, u.id, 3); expect(await cobrados(o.id)).toEqual([[4, false], [2, true]]);
    await corrigir(o.id, u.id, 1); expect(await cobrados(o.id)).toEqual([[4, false]]);
    await corrigir(o.id, u.id, 2); expect(await cobrados(o.id)).toEqual([[4, false], [1, true]]);
    await estornar(o.id, u.id); expect(await cobrados(o.id)).toEqual([[4, false]]);
  });
  it("estornar o primeiro uso tira da cobrança o que passou no segundo", async () => {
    await controlar(true); await prod("dois"); await comprar("dois", 20); const o = await os("dois"); await itemOs(o.id, "dois", 2);
    await usar(o.a, "dois", 2); const primeiro = await uso(o.a); await usar(o.a, "dois", 3); expect(await cobrados(o.id)).toEqual([[2, false], [3, true]]);
    await estornar(o.id, primeiro.id); expect(await cobrados(o.id)).toEqual([[2, false], [1, true]]);
  });
  it("sem a peça na OS, o uso continua virando item a conferir", async () => {
    await controlar(true); await prod("livre"); await comprar("livre", 5); const o = await os("livre"); await usar(o.a, "livre", 2);
    expect(await cobrados(o.id)).toEqual([[2, true]]); await corrigir(o.id, (await uso(o.a)).id, 3); expect(await cobrados(o.id)).toEqual([[3, true]]);
  });
  it("peça prevista e não separada: o uso no app é o consumo dela, e o escritório não a baixa de novo", async () => {
    await controlar(true); await prod("filtro"); await comprar("filtro", 10); const o = await os("filtro"); const m = await itemOs(o.id, "filtro", 2);
    await usar(o.a, "filtro", 2);
    const r = await mat("consumo", o.id, m.id, 2); expect(r.s).toBe(400);
    expect(Number((await prisma.produto.findUnique({ where: { id: "filtro" } })).saldo)).toBe(8);
    const custo = (await M.fontesDaMargem("e1", PERIODO)).lancamentos.filter((l) => l.os === o.id && l.tipo !== "receita").reduce((s, l) => s + Math.abs(l.valor), 0);
    expect(custo).toBe(20);
    await estornar(o.id, (await uso(o.a)).id);
    expect(Number((await prisma.produto.findUnique({ where: { id: "filtro" } })).saldo)).toBe(10);
    expect((await prisma.osMaterial.findUnique({ where: { id: m.id } })).estadoSeparacao).toBeNull();
  });
});

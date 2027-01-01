import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_campo85_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: (f: () => unknown) => { void f(); } }));
vi.mock("@/lib/email", async (o) => ({ ...(await o<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
const esc = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
const tec = () => { sessao.atual = { user: { id: "uT", name: "João", email: "j@x.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
async function api(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, q = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x" + q, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { s: res.status, j: await res.json().catch(() => null) as any };
}
const PERIODO = { de: "2026-12-01", ate: "2027-12-31" };
describe.skipIf(!URL_PG)("O uso no app sai do estoque principal, com o controle do veículo desligado (PostgreSQL real)", () => {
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
    await prisma.configuracao.create({ data: { empresaId: "e1", orcamentoCobrancaMateriais: "A_PARTE" } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x", role: "ADMIN" }, { id: "uT", empresaId: "e1", nome: "João", email: "j@x.test", senha: "x", role: "TECNICO" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "j@x.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel", cpfCnpj: "11222333000181" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "REFRIGAS LTDA", documento: "33444555000162" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  const saldo = async (p: string) => Number((await prisma.produto.findUnique({ where: { id: p } })).saldo);
  const custo = async (osId: string) => (await M.fontesDaMargem("e1", PERIODO)).lancamentos.filter((l) => l.os === osId && l.tipo !== "receita").reduce((s, l) => s + l.valor, 0);
  const uso = (a: string) => prisma.atividadeMaterial.findFirst({ where: { atividadeId: a, removidoEm: null }, orderBy: { criadoEm: "desc" } });
  const campo = () => import("@/lib/execucao/materiais-campo");
  const comProduto = async (p: string, q = 20, o: any = {}) => { await prod(p, o); if (q) await comprar(p, q); return os(p); };
  const op = (a: string, produtoId: string, q: number, clientId = randomUUID()) => ({ id: randomUUID(), tipo: "material", atividadeId: a, em: new Date().toISOString(), dados: { clientId, produtoId, quantidade: q } });
  const enviar = (operacoes: unknown[]) => { tec(); return api("tecnico/sync", "POST", {}, { operacoes }); };

  it("baixa do principal e entra no custo na hora; o escritório não baixa a mesma peça de novo", async () => {
    for (const separada of [false, true]) {
      const p = `tubo${separada}`, o = await comProduto(p), m = await itemOs(o.id, p, 3);
      if (separada) expect((await mat("separacao", o.id, m.id, 3)).s).toBe(200);
      await usar(o.a, p, 3);
      expect([await saldo(p), await custo(o.id)]).toEqual([17, 30]);
      const u = await uso(o.a); expect([u.veiculoId, u.osMaterialId]).toEqual([null, m.id]);
      expect((await mat("consumo", o.id, m.id, 3)).s).toBe(400);
      expect([await saldo(p), await custo(o.id)]).toEqual([17, 30]);
      expect((await (await campo()).estornarMaterialEscritorio("e1", o.id, u.id, "uA")).ok).toBe(true);
      expect(await custo(o.id)).toBe(0); expect(await saldo(p)).toBe(separada ? 17 : 20); // separada: volta à reserva
    }
  });
  it("sem sinal, o mesmo lançamento enviado duas vezes (em seguida e ao mesmo tempo) baixa uma", async () => {
    const o = await comProduto("sinal"), a = op(o.a, "sinal", 2);
    await enviar([a]); await enviar([a]); await enviar([{ ...a, id: randomUUID() }]);
    expect([await saldo("sinal"), await custo(o.id)]).toEqual([18, 20]);
    const b = op(o.a, "sinal", 1.5);
    await Promise.all([enviar([b]), enviar([b]), enviar([{ ...b, id: randomUUID() }])]); await enviar([b]);
    expect([await saldo("sinal"), await custo(o.id)]).toEqual([16.5, 35]);
    expect(await prisma.atividadeMaterial.count({ where: { ordemServicoId: o.id } })).toBe(2);
  });
  it("peça que entra na OS depois do uso: o consumo do escritório só baixa o que passar dele", async () => {
    for (const [informado, sai] of [[3, 3], [5, 5], [2, 3]]) {
      const p = `depois${informado}`, o = await comProduto(p); await usar(o.a, p, 3);
      const m = await itemOs(o.id, p, 5), r = await mat("consumo", o.id, m.id, informado);
      expect(r.s).toBe(200); expect(r.j.avisos.join()).toContain("pelo app, sem nova baixa");
      expect([await saldo(p), await custo(o.id)]).toEqual([20 - sai, sai * 10]);
    }
  });
  it("6 m lançados de uma vez cobrem os dois serviços de 3 m", async () => {
    const o = await comProduto("dois"), m1 = await itemOs(o.id, "dois", 3), m2 = await itemOs(o.id, "dois", 3), m3 = await itemOs(o.id, "dois", 3);
    await usar(o.a, "dois", 6); const ligada = (await uso(o.a)).osMaterialId, resto = [m1, m2, m3].filter((m) => m.id !== ligada);
    expect((await mat("consumo", o.id, resto[0].id, 3)).s).toBe(200); expect(await saldo("dois")).toBe(14);
    expect((await mat("consumo", o.id, resto[1].id, 3)).s).toBe(200); expect([await saldo("dois"), await custo(o.id)]).toEqual([11, 90]);
  });
  it("consumo que o escritório informou antes de o app voltar a ter sinal conta uma vez", async () => {
    const o = await comProduto("antes"), m = await itemOs(o.id, "antes", 3); await mat("consumo", o.id, m.id, 3); expect(await saldo("antes")).toBe(17);
    await usar(o.a, "antes", 3); expect(await saldo("antes")).toBe(17);
    const u = await uso(o.a), { corrigirMaterialEscritorio } = await campo();
    for (const [q, s] of [[2, 17], [3, 17], [5, 15], [4, 16]]) { expect((await corrigirMaterialEscritorio("e1", o.id, u.id, "uA", q)).ok).toBe(true); expect(await saldo("antes")).toBe(s); }
    expect(await custo(o.id)).toBe(40);
  });
  it("sem saldo, o técnico não trava, não vê aviso e o escritório é avisado", async () => {
    const o = await comProduto("falta", 1), r = await enviar([op(o.a, "falta", 3)]);
    expect(r.j.resultados[0].ok).toBe(true); expect(JSON.stringify(r.j)).not.toContain("saldo");
    expect([await saldo("falta"), await custo(o.id)]).toEqual([-2, 30]);
    await vi.waitFor(async () => expect(await prisma.pushEnvio.count({ where: { empresaId: "e1", chave: { startsWith: "estoque-negativo:falta:" } } })).toBeGreaterThan(0), { timeout: 8000 });
  });
  it("produto que não controla estoque só entra no custo, sem aviso de saldo", async () => {
    const o = await comProduto("fita", 5, { controlaEstoque: false }); await usar(o.a, "fita", 9);
    expect(await custo(o.id)).toBe(90);
    expect(await prisma.pushEnvio.count({ where: { chave: { startsWith: "estoque-negativo:fita:" } } })).toBe(0);
  });
  it("material do cliente não baixa nem custa", async () => {
    const o = await comProduto("dele"), a = op(o.a, "dele", 2) as any; a.dados.doCliente = true; await enviar([a]);
    expect([await saldo("dele"), await custo(o.id)]).toEqual([20, 0]);
  });
  it("uso antigo, gravado sem baixa, não muda; o escritório ainda informa o consumo dele", async () => {
    const o = await comProduto("velho"), m = await itemOs(o.id, "velho", 5);
    const antigo = await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: o.id, atividadeId: o.a, produtoId: "velho", descricao: "velho", unidade: "un", quantidade: 3, clientId: randomUUID(), criadoPorId: "uT" } });
    const { corrigirMaterialEscritorio, estornarMaterialEscritorio } = await campo();
    await corrigirMaterialEscritorio("e1", o.id, antigo.id, "uA", 2); expect([await saldo("velho"), await custo(o.id)]).toEqual([20, 0]);
    await usar(o.a, "velho", 2); expect([await saldo("velho"), await custo(o.id)]).toEqual([18, 20]); // só o uso novo
    expect((await mat("consumo", o.id, m.id, 4)).s).toBe(200); expect([await saldo("velho"), await custo(o.id)]).toEqual([16, 40]); // 2 antigos + 2 novos
    await estornarMaterialEscritorio("e1", o.id, antigo.id, "uA"); expect(await saldo("velho")).toBe(16);
  });
});

/**
 * "Importar" de Notas fiscais (como no Conta Azul), pela rota REAL e com o Prisma num PostgreSQL real: confere, grava,
 * vincula à fatura com os efeitos da nota autorizada, e o XML guardado sai no download, no zip e no pacote do contador.
 * Nenhuma chamada sai: o fetch é travado.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { xmlAbrasf } from "./helpers/nfse-abrasf";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_importar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const FISCAL = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal", "cancelarNfse"] });
const SO_FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const SO_MEDICOES = montarPermissoes({ financeiro: ["visualizar", "medicoes"] });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes, empresaId = "e1") => { sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes } }; };

describe.skipIf(!URL_PG)("Importar NFS-e (PostgreSQL real)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/fiscal/notas/importar/route");
  let umaNota: typeof import("@/app/api/fiscal/notas/[id]/route");
  let arquivo: typeof import("@/app/api/fiscal/notas/[id]/arquivo/route");
  let central: typeof import("@/lib/nfse/central-server");
  const saidas: string[] = [];
  const post = async (corpo: unknown) => {
    const r = await rota.POST(new NextRequest("http://x/api/fiscal/notas/importar", { method: "POST", body: JSON.stringify(corpo) }));
    return { status: r.status, d: await r.json() };
  };
  const arq = (xml: string, nome = "nota.xml") => ({ nome, xml });
  const comId = (id: string) => ({ params: Promise.resolve({ id }) });
  const gravada = () => prisma.notaFiscal.findFirst({ where: { origem: "IMPORTADA" }, include: { itens: true, eventos: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.stubGlobal("fetch", vi.fn(async (u: unknown) => { saidas.push(String(u)); throw new Error("rede travada no teste"); }));
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/fiscal/notas/importar/route");
    umaNota = await import("@/app/api/fiscal/notas/[id]/route");
    arquivo = await import("@/app/api/fiscal/notas/[id]/arquivo/route");
    central = await import("@/lib/nfse/central-server");
  }, 120_000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    saidas.length = 0;
    for (const t of ["notaFiscalEvento", "notaFiscalItem", "notaFiscal", "medicaoNf", "contaReceber", "medicaoItem", "medicao", "cliente", "usuario", "empresa"]) await prisma[t].deleteMany({});
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "60.701.190/0001-04" }, { id: "c9", empresaId: "e1", nome: "Padaria Sol" },
      { id: "c2", empresaId: "e2", nome: "De outra empresa", cpfCnpj: "60.701.190/0001-04" }] });
    const medicao = (id: string, numero: string, valor: number) => ({ id, empresaId: "e1", clienteId: "c1", numero, status: "PC_RECEBIDO", valorLiquido: valor, tokenPublico: id });
    await prisma.medicao.createMany({ data: [medicao("m1", "MED-2026-0015", 300), medicao("m2", "MED-2026-0016", 450)] });
    await prisma.medicaoItem.createMany({ data: [
      { id: "i1", medicaoId: "m1", descricao: "Manutenção", quantidade: 1, valorUnitario: 100, valorTotal: 100 }, { id: "i2", medicaoId: "m1", descricao: "Limpeza", quantidade: 1, valorUnitario: 200, valorTotal: 200 },
      { id: "i3", medicaoId: "m2", descricao: "Instalação", quantidade: 1, valorUnitario: 450, valorTotal: 450 }] });
    await prisma.contaReceber.create({ data: { id: "r1", numero: "CR-2026-0001", empresaId: "e1", clienteId: "c1", medicaoId: "m1", descricao: "Fatura", valor: 300, dataVencimento: new Date("2026-11-10T12:00:00Z"), status: "PREVISTO" } });
    logar(FISCAL);
  });

  it("confere sem gravar: acha o cliente pelo CNPJ e só a fatura em aberto com o mesmo valor", async () => {
    const { status, d } = await post({ arquivos: [arq(xmlAbrasf({ numero: "122" }))] });
    expect(status).toBe(200);
    expect(d.linhas).toHaveLength(1);
    expect(d.linhas[0]).toMatchObject({ chave: "0.0", erro: null, numero: "122", valor: 300, cliente: { id: "c1", nome: "Hospital Santa Clara" }, faturas: [{ id: "m1" }] });
    expect(d.linhas[0].xml).toBeUndefined();
    expect(await prisma.notaFiscal.count()).toBe(0);
  });

  it("de outro CNPJ, cancelada, repetida, já existente e arquivo estranho: cada uma com o motivo, e nenhuma entra", async () => {
    await prisma.notaFiscal.create({ data: { empresaId: "e1", clienteId: "c1", origem: "MEDICAO", ambiente: "PRODUCAO", status: "CONCLUIDO", grupo: "g", numero: "50", valorServicos: 1, discriminacao: "x", tomadorCpfCnpj: "1", tomadorNome: "x" } });
    const arquivos = [arq(xmlAbrasf({ numero: "1", prestador: "98765432000110" })), arq(xmlAbrasf({ numero: "2", cancelada: true })), arq(xmlAbrasf({ numero: "3" }, { numero: "3" })), arq(xmlAbrasf({ numero: "50" })), arq("<a/>")];
    const { d } = await post({ arquivos });
    expect(d.linhas.map((l: any) => l.erro?.slice(0, 24) ?? null)).toEqual(["A nota foi emitida por o", "A nota está cancelada na", null, "A NFS-e 3 está repetida ", "A NFS-e 50 já está no Fr", "O arquivo não é o XML de"]);
    const g = await post({ arquivos, notas: ["0.0", "1.0", "2.1", "3.0", "4", "9.9"].map((chave) => ({ chave, clienteId: "c1" })) });
    expect(g.d).toMatchObject({ importadas: 0 });
    expect(g.d.recusadas).toHaveLength(6);
    expect(await prisma.notaFiscal.count()).toBe(1);
  });

  it("sem fatura: entra emitida, na data da nota, sem conta a receber; baixa o XML; sai com Excluir", async () => {
    const xml = xmlAbrasf({ numero: "122", tomador: "11222333000181", nome: "Padaria Sol ME" });
    const { d } = await post({ arquivos: [arq(xml)], notas: [{ chave: "0.0", clienteId: "c9" }] });
    expect(d).toEqual({ importadas: 1, recusadas: [] });
    const n = await gravada();
    expect(n).toMatchObject({ status: "CONCLUIDO", ambiente: "PRODUCAO", numero: "122", rpsNumero: "9122", clienteId: "c9", medicaoId: null, contaReceberId: null, plugnotasId: null, tomadorNome: "Padaria Sol ME", efeitosPendentes: false });
    expect([Number(n.valorServicos), Number(n.aliquotaIss), n.autorizadaEm.toISOString()]).toEqual([300, 5, "2026-10-05T12:30:00.000Z"]);
    expect(await prisma.contaReceber.count()).toBe(1);
    const tela = (await central.carregarCentral("e1", {}, new Date("2026-10-20T15:00:00Z")));
    expect(tela.resumo.emitidas).toMatchObject({ q: 1, v: 300 });
    const a = await arquivo.GET(new NextRequest(`http://x/a?tipo=xml`), comId(n.id));
    expect([a.status, a.headers.get("content-disposition"), await a.text()]).toEqual([200, 'attachment; filename="nfse-122.xml"', xml]);
    const pdf = await arquivo.GET(new NextRequest(`http://x/a?tipo=pdf`), comId(n.id));
    expect([pdf.status, (await pdf.json()).erro]).toEqual([409, "Nota importada: o PDF fica no portal da prefeitura."]);
    expect((await umaNota.DELETE(new NextRequest("http://x", { method: "DELETE" }), comId(n.id))).status).toBe(200);
    expect(await prisma.notaFiscal.count()).toBe(0);
    expect(saidas).toEqual([]);
  });

  it("a fatura com a nota que falhou no Frivo recebe a importada, e a falha fica resolvida", async () => {
    await prisma.notaFiscal.create({ data: { empresaId: "e1", clienteId: "c1", medicaoId: "m1", origem: "MEDICAO", status: "REJEITADO", ambiente: "PRODUCAO", grupo: "g", valorServicos: 300, discriminacao: "x",
      tomadorCpfCnpj: "0", tomadorNome: "x", itens: { create: [{ medicaoItemId: "i1", descricao: "Manutenção", quantidade: 1, valorTotal: 100 }, { medicaoItemId: "i2", descricao: "Limpeza", quantidade: 1, valorTotal: 200 }] } } });
    const arquivos = [arq(xmlAbrasf({ numero: "122" }))];
    const lista = await post({ arquivos });
    expect(lista.d.linhas[0].faturas.map((f: { id: string }) => f.id)).toEqual(["m1"]);
    const { d } = await post({ arquivos, notas: [{ chave: "0.0", clienteId: "c1", medicaoId: "m1" }] });
    expect(d).toEqual({ importadas: 1, recusadas: [] });
    const tela = await central.carregarCentral("e1", {}, new Date("2026-10-20T15:00:00Z"));
    expect(tela.resumo.falha.q).toBe(0);
    expect(saidas).toEqual([]);
  });

  it("com a fatura: número na fatura, cobrança liberada, a fatura sai de Em aberto e a nota não se exclui", async () => {
    const { d } = await post({ arquivos: [arq(xmlAbrasf({ numero: "122" }))], notas: [{ chave: "0.0", clienteId: "c1", medicaoId: "m1" }] });
    expect(d).toEqual({ importadas: 1, recusadas: [] });
    const n = await gravada();
    expect(n).toMatchObject({ medicaoId: "m1", contaReceberId: "r1", efeitosPendentes: false });
    expect(n.itens.map((i: any) => i.medicaoItemId).sort()).toEqual(["i1", "i2"]);
    const m = await prisma.medicao.findUnique({ where: { id: "m1" }, include: { nfs: true } });
    expect([m.status, m.nfNumero, m.nfs[0].url]).toEqual(["NF_EMITIDA", "122", `/api/fiscal/notas/${n.id}/arquivo?tipo=xml`]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "r1" } })).status).toBe("A_RECEBER");
    const tela = await central.carregarCentral("e1", {}, new Date("2026-10-20T15:00:00Z"));
    expect(tela.resumo.aberto.q).toBe((await prisma.medicao.count({ where: { empresaId: "e1", status: "PC_RECEBIDO", criadoEm: { lt: new Date("2026-11-01") } } })));
    const x = await umaNota.DELETE(new NextRequest("http://x", { method: "DELETE" }), comId(n.id));
    expect([x.status, (await x.json()).erro]).toEqual([409, "A nota importada está vinculada a uma fatura. Use Cancelar nota."]);
    // A mesma fatura não recebe a segunda nota
    const dois = await post({ arquivos: [arq(xmlAbrasf({ numero: "123" }))], notas: [{ chave: "0.0", clienteId: "c1", medicaoId: "m1" }] });
    expect(dois.d).toMatchObject({ importadas: 0, recusadas: [{ motivo: "A fatura escolhida já tem nota ou mudou de valor." }] });
    expect(saidas).toEqual([]);
  });

  it("dois cliques ao mesmo tempo gravam uma nota só", async () => {
    const corpo = { arquivos: [arq(xmlAbrasf({ numero: "122" }))], notas: [{ chave: "0.0", clienteId: "c1", medicaoId: "m1" }] };
    const r = await Promise.all([post(corpo), post(corpo)]);
    expect(r.reduce((s, x) => s + x.d.importadas, 0)).toBe(1);
    expect(await prisma.notaFiscal.count()).toBe(1);
  });

  it("o zip do período leva o XML guardado, sem falar com o emissor", async () => {
    await post({ arquivos: [arq(xmlAbrasf({ numero: "122" }))], notas: [{ chave: "0.0", clienteId: "c1" }] });
    const { montarLote, temNotaNoLote, periodoDoLote } = await import("@/lib/nfse/lote-server");
    const sp = { de: "2026-10-01", ate: "2026-10-31" };
    expect(await temNotaNoLote("e1", periodoDoLote(sp))).toBe(true);
    const l = await montarLote("e1", sp);
    expect(l.faltas).toEqual([]);
    expect(Buffer.from(l.zip).toString("latin1")).toMatch(/122[^/]*\.xml/);
    expect(saidas).toEqual([]);
  });

  it("empresa e permissão: cliente de outra empresa não vale; sem Fiscal = 403; sem Faturas não vincula", async () => {
    const arquivos = [arq(xmlAbrasf({ numero: "122" }))];
    expect((await post({ arquivos, notas: [{ chave: "0.0", clienteId: "c2" }] })).d).toMatchObject({ importadas: 0, recusadas: [{ motivo: "Escolha o cliente." }] });
    logar(SO_FISCAL);
    expect((await post({ arquivos })).d.linhas[0].faturas).toEqual([]);
    expect((await post({ arquivos, notas: [{ chave: "0.0", clienteId: "c1", medicaoId: "m1" }] })).status).toBe(403);
    logar(SO_MEDICOES);
    expect((await post({ arquivos })).status).toBe(403);
    logar(FISCAL);
    expect((await post({ arquivos: [] })).status).toBe(400);
  });
});

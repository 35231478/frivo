/**
 * Empenhos do contrato público, com as rotas e o PostgreSQL reais: cadastrar com arquivo, ligar a fatura pelo pedido e pela
 * ficha, o saldo, a exclusão recusada, a glosa, e nada para o contrato particular nem para outra empresa. Massa fictícia.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/contrato-empenhos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_empenho_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: FormData | object) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const init = corpo instanceof FormData ? { method: metodo, body: corpo } : { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo && JSON.stringify(corpo) };
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", init as never), { params: Promise.resolve(params) });
  return { status: res.status, tipo: res.headers.get("content-type") ?? "", json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}
const form = (x: Record<string, string>, arquivo?: File) => { const f = new FormData(); for (const [k, v] of Object.entries({ numero: "2027NE000123", tipo: "ESTIMATIVO", data: "2027-01-15", valor: "2500", valorAnulado: "", observacao: "", ...x })) f.set(k, v); if (arquivo) f.set("arquivo", arquivo); return f; };
const pdf = () => new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"], "empenho.pdf", { type: "application/pdf" });
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("empenhos do contrato público (PostgreSQL real)", () => {
  let prisma: any, server: typeof import("@/lib/contratos/empenhos-server"), id = "";
  let seq = 0;
  const contrato = (n: string, clienteId: string, empresaId = "e1") => prisma.contrato.create({ data: { id: n, empresaId, clienteId, numero: `CT-${n}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1000, dataInicio: new Date("2027-01-11"), dataFim: new Date("2028-01-10") } });
  const fatura = async (contratoId: string, clienteId: string, x = {}) => (await prisma.medicao.create({ data: { empresaId: "e1", clienteId, contratoId, numero: `MED-${++seq}`, tokenPublico: `t${seq}`, tipo: "MENSAL_FIXO", status: "PC_RECEBIDO", mes: seq, ano: 2027, valorTotal: 1000, valorLiquido: 1000, ...x } })).id as string;
  const ler = (m: string) => prisma.medicao.findUnique({ where: { id: m }, select: { status: true, pcNumero: true, empenhoId: true, glosaMotivo: true } });
  const saldo = async () => (await server.listarEmpenhos("e1", "pub1")).find((e) => e.id === id)!;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    server = await import("@/lib/contratos/empenhos-server");
    for (const e of ["e1", "e2"]) await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: `12.345.678/0001-${e}`, email: `${e}@x.com` } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "pub", empresaId: "e1", nome: "Prefeitura Fictícia", cpfCnpj: "11.111.111/0001-11", orgaoPublico: true, exigePcAntesNf: true },
      { id: "part", empresaId: "e1", nome: "Padaria Fictícia", cpfCnpj: "22.222.222/0001-22" },
    ] });
    await contrato("pub1", "pub"); await contrato("pub2", "pub"); await contrato("part1", "part");
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("cadastra com o arquivo e abre o arquivo; o número não repete no contrato, mas vale em outro", async () => {
    const r = await chamar("contratos/[id]/empenhos", "POST", { id: "pub1" }, form({}, pdf()));
    expect(r.status, JSON.stringify(r.json)).toBe(201); id = r.json.id;
    expect(await saldo()).toMatchObject({ numero: "2027NE000123", valor: 2500, saldo: 2500, arquivoNome: "empenho.pdf", faturas: [] });
    expect((await chamar("contratos/[id]/empenhos/[empenhoId]/arquivo", "GET", { id: "pub1", empenhoId: id })).tipo).toContain("pdf");
    const de_novo = await chamar("contratos/[id]/empenhos", "POST", { id: "pub1" }, form({}));
    expect(de_novo.status).toBe(409); expect(de_novo.json.campos.numero).toBeTruthy();
    expect((await chamar("contratos/[id]/empenhos", "POST", { id: "pub2" }, form({}))).status).toBe(201);
  });

  it("contrato particular e de outra empresa: não tem empenho", async () => {
    expect((await chamar("contratos/[id]/empenhos", "POST", { id: "part1" }, form({}))).status).toBe(409);
    expect(await server.empenhosParaVer("e1", { id: "part1", cliente: { orgaoPublico: false } })).toBeNull();
    const m = await fatura("part1", "part");
    expect(await server.empenhoNaFatura("e1", { ...(await prisma.medicao.findUnique({ where: { id: m } })), valorLiquido: 900 })).toBeNull();
    expect((await chamar("medicoes/[id]/empenho", "PUT", { id: m }, { empenhoId: id })).status).toBe(404);
    expect(await server.arquivoDoEmpenho("e2", "pub1", id)).toBeNull();
  });

  it("informar o pedido com o número do empenho liga a fatura e tira do saldo", async () => {
    const m = await fatura("pub1", "pub", { status: "AGUARDANDO_PC" });
    const { faturaSemOrigem } = await import("@/lib/pedido-cliente/server");
    expect((await faturaSemOrigem("e1", m))?.empenhos).toEqual([{ numero: "2027NE000123", saldo: 2500 }]);
    const r = await chamar("pedidos-cliente", "POST", {}, { numero: "2027NE000123", medicaoId: m });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await ler(m)).toMatchObject({ status: "PC_RECEBIDO", pcNumero: "2027NE000123", empenhoId: id });
    expect(await saldo()).toMatchObject({ faturado: 1000, saldo: 1500 });
  });

  it("pela ficha da fatura: a que espera o pedido segue; a que já tem outro número digitado o mantém; desligar devolve o saldo", async () => {
    const espera = await fatura("pub1", "pub", { status: "AGUARDANDO_PC" }), semNumero = await fatura("pub1", "pub"), comNumero = await fatura("pub1", "pub", { pcNumero: "OF 88/2027" });
    for (const m of [espera, semNumero, comNumero]) expect((await chamar("medicoes/[id]/empenho", "PUT", { id: m }, { empenhoId: id })).status).toBe(200);
    expect(await ler(espera)).toMatchObject({ status: "PC_RECEBIDO", pcNumero: "2027NE000123", empenhoId: id });
    expect(await ler(semNumero)).toMatchObject({ pcNumero: "2027NE000123", empenhoId: id });
    expect(await ler(comNumero)).toMatchObject({ pcNumero: "OF 88/2027", empenhoId: id });
    expect((await saldo()).saldo).toBe(-1500); // passa do empenho: avisa, não trava
    for (const m of [semNumero, comNumero]) await chamar("medicoes/[id]/empenho", "PUT", { id: m }, { empenhoId: null });
    expect(await ler(semNumero)).toMatchObject({ pcNumero: null, empenhoId: null });
    expect(await ler(comNumero)).toMatchObject({ pcNumero: "OF 88/2027", empenhoId: null });
    expect((await saldo()).saldo).toBe(500);
  });

  it("empenho com fatura não se exclui; a anulação sai do saldo; o sem fatura se exclui", async () => {
    expect((await chamar("contratos/[id]/empenhos/[empenhoId]", "DELETE", { id: "pub1", empenhoId: id })).status).toBe(409);
    expect((await chamar("contratos/[id]/empenhos/[empenhoId]", "PUT", { id: "pub1", empenhoId: id }, form({ valorAnulado: "300" }))).status).toBe(200);
    expect(await saldo()).toMatchObject({ valorAnulado: 300, saldo: 200, arquivoNome: "empenho.pdf" });
    const novo = (await chamar("contratos/[id]/empenhos", "POST", { id: "pub1" }, form({ numero: "2027NE000999" }))).json.id;
    expect((await chamar("contratos/[id]/empenhos/[empenhoId]", "DELETE", { id: "pub1", empenhoId: novo })).status).toBe(200);
  });

  it("empenho só com fatura cancelada se exclui; o número corrigido vai para a fatura sem nota", async () => {
    const novo = async (numero: string) => (await chamar("contratos/[id]/empenhos", "POST", { id: "pub2" }, form({ numero }))).json.id as string;
    const errado = await novo("2027NE00077"), cancelada = await fatura("pub2", "pub"), mantem = await fatura("pub2", "pub", { pcNumero: "OF 9/2027" }), sem = await fatura("pub2", "pub");
    for (const m of [cancelada, mantem, sem]) await chamar("medicoes/[id]/empenho", "PUT", { id: m }, { empenhoId: errado });
    expect((await chamar("contratos/[id]/empenhos/[empenhoId]", "PUT", { id: "pub2", empenhoId: errado }, form({ numero: "2027NE000777" }))).status).toBe(200);
    expect(await ler(sem)).toMatchObject({ pcNumero: "2027NE000777" });
    expect(await ler(mantem)).toMatchObject({ pcNumero: "OF 9/2027" });
    for (const m of [mantem, sem]) await chamar("medicoes/[id]/empenho", "PUT", { id: m }, { empenhoId: null });
    await prisma.medicao.update({ where: { id: cancelada }, data: { status: "CANCELADA" } });
    expect((await chamar("contratos/[id]/empenhos/[empenhoId]", "DELETE", { id: "pub2", empenhoId: errado })).status).toBe(200);
    expect(await ler(cancelada)).toMatchObject({ status: "CANCELADA", empenhoId: null });
  });

  it("glosa dada em %: a mesma na fatura e no quadro Execução do contrato", async () => {
    const { execucaoParaVer } = await import("@/lib/contratos/execucao-server");
    const m = await fatura("pub2", "pub", { mes: 3, descontoPercent: 10, valorLiquido: 900 });
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "pub", contratoId: "pub2", medicaoId: m, numero: "CR-GL", descricao: "Mensalidade", valor: 900, status: "A_RECEBER", dataVencimento: new Date("2027-04-10T00:00:00Z"), refAno: 2027, refMes: 3 } });
    const c = await prisma.contrato.findUnique({ where: { id: "pub2" }, include: { itens: true, cliente: { select: { orgaoPublico: true } } } });
    expect((await server.empenhoNaFatura("e1", await prisma.medicao.findUnique({ where: { id: m } })))?.glosa).toBe(100);
    expect(await execucaoParaVer("e1", c, [])).toMatchObject({ faturado: 900, glosa: 100 });
  });

  it("aprovar a fatura que já saiu de um empenho não volta a esperar o pedido", async () => {
    const { situacaoDaFaturaAprovada } = await import("@/lib/pedido-cliente/server");
    const m = await fatura("pub1", "pub", { status: "AGUARDANDO_APROVACAO" });
    expect((await situacaoDaFaturaAprovada(m)).status).toBe("AGUARDANDO_PC");
    await chamar("medicoes/[id]/empenho", "PUT", { id: m }, { empenhoId: id });
    expect((await situacaoDaFaturaAprovada(m)).status).toBe("PC_RECEBIDO");
  });

  it("a glosa mostra o motivo só além do desconto do contrato; gravar o motivo não mexe no empenho", async () => {
    const m = await fatura("pub2", "pub", { valorLiquido: 880, descontoValor: 120 });
    const na = async () => server.empenhoNaFatura("e1", await prisma.medicao.findUnique({ where: { id: m } }));
    expect(await na()).toMatchObject({ glosa: 120, glosaMotivo: null, atual: null });
    await chamar("medicoes/[id]/empenho", "PUT", { id: m }, { glosaMotivo: " Visita não realizada " });
    expect(await na()).toMatchObject({ glosaMotivo: "Visita não realizada", atual: null });
  });
});

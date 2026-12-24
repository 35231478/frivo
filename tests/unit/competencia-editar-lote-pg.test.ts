/**
 * COMPETÊNCIA › EDITAR LANÇAMENTO(S) — PostgreSQL real e rotas reais. A edição em lote das listas, com receitas e
 * despesas juntas: cada conta passa pelo Editar dela, então a do mês fechado, a conciliada e a que tem nota emitida
 * ficam como estavam, com o motivo no aviso, e as outras gravam, com a mudança no histórico.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { avisoDoEditarLote, editarPartes, type CamposEditarLote } from "@/lib/financeiro/editar-lote";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_competencia_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.setConfig({ testTimeout: 90_000 });

const D = (d: string) => new Date(`${d}T12:00:00.000Z`);
const NADA: CamposEditarLote = { pessoaId: "", competencia: "", categoriaId: "", centroCustoId: "", observacao: "" };
async function chamar(rota: string, metodo: string, corpo?: unknown, id?: string) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  return mod[metodo](
    new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }),
    { params: Promise.resolve({ id }) },
  ) as Promise<Response>;
}

describe.skipIf(!URL_PG)("Competência: Editar lançamento(s) (PostgreSQL real)", () => {
  let prisma: any;
  const fetchOriginal = globalThis.fetch;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    // A tela grava pelo fetch; aqui ele cai na rota de verdade
    globalThis.fetch = (async (u: string, o: RequestInit) => {
      const [, lista, id] = /^\/api\/(contas-receber|contas-pagar)\/([^/]+)$/.exec(u)!;
      return chamar(`${lista}/[id]`, o.method!, JSON.parse(o.body as string), id);
    }) as any;
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Exemplo", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.cliente.createMany({ data: ["c1", "c2"].map((id) => ({ id, empresaId: "e1", nome: `Cliente ${id}`, cpfCnpj: id === "c1" ? "11222333000181" : "11444777000161" })) });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Friopeças" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "rec1", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA" }, { id: "rec2", empresaId: "e1", nome: "Instalação", tipo: "RECEITA" },
      { id: "des1", empresaId: "e1", nome: "Peças", tipo: "DESPESA" }, { id: "des2", empresaId: "e1", nome: "Ferramentas", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.create({ data: { id: "cc1", empresaId: "e1", nome: "Obra Alfa" } });
    const receber = (id: string, dia: string, extra = {}) => prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: `Receita ${id}`, valor: 100, status: "A_RECEBER", categoriaId: "rec1", dataCompetencia: D(dia), dataVencimento: D(dia), ...extra } });
    const pagar = (id: string, dia: string, extra = {}) => prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: `CP-${id}`, fornecedor: "Friopeças", fornecedorId: "f1", descricao: `Despesa ${id}`, valorTotal: 50, valorPago: 0, saldoRestante: 50, status: "PENDENTE", categoriaId: "des1", dataCompetencia: D(dia), dataVencimento: D(dia), ...extra } });
    await receber("aberta", "2026-03-10");
    await receber("comnota", "2026-03-11");
    await receber("conciliada", "2026-03-12", { status: "RECEBIDO", valorRecebido: 100, contaBancariaId: "cb1" });
    await receber("fechada", "2026-02-10");
    await pagar("despesa", "2026-03-13");
    await pagar("despesafechada", "2026-02-13");
    await prisma.notaFiscal.create({ data: { empresaId: "e1", clienteId: "c1", contaReceberId: "comnota", origem: "AVULSA", ambiente: "HOMOLOGACAO", status: "CONCLUIDO", grupo: "g", valorServicos: 100, discriminacao: "x", tomadorCpfCnpj: "11222333000181", tomadorNome: "C" } });
    const rec = await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "conciliada", valor: 100, data: D("2026-03-12"), contaBancariaId: "cb1" } });
    const imp = await prisma.extratoImportacao.create({ data: { empresaId: "e1", contaBancariaId: "cb1", arquivoNome: "x.ofx" } });
    const item = await prisma.extratoItem.create({ data: { empresaId: "e1", contaBancariaId: "cb1", importacaoId: imp.id, data: D("2026-03-12"), valor: 100, descricao: "PIX", idBanco: "x1" } });
    await prisma.conciliacao.create({ data: { empresaId: "e1", extratoItemId: item.id, recebimentoId: rec.id } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-20T15:00:00.000Z"));
    expect((await chamar("contador/fechamento", "POST", { mes: "2026-02", acao: "FECHAR" })).status).toBe(200);
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    globalThis.fetch = fetchOriginal;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const partes = (receber: string[], pagar: string[]) => [
    { tipo: "receber" as const, contas: receber.map((id) => ({ id, numero: `CR-${id}` })) }, { tipo: "pagar" as const, contas: pagar.map((id) => ({ id, numero: `CP-${id}` })) },
  ];
  const TODAS = partes(["aberta", "comnota", "conciliada", "fechada"], ["despesa", "despesafechada"]);
  const motivos = (r: { ignoradas: { id: string; motivo: string }[] }) => Object.fromEntries(r.ignoradas.map((x) => [x.id, x.motivo]));
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id } });

  it("categoria de cada lado e o centro: o mês fechado e a conciliada recusam; as outras gravam, com histórico", async () => {
    const comum = { ...NADA, centroCustoId: "cc1" };
    const r = await editarPartes(TODAS, { receber: { ...comum, categoriaId: "rec2" }, pagar: { ...comum, categoriaId: "des2" } }, []);
    expect(r.feitas.map((x) => x.id)).toEqual(["aberta", "comnota", "despesa"]);
    const m = motivos(r);
    expect(Object.keys(m)).toEqual(["conciliada", "fechada", "despesafechada"]);
    expect(m.conciliada).toMatch(/^Lançamento conciliado com o extrato/);
    expect([m.fechada, m.despesafechada].every((x) => x.startsWith("Fevereiro de 2026 está fechado"))).toBe(true);
    expect(avisoDoEditarLote(r).texto).toMatch(/^3 contas editadas\.\n3 com aviso: /);
    expect([(await conta("aberta")).categoriaId, (await conta("conciliada")).categoriaId, (await conta("fechada")).centroCustoId]).toEqual(["rec2", "rec1", null]);
    expect(await prisma.contaPagar.findUnique({ where: { id: "despesa" }, select: { categoriaId: true, centroCustoId: true } })).toEqual({ categoriaId: "des2", centroCustoId: "cc1" });
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: "aberta" } })).toBeGreaterThan(0);
    expect(await prisma.contaPagarEvento.count({ where: { contaPagarId: "despesa" } })).toBeGreaterThan(0);
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: { in: ["conciliada", "fechada"] } } })).toBe(0);
  });

  it("levar a competência para o mês fechado é recusado em todas; para um mês aberto, grava", async () => {
    const com = (competencia: string) => ({ receber: { ...NADA, competencia }, pagar: { ...NADA, competencia } });
    const fechado = await editarPartes(partes(["aberta"], ["despesa"]), com("2026-02-15"), []);
    expect([fechado.feitas, fechado.ignoradas.length, fechado.mudou]).toEqual([[], 2, false]);
    const aberto = await editarPartes(partes(["aberta"], ["despesa"]), com("2026-01-15"), []);
    expect(aberto.ignoradas).toEqual([]);
    expect((await conta("aberta")).dataCompetencia.toISOString().slice(0, 10)).toBe("2026-01-15");
  });

  it("trocar o cliente: a conta com nota emitida recusa; as despesas, sem nada preenchido, ficam fora da conta", async () => {
    const r = await editarPartes(TODAS, { receber: { ...NADA, pessoaId: "c2" }, pagar: NADA }, []);
    expect(motivos(r).comnota).toBe("Nota fiscal emitida para este cliente.");
    expect(r.feitas.map((x) => x.id)).toEqual(expect.arrayContaining(["aberta"]));
    expect(r.feitas.length + r.ignoradas.length).toBe(4);
    expect([(await conta("aberta")).clienteId, (await conta("comnota")).clienteId, (await conta("conciliada")).clienteId]).toEqual(["c2", "c1", "c1"]);
  });
});

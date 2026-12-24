/**
 * VÁRIOS REEMBOLSOS PAGOS DE UMA VEZ (decisão do dono do produto, 12/12, regra 2): o lote do Contas a pagar,
 * "Definir como pago", já serve para as contas de reembolso — rotas reais, Prisma real, PostgreSQL real (dados
 * fictícios). O fluxo inteiro:
 *  (a) a Ana tem duas despesas aprovadas no grupo dela e o Bruno uma: o lote paga as duas contas de reembolso juntas,
 *      cada uma pelo saldo inteiro, na conta escolhida; a conta da despesa paga pela empresa (já paga) fica de fora,
 *      com o motivo; no escritório o reembolso aparece pago e, no app, as despesas viram "Reembolsada";
 *  (b) depois do pagamento, a próxima despesa aprovada da Ana abre outra conta de reembolso (a paga não recebe mais
 *      nada);
 *  (c) "Definir como em aberto" no lote estorna os dois pagamentos e as despesas voltam para "Aprovada".
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_teste" npx vitest run tests/unit/reembolso-lote-pagar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";

vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_reemb_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/push/servidor")>()), usuariosComAparelho: vi.fn(async () => []), enviarPush: vi.fn(async () => ({ enviados: 0 })) }));

const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@clima.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HOJE = chaveHojeBR();
const ONTEM = (() => { const d = new Date(`${HOJE}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();

describe.skipIf(!URL_PG)("vários reembolsos pagos de uma vez pelo lote do Contas a pagar (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const aprovar = (id: string, corpo: unknown = {}) => chamar("despesas-campo/[id]/aprovar", "POST", { id }, corpo);
  const lote = (corpo: unknown) => chamar("contas-pagar/lote", "POST", {}, corpo);
  const nova = async (o: { tecnicoId?: string; valor: number; pagamento?: string; meio?: string | null }) => {
    const d = await prisma.despesaCampo.create({
      data: {
        empresaId: "e1", tecnicoId: o.tecnicoId ?? "tA", usuarioId: "uT", categoria: "COMBUSTIVEL", valor: o.valor,
        data: diaCivilDeChave(ONTEM)!, pagamento: o.pagamento ?? "PROPRIO", pagamentoMeio: o.meio ?? null,
        clientId: `des-${++seq}`, ordemServicoId: "osA", atividadeId: "aA", criadoEm: new Date(), foto: { create: { conteudo: FOTO } },
      },
      select: { id: true },
    });
    return d.id as string;
  };
  const conta = (id: string) => prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: true } });
  /** Por despesa: a situação do reembolso na tela do escritório e a situação na lista do colaborador no app */
  const situacoes = async () => {
    const r = await chamar("despesas-campo", "GET", {}, undefined, "?status=APROVADA");
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const escritorio = new Map<string, string>(r.json.despesas.map((d: { id: string; reembolso: { status: string } | null }) => [d.id, d.reembolso?.status ?? "-"]));
    const { despesasDoColaborador } = await import("@/lib/execucao/despesas");
    const app = new Map<string, string>();
    for (const tecnicoId of ["tA", "tB"]) {
      for (const d of (await despesasDoColaborador({ empresaId: "e1", usuarioId: "uT", escopo: { tecnicoId } } as any)) ?? []) if (d.id) app.set(d.id, d.situacao);
    }
    return (id: string) => `${escritorio.get(id)}/${app.get(id)}`;
  };

  /** Os ids da lista com o filtro de reembolso (o "A pagar" e o "Histórico de pagamentos" do Field) */
  const doFiltro = async (reembolso: string) => {
    const r = await chamar("despesas-campo", "GET", {}, undefined, `?status=APROVADA&reembolso=${reembolso}`);
    expect(r.json.total).toBe(r.json.despesas.length);
    return r.json.despesas.map((d: { id: string }) => d.id).sort();
  };

  let grupoAna = "", grupoBruno = "", contaEmpresa = "";
  const despesasAna: string[] = [];
  let despesaBruno = "";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["despesas-campo/[id]/aprovar", "despesas-campo", "contas-pagar/lote"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@clima.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", reembolsoConfig: { centroCustoId: "cc1" } } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Técnico", email: "uT@clima.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tA", empresaId: "e1", nome: "Ana Lima", cpf: "529.982.247-25", telefone: "31988880101", pixTipo: "CPF", pixChave: "52998224725" },
      { id: "tB", empresaId: "e1", nome: "Bruno Reis", cpf: "111.444.777-35", telefone: "31988880102", pixTipo: "EMAIL", pixChave: "bruno@clima.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181" } });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-L1", clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "tA", status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    await prisma.categoriaFinanceira.create({ data: { id: "cfComb", empresaId: "e1", nome: "Combustível de campo", tipo: "DESPESA" } });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { despesasCampoCategorias: { COMBUSTIVEL: "cfComb" } } });
    await prisma.centroCusto.create({ data: { id: "cc1", empresaId: "e1", nome: "Campo" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbBanco", empresaId: "e1", nome: "Inter PJ", tipo: "CORRENTE", padrao: true },
      { id: "cbCaixa", empresaId: "e1", nome: "Caixa da loja", tipo: "CAIXA" },
    ] });

    comoEscritorio();
    for (const valor of [40, 60.5]) {
      const id = await nova({ valor });
      despesasAna.push(id);
      const r = await aprovar(id);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      grupoAna ||= r.json.contaPagarId;
      expect(r.json.contaPagarId).toBe(grupoAna);
    }
    despesaBruno = await nova({ tecnicoId: "tB", valor: 70 });
    const rb = await aprovar(despesaBruno);
    expect(rb.status, JSON.stringify(rb.json)).toBe(200);
    grupoBruno = rb.json.contaPagarId;
    const emp = await nova({ valor: 33, pagamento: "EMPRESA", meio: "DINHEIRO" });
    const re = await aprovar(emp, { contaBancariaId: "cbCaixa" });
    expect(re.status, JSON.stringify(re.json)).toBe(200);
    contaEmpresa = re.json.contaPagarId;
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("(a) o lote paga os reembolsos da Ana e do Bruno juntos; a conta já paga fica de fora; as despesas viram Reembolsada no app", async () => {
    comoEscritorio();
    expect(new Set([grupoAna, grupoBruno, contaEmpresa]).size).toBe(3);
    expect(await conta(grupoAna)).toMatchObject({ status: "PENDENTE", tecnicoId: "tA", reembolsoTipo: "AGRUPADO" });
    expect(Number((await conta(grupoAna)).saldoRestante)).toBe(100.5);
    const antes = await situacoes();
    expect([...despesasAna, despesaBruno].map(antes)).toEqual(Array(3).fill("PENDENTE/APROVADA"));

    // a paga pela empresa não é reembolso: fora dos dois lados do filtro
    const reembolsos = [...despesasAna, despesaBruno].sort();
    expect(await doFiltro("a-pagar")).toEqual(reembolsos);
    expect(await doFiltro("pago")).toEqual([]);

    const r = await lote({ acao: "baixar", ids: [grupoAna, grupoBruno, contaEmpresa], data: HOJE, formaPagamento: "PIX", contaBancariaId: "cbBanco" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.feitas.map((f: { id: string }) => f.id).sort()).toEqual([grupoAna, grupoBruno].sort());
    expect(r.json.ignoradas).toEqual([expect.objectContaining({ id: contaEmpresa, motivo: "Esta conta já foi paga. Atualize a página." })]);
    expect(r.json.total).toBe(170.5);

    for (const [id, valor] of [[grupoAna, 100.5], [grupoBruno, 70]] as const) {
      const c = await conta(id);
      expect(c.status).toBe("PAGO_TOTAL");
      expect(Number(c.saldoRestante)).toBe(0);
      expect(c.pagamentos).toHaveLength(1);
      expect(c.pagamentos[0]).toMatchObject({ contaBancariaId: "cbBanco", formaPagamento: "PIX", observacao: "Baixa em lote", usuarioId: "uA" });
      expect(Number(c.pagamentos[0].valor)).toBe(valor);
    }
    // A conta paga pela empresa não ganhou outro pagamento
    expect((await conta(contaEmpresa)).pagamentos).toHaveLength(1);

    const depois = await situacoes();
    expect([...despesasAna, despesaBruno].map(depois)).toEqual(Array(3).fill("PAGO_TOTAL/REEMBOLSADA"));
    expect(await doFiltro("a-pagar")).toEqual([]);
    expect(await doFiltro("pago")).toEqual(reembolsos);
  });

  it("(b) a próxima despesa da Ana, aprovada depois do pagamento, abre outra conta de reembolso", async () => {
    comoEscritorio();
    const id = await nova({ valor: 15 });
    const r = await aprovar(id);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.contaPagarId).not.toBe(grupoAna);
    expect(await doFiltro("a-pagar")).toEqual([id]);
    const nova2 = await conta(r.json.contaPagarId);
    expect(nova2).toMatchObject({ status: "PENDENTE", tecnicoId: "tA", reembolsoTipo: "AGRUPADO" });
    expect(Number(nova2.saldoRestante)).toBe(15);
    // A paga continua com o mesmo valor e só as duas despesas de antes
    expect(Number((await conta(grupoAna)).valorTotal)).toBe(100.5);
    expect(await prisma.despesaCampo.count({ where: { reembolsoContaId: grupoAna } })).toBe(2);
  });

  it("(c) Definir como em aberto no lote estorna os dois pagamentos e as despesas voltam para Aprovada", async () => {
    comoEscritorio();
    const r = await lote({ acao: "emAberto", ids: [grupoAna, grupoBruno], motivo: "Pago na conta errada" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.feitas).toHaveLength(2);
    expect(r.json.total).toBe(170.5);
    for (const id of [grupoAna, grupoBruno]) {
      const c = await conta(id);
      expect(c.status).not.toBe("PAGO_TOTAL");
      expect(Number(c.valorPago)).toBe(0);
    }
    const s = await situacoes();
    expect([...despesasAna, despesaBruno].map(s)).toEqual(Array(3).fill("PENDENTE/APROVADA"));
  });
});

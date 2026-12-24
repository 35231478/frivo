/**
 * Varredura 16/12 do Financeiro, Painel financeiro (docs/varredura-16-12/financeiro.md, itens 6, 7 e 8), em PostgreSQL
 * real (schema descartável), com as páginas de verdade:
 *  - 6: a previsão que vence hoje está em "Vencem hoje" no Painel, no card da lista e no filtro que o link abre; cada
 *    conta em aberto cai num card só, e os cards somam as linhas da lista;
 *  - 7: "Recebido este mês" conta as contas que a lista do link mostra (pelo dia do recebimento: a que vence em
 *    janeiro e foi recebida hoje entra; a parcial também; a que recebeu duas vezes conta uma vez; o estorno não);
 *  - 8: "A receber/pagar este mês" abrem as contas em aberto do mês (card Em aberto), as mesmas que o card conta.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/varredura-16-12-painel-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_painel_1612_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Agora": 16/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-16T15:00:00.000Z");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/" }));

const ABERTOS = ["VENCIDO", "VENCE_HOJE", "A_VENCER"] as const;
const CARDS = [...ABERTOS, "RECEBIDO", "PERDA"] as const;

describe.skipIf(!URL_PG)("Varredura 16/12: os números do Painel e as listas que eles abrem (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/(dashboard)/financeiro/page");
    await import("@/app/(dashboard)/financeiro/contas-receber/page");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Mercado Norte", cpfCnpj: "11222333000262" },
    ] });

    const cr = (id: string, valor: number, status: string, venc: string, dados: Record<string, unknown> = {}) =>
      prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: `Conta ${id}`, valor, status, dataVencimento: dia(venc), ...dados } });
    const receber = (contaReceberId: string, valor: number, data: string, dados: Record<string, unknown> = {}) =>
      prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId, valor, data: dia(data), ...dados } });
    // Item 6: a previsão da medição que vence hoje (a CR-954 da varredura) e as outras previsões
    await cr("prev-hoje", 380, "PREVISTO", "2026-12-16");
    await cr("prev-fut", 100, "PREVISTO", "2026-12-28");
    await cr("prev-pass", 70, "PREVISTO", "2026-12-05");
    await cr("ar-hoje", 50, "A_RECEBER", "2026-12-16");
    await cr("ar-fut", 200, "A_RECEBER", "2026-12-20");
    await cr("ar-pass", 20, "A_RECEBER", "2026-12-10");
    await cr("atr", 10, "ATRASADO", "2026-12-02");
    await cr("perda", 400, "PERDA", "2026-12-08", { valorRecebido: 100, valorPerda: 300 });
    await cr("canc", 100, "CANCELADO", "2026-12-22");
    // Item 7: recebida no dia do vencimento; a da medição que vence em janeiro e foi recebida hoje (a MED-1); a antiga
    // sem recebimento gravado; a parcial; a que recebeu duas vezes no mês; a de recebimento estornado; a de novembro
    await cr("rec", 2650, "RECEBIDO", "2026-12-04", { valorRecebido: 2650, dataRecebimento: dia("2026-12-04") });
    await receber("rec", 2650, "2026-12-04");
    await cr("rec-jan", 2450, "RECEBIDO", "2027-01-01", { valorRecebido: 2450, dataRecebimento: dia("2026-12-16") });
    await receber("rec-jan", 2450, "2026-12-16");
    await cr("rec-antiga", 500, "RECEBIDO", "2026-11-30", { dataRecebimento: dia("2026-12-03") });
    await cr("parcial", 1000, "A_RECEBER", "2026-12-29", { valorRecebido: 400 });
    await receber("parcial", 400, "2026-12-16");
    await cr("duas", 900, "A_RECEBER", "2026-12-31", { valorRecebido: 600 });
    await receber("duas", 300, "2026-12-05");
    await receber("duas", 300, "2026-12-12");
    await cr("estorno", 300, "A_RECEBER", "2026-12-30");
    await receber("estorno", 300, "2026-12-10", { estornadoEm: new Date("2026-12-11T13:00:00.000Z") });
    await cr("rec-nov", 800, "RECEBIDO", "2026-11-20", { valorRecebido: 800, dataRecebimento: dia("2026-11-20") });
    await receber("rec-nov", 800, "2026-11-20");
    // Outra empresa: não entra em nada
    await prisma.contaReceber.create({ data: { id: "x1", empresaId: "e2", clienteId: "c2", numero: "CR-x1", descricao: "Outra empresa", valor: 999, status: "PREVISTO", dataVencimento: dia("2026-12-16") } });

    const cp = (id: string, valorTotal: number, status: string, venc: string, dados: Record<string, unknown> = {}) =>
      prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: `CP-${id}`, fornecedor: "Refrigeração Polar", descricao: `Despesa ${id}`, valorTotal, saldoRestante: valorTotal, status, dataVencimento: dia(venc), ...dados } });
    await cp("p-hoje", 400, "PENDENTE", "2026-12-16");
    await cp("p-fut", 1100, "PENDENTE", "2026-12-22");
    await cp("p-pass", 90, "VENCIDO", "2026-12-03");
    await cp("p-parcial", 500, "PAGO_PARCIAL", "2026-12-18", { valorPago: 200, saldoRestante: 300 });
    await cp("p-pago", 700, "PAGO_TOTAL", "2026-12-09", { valorPago: 700, saldoRestante: 0 });
    await cp("p-jan", 60, "PENDENTE", "2027-01-05");
    sessao.atual = { user: { id: "u1", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /** As linhas da lista com os filtros da URL (o where e o período da página) */
  const listaReceber = async (sp: Record<string, string>, agora = AGORA) => {
    const { filtroListaReceber } = await import("@/lib/financeiro/lista-receber-server");
    const rows = await prisma.contaReceber.findMany({ where: (await filtroListaReceber("e1", sp, agora)).where, select: { id: true }, orderBy: { id: "asc" } });
    return rows.map((r: { id: string }) => r.id);
  };
  const listaPagar = async (sp: Record<string, string>, agora = AGORA) => {
    const { filtroListaPagar } = await import("@/lib/financeiro/lista-pagar-server");
    const rows = await prisma.contaPagar.findMany({ where: (await filtroListaPagar("e1", sp, agora)).where, select: { id: true }, orderBy: { id: "asc" } });
    return rows.map((r: { id: string }) => r.id);
  };
  const daUrl = (href: string) => Object.fromEntries(new URL(href, "http://x").searchParams);

  it("item 6: a previsão que vence hoje está em Vencem hoje no Painel e na lista que o link abre", async () => {
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { linksPainel } = await import("@/lib/financeiro/painel-links");
    const r = await resumoFinanceiro("e1");
    const lista = await listaReceber(daUrl(linksPainel(AGORA).vencemHojeReceber));
    expect(lista).toEqual(["ar-hoje", "prev-hoje"]);
    expect(r.alertas.vencemHojeReceber).toBe(lista.length);
    expect(await listaPagar(daUrl(linksPainel(AGORA).vencemHojePagar))).toEqual(["p-hoje"]);
    expect(r.alertas.vencemHojePagar).toBe(1);
    expect(r.alertas.vencemHoje).toBe(3);
  });

  it("item 6: cada conta da lista cai num card só (a recebida em parte também em Recebidos), e a regra pura dá o mesmo card", async () => {
    const { cardEmAbertoReceber } = await import("@/lib/financeiro-status");
    const todas = await listaReceber({});
    const porCard = Object.fromEntries(await Promise.all(CARDS.map(async (k) => [k, await listaReceber({ card: k })] as const)));
    expect(porCard).toEqual({
      VENCIDO: ["ar-pass", "atr"],
      VENCE_HOJE: ["ar-hoje", "prev-hoje"],
      A_VENCER: ["ar-fut", "duas", "estorno", "parcial", "prev-fut", "prev-pass"],
      RECEBIDO: ["duas", "parcial", "perda", "rec"],
      PERDA: ["perda"],
    });
    const somados = CARDS.flatMap((k) => (k === "RECEBIDO" ? ["rec"] : porCard[k]));
    expect(new Set(somados).size).toBe(somados.length);
    expect([...somados].sort()).toEqual(todas);
    // Em aberto (o link do "A receber este mês") = os três cards de aberto juntos
    expect(await listaReceber({ card: "EM_ABERTO" })).toEqual(ABERTOS.flatMap((k) => porCard[k]).sort());
    const contas = await prisma.contaReceber.findMany({ where: { id: { in: ABERTOS.flatMap((k) => porCard[k]) } }, select: { id: true, status: true, dataVencimento: true } });
    for (const c of contas) expect([c.id, cardEmAbertoReceber(c.status, c.dataVencimento, AGORA)]).toEqual([c.id, ABERTOS.find((k) => porCard[k].includes(c.id))]);
  });

  it("item 6: a faixa de Contas a receber conta o mesmo (os valores somam o Total do período)", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-receber/page");
    const el: any = await Pagina({ searchParams: Promise.resolve({}) });
    const { resumo } = el.props as { resumo: Record<string, { v: number; q: number }> };
    expect(CARDS.map((k) => resumo[k].q)).toEqual([2, 2, 6, 4, 1]);
    // 30 + 430 + 1.570 + (2.650 + 400 + 600 + 100) + 300
    expect(CARDS.map((k) => resumo[k].v)).toEqual([30, 430, 1570, 3750, 300]);
    expect(resumo.TOTAL.v).toBe(6080);
    expect(resumo.VENCE_HOJE.v).toBe(430);
  });

  it("item 7: Recebido este mês conta as contas que a lista do link mostra, pelo dia do recebimento", async () => {
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { linksPainel } = await import("@/lib/financeiro/painel-links");
    const r = await resumoFinanceiro("e1");
    const lista = await listaReceber(daUrl(linksPainel(AGORA).recebidoMes));
    expect(lista).toEqual(["duas", "parcial", "rec", "rec-antiga", "rec-jan"]);
    expect(r.recebidoMes).toEqual({ valor: 2650 + 2450 + 500 + 400 + 600, qtd: lista.length });
  });

  it("item 8: A receber e A pagar este mês abrem as contas em aberto do mês que o card conta", async () => {
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { linksPainel } = await import("@/lib/financeiro/painel-links");
    const r = await resumoFinanceiro("e1");
    const receber = await listaReceber(daUrl(linksPainel(AGORA).aReceberMes));
    expect(receber).not.toContain("rec");
    expect(r.aReceberMes.qtd).toBe(receber.length);
    // pelo saldo: 380 + 100 + 70 + 50 + 200 + 20 + 10 + (1000 − 400) + (900 − 600) + 300
    expect(r.aReceberMes.contas).toBe(2030);
    const pagar = await listaPagar(daUrl(linksPainel(AGORA).aPagarMes));
    expect(pagar).toEqual(["p-fut", "p-hoje", "p-parcial", "p-pass"]);
    expect(r.aPagarMes).toEqual({ valor: 1100 + 400 + 300 + 90, qtd: pagar.length });
  });

  // Início do dono (24/12): quem deve mais (bloco do Personalizar)
  it("os maiores inadimplentes: os primeiros da tela Inadimplentes, e cada valor é o que a lista do cliente soma", async () => {
    const { dadosInadimplentes } = await import("@/lib/dashboard/inadimplentes-server");
    const { hrefVencidasDoCliente } = await import("@/lib/financeiro/inadimplentes");
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    for (const id of ["m1", "m2", "m3"]) await prisma.cliente.create({ data: { id, empresaId: "e1", nome: `Cliente ${id}`, cpfCnpj: `1122233300${id.slice(1)}` } });
    const conta = (id: string, clienteId: string | null, valor: number, venc: string, dados = {}) =>
      prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId, numero: `CR-${id}`, descricao: id, valor, status: "A_RECEBER", dataVencimento: dia(venc), ...dados } });
    await conta("m1-a", "m1", 5000.1, "2026-11-01"); await conta("m1-b", "m1", 3000, "2026-12-15", { valorRecebido: 999.95 }); // a parcial, pelo que falta
    await conta("m2-a", "m2", 9000, "2026-12-16"); // vence hoje: ainda não deve
    await conta("m2-b", "m2", 7000, "2026-10-01", { status: "CANCELADO" });
    await conta("m3-a", "m3", 6000, "2026-12-01"); await conta("sem", null, 8000, "2026-12-10");
    await conta("m3-b", "m3", 90000, "2026-12-01", { status: "PARCELADO" }); // o total dividido não é cobrança
    const d = await dadosInadimplentes("e1", AGORA), tela = await inadimplentesDaEmpresa("e1", AGORA);
    expect(d.maiores.slice(0, 3).map((c) => [c.clienteId, c.valor, c.dias])).toEqual([[null, 8000, 6], ["m1", 7000.15, 45], ["m3", 6000, 15]]);
    expect(d.clientes).toBe(tela.clientes.length);
    expect(d.maiores.map((c) => [c.nome, c.valor, c.dias, c.parcelas])).toEqual(tela.clientes.slice(0, 3).map((c) => [c.nome, c.total, c.maiorAtraso, c.parcelas.length]));
    expect(await listaReceber(daUrl(hrefVencidasDoCliente("m1")))).toEqual(["m1-a", "m1-b"]);
    expect((await dadosInadimplentes("e2", AGORA)).maiores.some((c) => c.clienteId === "m1")).toBe(false);
    // As contas daqui não entram nas provas seguintes
    await prisma.contaReceber.deleteMany({ where: { id: { in: ["m1-a", "m1-b", "m2-a", "m2-b", "m3-a", "m3-b", "sem"] } } });
  });

  // 18/12: o Painel financeiro virou a Visão geral do Conta Azul. Vencidos, Vencem hoje e Restante do mês contam as
  // mesmas contas que a lista do link mostra, dos dois lados
  it("o Painel financeiro: cada número de A receber e A pagar conta o que a lista do link mostra", async () => {
    const { dadosReceberPagar } = await import("@/lib/dashboard/visao-geral-server");
    const { hrefPagar, hrefReceber } = await import("@/lib/dashboard/visao-geral");
    const d = await dadosReceberPagar("e1", { receber: true }, AGORA);
    for (const p of ["vencidos", "hoje", "restante"] as const) {
      expect([p, d.receber![p].quantidade]).toEqual([p, (await listaReceber(daUrl(hrefReceber(p)))).length]);
      expect([p, d.pagar[p].quantidade]).toEqual([p, (await listaPagar(daUrl(hrefPagar(p)))).length]);
    }
    // a previsão que vence hoje está em Vencem hoje, como na faixa da lista
    expect(await listaReceber(daUrl(hrefReceber("hoje")))).toEqual(["ar-hoje", "prev-hoje"]);
    expect(d.receber!.hoje.valor).toBe(430);
  });

  // Início do dono (24/12): o que vence amanhã, também no último dia do mês e do ano, quando o Restante do mês é zero
  it("Amanhã: o dia seguinte dos dois lados, igual à lista que abre, também na virada do mês e do ano", async () => {
    const { dadosReceberPagar } = await import("@/lib/dashboard/visao-geral-server");
    const { hrefPagarAmanha, hrefReceberAmanha } = await import("@/lib/dashboard/visao-geral");
    const receber = (id: string, valor: number, venc: string, dados = {}) =>
      prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: id, valor, status: "A_RECEBER", dataVencimento: dia(venc), ...dados } });
    const pagar = (id: string, valorTotal: number, venc: string) =>
      prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: `CP-${id}`, fornecedor: "Refrigeração Polar", descricao: id, valorTotal, saldoRestante: valorTotal, status: "PENDENTE", dataVencimento: dia(venc) } });
    await receber("z-ano", 700.1, "2027-01-01"); await receber("z-ano-2", 50.05, "2027-01-01"); await receber("z-ano-3", 900, "2027-01-02");
    await receber("z-cancelada", 80, "2027-01-01", { status: "CANCELADO" });
    await receber("z-mes", 60, "2026-12-01");
    await pagar("z-pagar", 320.4, "2027-01-01");
    const em = async (iso: string) => {
      const agora = new Date(iso), d = await dadosReceberPagar("e1", { receber: true }, agora);
      expect((await listaReceber(daUrl(hrefReceberAmanha(d.amanha)), agora)).length, iso).toBe(d.receber!.amanha.quantidade);
      expect((await listaPagar(daUrl(hrefPagarAmanha(d.amanha)), agora)).length, iso).toBe(d.pagar.amanha.quantidade);
      return { dia: d.amanha, receber: d.receber!.amanha.valor, restante: d.receber!.restante.valor, pagar: d.pagar.amanha.valor };
    };
    expect(await em("2026-12-31T15:00:00.000Z")).toMatchObject({ dia: "2027-01-01", receber: 750.15, pagar: 320.4 });
    // 23h em Brasília já é dia 1º no relógio do servidor: amanhã continua o dia seguinte daqui
    expect(await em("2027-01-01T02:00:00.000Z")).toMatchObject({ dia: "2027-01-01", receber: 750.15 });
    expect(await em("2026-11-30T15:00:00.000Z")).toMatchObject({ dia: "2026-12-01", receber: 60 });
    await em("2026-12-16T15:00:00.000Z");
  });
});

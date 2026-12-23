/**
 * Conferência das saídas (3ª rodada): contas a receber, contas a pagar e faturas. O mesmo valor, calculado à mão antes,
 * em cada canal por onde ele sai: lista, detalhe, cards, planilhas, relação em PDF, inadimplentes, régua e e-mails,
 * portal do cliente, página pública da fatura, pacote do contador e Frivo IA. "Hoje" é 22/12/2026.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/conferencia-saidas-contas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
const correio = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("resend", () => ({
  Resend: class { emails = { send: async (m: any) => { correio.enviados.push(m); return { data: { id: "x" } }; } }; },
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 120_000 });

const AGORA = new Date("2026-12-22T15:00:00.000Z"); // 12h de Brasília
const VIRADA = new Date("2026-12-01T02:30:00.000Z"); // 23h30 de 30/11 em Brasília (já 01/12 em UTC)
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

/*
 * O ESPERADO, à mão.
 * Receber: cada conta [valor, recebido, falta, dias de atraso]
 *   100,00 em 3 = 33,34 + 33,33 + 33,33 (os centavos que sobram na 1ª)
 *   fatura: serviço 800,01 + produto 3 × 66,67 (200,01) = 1.000,02; desconto 50,00; valor da nota 950,02.
 *     Base da retenção = serviço com a parte dele no desconto: 800,01 − 40,00 = 760,01.
 *     ISS 5% = 38,00; IR 1,5% = 11,40; retido 49,40; a pagar pelo cliente 950,02 − 49,40 = 900,62
 */
const RECEBER = {
  parcela1: [33.34, 33.34, 0, 0], parcela2: [33.33, 0, 33.33, 0], parcela3: [33.33, 0, 33.33, 0],
  parcial: [1000, 333.33, 666.67, 1], estornada: [400.1, 0, 400.1, 17],
  renegociada: [800, 100, 0, 0], renegociacao: [710.01, 0, 710.01, 0],
  rateada: [100, 50.01, 49.99, 0], cancelada: [777, 0, 0, 0], encargos: [200.05, 200.05, 0, 0],
  quase1: [5000, 4999, 1, 51], quase2: [900, 890, 10, 37], quase3: [880, 875, 5, 32], quase4: [870, 868, 2, 27],
  fatura: [900.62, 0, 900.62, 2],
} as const;
type Chave = keyof typeof RECEBER;
/** 666,67 + 400,10 + 900,62 + 1 + 10 + 5 + 2 | 33,33 | 33,33 + 49,99 + 710,01 */
const CARDS_RECEBER = { VENCIDO: [1985.39, 7], VENCE_HOJE: [33.33, 1], A_VENCER: [793.33, 3], RECEBIDO: [8348.73, 9], PERDA: [0, 0], TOTAL: [11160.78, 14] };
const ABERTO_RECEBER = 2812.05;
/** 200,05 + juros 10,03 + multa 4,01 − desconto 1,02 − tarifa 2,50 = 210,57: os encargos somam 10,52 ao recebido */
const BAIXADO_RECEBER = 8359.25;
const CLIENTE_A = { vencido: 684.67, qtdVencidas: 5, aberto: 801.32 };
const CLIENTE_B = { vencido: 1300.72, qtdVencidas: 2, aberto: 2010.73 };

const PAGAR = {
  parcela1: [33.34, 33.34, 0], parcela2: [33.33, 0, 33.33], parcela3: [33.33, 0, 33.33], parcial: [1000, 333.33, 666.67],
  estornada: [90.1, 0, 90.1], cancelada: [333, 0, 0], rateada: [100, 50.01, 49.99], juros: [515.01, 515.01, 0], desconto: [760, 760, 0],
} as const;
const CARDS_PAGAR = { VENCIDO: [756.77, 2], VENCE_HOJE: [33.33, 1], A_VENCER: [83.32, 2], PAGO: [1691.69, 5], TOTAL: [2565.11, 8] };
const ABERTO_PAGAR = 873.42;

const FATURA = { bruto: 1000.02, desconto: 50, nota: 950.02, base: 760.01, iss: 38, ir: 11.4, retido: 49.4, aPagar: 900.62 };

/** O texto escrito no PDF (os nossos saem com o texto em hexadecimal, um trecho por célula) */
async function textoDoPdf(bytes: Uint8Array): Promise<string> {
  const { PDFDocument, PDFRawStream } = await import("pdf-lib");
  const { inflateSync } = await import("node:zlib");
  const doc = await PDFDocument.load(bytes);
  let out = "";
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream)) continue;
    let t = "";
    try { t = inflateSync(o.contents).toString("latin1"); } catch { continue; }
    out += (t.match(/<[0-9A-Fa-f]+>\s*Tj/g) ?? []).map((x) => Buffer.from(x.slice(1, x.indexOf(">")), "hex").toString("latin1")).join(" ") + " ";
  }
  return out;
}

const banco = bancoDeTeste("teste_saidas_contas");
const E = "e1", U = "u1";

describe.skipIf(!URL_PG)("saídas: contas a receber, contas a pagar e faturas (PostgreSQL real)", () => {
  let prisma: any;
  const cr = {} as Record<Chave | "lancamento" | "excluida", string>;
  const cp = {} as Record<keyof typeof PAGAR, string>;
  let medicaoId = "", tokenFatura = "", aguardando = { portal: "", inicio: "", publico: "", ia: null as any };
  let aposEditar = 0;

  const rota = async (caminho: string, metodo: string, params: Record<string, string>, corpo?: unknown, query = "") => {
    const mod = await import(/* @vite-ignore */ `@/app/api/${caminho}/route`);
    const req = new NextRequest(`http://localhost/api/x?${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    return res;
  };
  const ok = async (r: Response) => { const j = await r.json(); expect(r.status, JSON.stringify(j)).toBeLessThan(300); return j; };
  const csv = async (caminho: string, query: string) => {
    const r = await rota(caminho, "GET", {}, undefined, query);
    expect(r.status).toBe(200);
    const linhas = (await r.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
    return linhas.slice(1).map((l) => Object.fromEntries(linhas[0].map((t, i) => [t, l[i]])) as Record<string, string>);
  };
  const num = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));
  const portal = (clienteId: string) => {
    sessao.portal = { user: { id: `ct-${clienteId}`, name: "Contato", email: "c@exemplo.test", clienteId, clienteNome: "Cliente", empresaId: E, papelPortal: "ADMINISTRADOR",
      permissoes: { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true } } };
  };
  const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");
  const telaPortal = async (clienteId: string) => {
    portal(clienteId);
    const { default: Pagina } = await import("@/app/(portal)/portal/(protegido)/financeiro/page");
    return texto(renderToStaticMarkup(await Pagina()));
  };
  const ia = async (nome: string, entrada: unknown): Promise<any> => {
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const r = await executarFerramenta(nome, entrada, { empresaId: E, usuarioId: U, permissoes: permissoesTotais(), role: "ADMIN", agora: AGORA } as any);
    if (!r.ok) throw new Error(r.erro);
    return r.dados;
  };
  const paginaReceber = async (sp: Record<string, string> = {}): Promise<any> => {
    const { default: P } = await import("@/app/(dashboard)/financeiro/contas-receber/page");
    return ((await P({ searchParams: Promise.resolve({ periodo: "todos", porPagina: "100", ...sp }) })) as any).props;
  };
  const paginaPagar = async (sp: Record<string, string> = {}): Promise<any> => {
    const { default: P } = await import("@/app/(dashboard)/financeiro/contas-pagar/page");
    return ((await P({ searchParams: Promise.resolve({ periodo: "todos", porPagina: "100", ...sp }) })) as any).props;
  };
  /** O elemento da página que tem a propriedade (a página é do servidor: a árvore vem pronta) */
  const achar = (el: any, tem: (props: any) => boolean): any => {
    if (Array.isArray(el)) { for (const x of el) { const a = achar(x, tem); if (a) return a; } return null; }
    if (!el?.props) return null;
    return tem(el.props) ? el : achar(el.props.children, tem);
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.create({ data: { id: E, nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@exemplo.test", pixChave: "pix@exemplo.test" } });
    await prisma.usuario.create({ data: { id: U, empresaId: E, nome: "Ana", email: "ana@exemplo.test", senha: "x", role: "ADMIN" } });
    sessao.atual = { user: { id: U, name: "Ana", email: "ana@exemplo.test", empresaId: E, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.emailConfig.create({ data: { empresaId: E, ativo: true, apiKey: criptografar("re_teste"), remetente: "cobranca@exemplo.test", nomeRemetente: "Clima Fictícia" } });
    await prisma.cliente.createMany({ data: [
      { id: "ca", empresaId: E, nome: "Mercado Fictício", cpfCnpj: "11222333000181", email: "a@exemplo.test", portalAtivo: true },
      { id: "cb", empresaId: E, nome: "Hotel Fictício", cpfCnpj: "11222333000262", email: "b@exemplo.test", portalAtivo: true },
    ] });
    await prisma.contaBancaria.create({ data: { id: "banco", empresaId: E, nome: "Banco Fictício", tipo: "CONTA_CORRENTE", padrao: true, saldoInicial: 0, saldoInicialEm: dia("2026-10-01") } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "manut", empresaId: E, nome: "Manutenção", tipo: "RECEITA" }, { id: "inst", empresaId: E, nome: "Instalação", tipo: "RECEITA" }, { id: "proj", empresaId: E, nome: "Projeto", tipo: "RECEITA" },
      { id: "mat", empresaId: E, nome: "Material", tipo: "DESPESA" }, { id: "esc", empresaId: E, nome: "Escritório", tipo: "DESPESA" }, { id: "alu", empresaId: E, nome: "Aluguel", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.create({ data: { id: "campo", empresaId: E, nome: "Campo" } });

    const { criarReceita } = await import("@/lib/financeiro/nova-receita-server");
    const { parcelarConta } = await import("@/lib/financeiro/parcelas-server");
    const { dividirEmParcelas } = await import("@/lib/financeiro/parcelas");
    const { renegociar } = await import("@/lib/financeiro/renegociacao-server");
    const { estornarRecebimento } = await import("@/lib/financeiro/perda-estorno-server");
    const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
    const { gravarRateioPagar } = await import("@/lib/financeiro/rateio-pagar-server");
    const { executarLoteReceber, executarLotePagar } = await import("@/lib/financeiro/lote-server");
    const { excluirContaReceber } = await import("@/lib/financeiro/conta-receber-server");

    /* ── Receber ── */
    const receita = async (descricao: string, clienteId: string, valor: number, venc: string): Promise<string> => (await prisma.$transaction((tx: any) => criarReceita(tx, {
      empresaId: E, usuarioId: U, entrada: {
        clienteId, clienteCnpj: null, descricao, valor, dataCompetencia: dia(venc), dataVencimento: dia(venc), categoriaId: "manut", categoria: "Manutenção",
        centroCustoId: "campo", contaBancariaId: "banco", banco: null, formaPagamento: "PIX", observacao: null, codigoReferencia: null, nsu: null,
      },
    }))).id;
    const receber = async (id: string, data: string, corpo: Record<string, unknown> = {}) => ok(await rota("contas-receber/[id]/recebimentos", "POST", { id }, { data, contaBancariaId: "banco", ...corpo }));
    cr.lancamento = await receita("Cem em três", "ca", 100, "2026-11-22");
    const ps = await prisma.$transaction((tx: any) => parcelarConta(tx, { empresaId: E, contaId: cr.lancamento, usuarioId: U, parcelas: dividirEmParcelas(100, 3, "2026-11-22") }));
    [cr.parcela1, cr.parcela2, cr.parcela3] = ps.map((p: any) => p.id);
    vi.setSystemTime(VIRADA);
    // 23h30 do último dia do mês: hoje é 30/11 (01/12 seria data futura)
    expect((await rota("contas-receber/[id]/recebimentos", "POST", { id: cr.parcela1 }, { data: "2026-12-01", contaBancariaId: "banco" })).status).toBe(400);
    await receber(cr.parcela1, "2026-11-30");
    vi.setSystemTime(AGORA);
    cr.parcial = await receita("Recebida em parte", "ca", 1000, "2026-12-21");
    await receber(cr.parcial, "2026-12-22", { valor: 333.33 });
    cr.estornada = await receita("Baixa desfeita", "cb", 400.1, "2026-12-05");
    const b = await receber(cr.estornada, "2026-12-05");
    await prisma.$transaction((tx: any) => estornarRecebimento(tx, { empresaId: E, contaId: cr.estornada, recebimentoId: b.recebimentoId, motivo: "Baixa errada", usuarioId: U }));
    cr.renegociada = await receita("Renegociada", "cb", 800, "2026-10-10");
    await receber(cr.renegociada, "2026-11-10", { valor: 100 });
    await prisma.$transaction((tx: any) => renegociar(tx, { empresaId: E, contaIds: [cr.renegociada], juros: 10.01, multa: 0, plano: [{ vencimento: "2026-12-30", valor: 710.01 }], contaBancariaId: "banco", usuarioId: U }));
    cr.renegociacao = (await prisma.contaReceber.findFirst({ where: { empresaId: E, renegociadas: { some: {} } } })).id;
    cr.rateada = await receita("Rateada", "ca", 100, "2026-12-31");
    const linha = (categoriaId: string, valor: number) => ({ categoriaId, valor, percentual: valor, centros: [{ centroCustoId: "campo", valor, percentual: 100 }] });
    await prisma.$transaction((tx: any) => gravarRateio(tx, { empresaId: E, contaId: cr.rateada, linhas: [linha("manut", 33.34), linha("inst", 33.33), linha("proj", 33.33)] }));
    await receber(cr.rateada, "2026-12-22", { valor: 50.01 });
    cr.cancelada = await receita("Cancelada", "ca", 777, "2026-12-10");
    await executarLoteReceber({ empresaId: E, usuarioId: U, motivo: "Conferência", acao: "cancelar", ids: [cr.cancelada] } as any);
    cr.excluida = await receita("Excluída", "ca", 555, "2026-12-01");
    await excluirContaReceber(prisma, { empresaId: E, usuarioId: U, conta: await prisma.contaReceber.findUnique({ where: { id: cr.excluida } }) });
    cr.encargos = await receita("Com encargos", "ca", 200.05, "2026-11-30");
    await receber(cr.encargos, "2026-11-30", { juros: 10.03, multa: 4.01, desconto: 1.02, tarifa: 2.5 });
    for (const [k, valor, rec, venc] of [["quase1", 5000, 4999, "2026-11-01"], ["quase2", 900, 890, "2026-11-15"], ["quase3", 880, 875, "2026-11-20"], ["quase4", 870, 868, "2026-11-25"]] as const) {
      cr[k] = await receita(`Quase quitada ${k.slice(-1)}`, "ca", valor, venc);
      await receber(cr[k], "2026-11-26", { valor: rec });
    }

    /* ── A fatura (pelas rotas da tela): criar, reter, editar sem mudar nada, enviar, aprovar ── */
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: E, numero: "OS-1", clienteId: "cb", criadoPorId: U, descricao: "Corretiva", status: "CONCLUIDA" } });
    const corpoFatura = {
      clienteId: "cb", tipo: "ADICIONAL", mes: 12, ano: 2026, descontoValor: 50, itens: [
        { tipo: "SERVICO", descricao: "Corretiva", quantidade: 1, valorUnitario: 800.01, ordemServicoId: "os1" },
        { tipo: "PRODUTO", descricao: "Filtro", quantidade: 3, valorUnitario: 66.67 },
      ],
    };
    await ok(await rota("medicoes", "POST", {}, corpoFatura));
    const m = await prisma.medicao.findFirst({ where: { empresaId: E } });
    medicaoId = m.id; tokenFatura = m.tokenPublico;
    await ok(await rota("medicoes/[id]/retencoes", "PUT", { id: medicaoId }, { iss: 5, ir: 1.5 }));
    await ok(await rota("medicoes/[id]", "PUT", { id: medicaoId }, corpoFatura));
    aposEditar = Number((await prisma.medicao.findUnique({ where: { id: medicaoId } })).valorRetencoes);
    // O resto da conferência parte da retenção certa (a edição tem o teste dela)
    await ok(await rota("medicoes/[id]/retencoes", "PUT", { id: medicaoId }, { iss: 5, ir: 1.5 }));
    await ok(await rota("medicoes/[id]/acao", "POST", { id: medicaoId }, { acao: "ENVIAR" }));
    aguardando.portal = await telaPortal("cb");
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    aguardando.inicio = texto(renderToStaticMarkup(await Inicio({ searchParams: Promise.resolve({}) } as any)));
    await ok(await rota("medicoes/[id]/acao", "POST", { id: medicaoId }, { acao: "APROVAR_MANUAL" }));
    cr.fatura = (await prisma.contaReceber.findFirst({ where: { medicaoId } })).id;
    await prisma.contaReceber.update({ where: { id: cr.fatura }, data: { status: "A_RECEBER", dataVencimento: dia("2026-12-20"), dataCompetencia: dia("2026-12-20"), categoriaId: "manut" } });

    /* ── Pagar ── */
    const { criarDespesa, dadosDaNovaDespesa } = await import("@/lib/financeiro/nova-despesa-server");
    const { parcelasDaDespesa } = await import("@/lib/financeiro/nova-despesa");
    const { proximoNumeroContaPagar } = await import("@/lib/financeiro-server");
    const entrada = (descricao: string, valor: number, d: string) => ({ favorecido: "Fornecedor Fictício", descricao, valor, dataCompetencia: d, dataVencimento: d, categoriaId: "mat", centroCustoId: "campo", contaBancariaId: "banco", criadoPorId: U });
    const despesa = async (...a: Parameters<typeof entrada>): Promise<string> => (await prisma.$transaction((tx: any) => criarDespesa(tx, { empresaId: E, entrada: entrada(...a) as any }))).id;
    const pagar = async (id: string, dataPagamento: string, valor: number, extra: Record<string, unknown> = {}) =>
      ok(await rota("contas-pagar/[id]/pagamentos", "POST", { id }, { valor, dataPagamento, contaBancariaId: "banco", formaPagamento: "PIX", ...extra }));
    const tres = await prisma.$transaction(async (tx: any) => {
      const numero = await proximoNumeroContaPagar(E, tx);
      const dados = dadosDaNovaDespesa(E, numero, entrada("Cem em três", 100, "2026-11-22") as any);
      const out: string[] = [];
      for (const x of parcelasDaDespesa(numero, dividirEmParcelas(100, 3, "2026-11-22"))) {
        const c = await tx.contaPagar.create({ data: { ...dados, ...x, valorPago: 0, saldoRestante: x.valorTotal, ...(out[0] && { lancamentoId: out[0] }) } });
        out.push(c.id);
      }
      await tx.contaPagar.update({ where: { id: out[0] }, data: { lancamentoId: out[0] } });
      return out;
    });
    [cp.parcela1, cp.parcela2, cp.parcela3] = tres;
    vi.setSystemTime(VIRADA);
    expect((await rota("contas-pagar/[id]/pagamentos", "POST", { id: cp.parcela1 }, { valor: 33.34, dataPagamento: "2026-12-01", contaBancariaId: "banco", formaPagamento: "PIX" })).status).toBe(400);
    await pagar(cp.parcela1, "2026-11-30", 33.34);
    vi.setSystemTime(AGORA);
    cp.parcial = await despesa("Paga em parte", 1000, "2026-12-21");
    await pagar(cp.parcial, "2026-12-22", 333.33);
    cp.estornada = await despesa("Pagamento desfeito", 90.1, "2026-12-20");
    await pagar(cp.estornada, "2026-12-20", 90.1);
    const pg = await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: cp.estornada } });
    const { estornarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
    await prisma.$transaction((tx: any) => estornarPagamentoPagar(tx, { empresaId: E, contaId: cp.estornada, pagamentoId: pg.id, motivo: "Pago errado", usuarioId: U }));
    cp.cancelada = await despesa("Cancelada", 333, "2026-12-10");
    await executarLotePagar({ empresaId: E, usuarioId: U, motivo: "Conferência", acao: "cancelar", ids: [cp.cancelada] } as any);
    cp.rateada = await despesa("Rateada", 100, "2026-12-31");
    await prisma.$transaction((tx: any) => gravarRateioPagar(tx, { empresaId: E, contaId: cp.rateada, linhas: [linha("mat", 33.34), linha("esc", 33.33), linha("alu", 33.33)] }));
    await pagar(cp.rateada, "2026-12-22", 50.01);
    cp.juros = await despesa("Com juros", 500, "2026-11-30");
    await pagar(cp.juros, "2026-11-30", 515.01, { jurosMulta: 15.01 });
    cp.desconto = await despesa("Com desconto", 800, "2026-11-20");
    await pagar(cp.desconto, "2026-11-20", 760, { desconto: 40 });
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  /* ───────── contas a receber ───────── */

  it("receber: cards, totais e cada linha da lista (a do celular usa os mesmos dados)", async () => {
    const p = await paginaReceber();
    expect(Object.fromEntries(Object.entries(p.resumo).map(([k, x]: any) => [k, [x.v, x.q]]))).toEqual(CARDS_RECEBER);
    expect([p.totalFiltrado, p.abertoFiltrado]).toEqual([11160.78, ABERTO_RECEBER]);
    const { saldoDaConta, recebidoDaConta } = await import("@/lib/financeiro/parcelas");
    const { statusVisualReceber } = await import("@/lib/financeiro-status");
    const linhas = (await paginaReceber({ cancelados: "1" })).contas;
    for (const [k, e] of Object.entries(RECEBER)) {
      const c = linhas.find((x: any) => x.id === cr[k as Chave]);
      expect([c.valor, recebidoDaConta(c), saldoDaConta(c), statusVisualReceber(c.status, c.dataVencimento).diasAtraso], k).toEqual([...e]);
    }
    expect(linhas.some((c: any) => c.id === cr.excluida || c.id === cr.lancamento)).toBe(false);
  });

  it("receber e pagar: o texto das telas (cards, tabela e cartões do celular)", async () => {
    const { createElement } = await import("react");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    const { ContasPagarView } = await import("@/components/financeiro/contas-pagar-view");
    const { formatarMoeda } = await import("@/lib/utils");
    const tela = (View: any, props: any) => renderToStaticMarkup(createElement(PermissoesProvider as any, { permissoes: permissoesTotais(), role: "ADMIN" }, createElement(View, props)));
    const cartoes = (html: string) => texto(html.slice(html.indexOf("data-cartoes")).split("</ul>")[0]);
    const r = tela(ContasReceberView, await paginaReceber()), p = tela(ContasPagarView, await paginaPagar());
    const moeda = (v: number) => texto(formatarMoeda(v));
    for (const v of [1985.39, 33.33, 793.33, 8348.73, 11160.78]) expect(texto(r), String(v)).toContain(moeda(v).replace("R$ ", ""));
    for (const v of [756.77, 33.33, 83.32, 1691.69, 2565.11]) expect(texto(p), String(v)).toContain(moeda(v).replace("R$ ", ""));
    // Com filtro, o rodapé soma o filtro: a renegociada (100,00 que entraram) está no Total, como no card
    const filtro = texto(tela(ContasReceberView, await paginaReceber({ categoria: "manut" })));
    // 11.160,78 menos as outras duas partes da rateada (33,33 + 33,33); aberto 2.812,05 menos 16,67 + 16,67
    expect(filtro).toMatch(/Total do filtro: R\$ 11\.094,12 · em aberto: R\$ 2\.778,71/);
    expect(texto(tela(ContasPagarView, await paginaPagar({ categoria: "esc" })))).toMatch(/Total do filtro: R\$ 33,33 · em aberto: R\$ 16,67/);
    for (const v of [666.67, 400.1, 49.99, 710.01, 900.62]) expect(cartoes(r), String(v)).toContain(moeda(v).replace("R$ ", ""));
    for (const v of [666.67, 90.1, 49.99]) expect(cartoes(p), String(v)).toContain(moeda(v).replace("R$ ", ""));
  });

  it("receber: o Total do filtro com a renegociada rateada soma só a parte que entrou", async () => {
    const { somaDasPartesReceber } = await import("@/lib/financeiro/rateio-parte");
    const rateios = [["manut", 60], ["inst", 40]].map(([categoriaId, p]) => ({ categoriaId: categoriaId as string, valor: p, percentual: p, centros: [] }));
    // Renegociada de 100,00 com 50,00 recebidos: na Instalação (40%), 20,00
    expect(somaDasPartesReceber([{ status: "RENEGOCIADO", valor: 100, valorRecebido: 50, rateios }], { categoria: "inst" } as any)).toEqual({ total: 20, aberto: 0 });
  });

  it("receber: o detalhe de cada conta", async () => {
    const { quadroDeValores } = await import("@/lib/financeiro/detalhe-lancamento");
    for (const [k, e] of Object.entries(RECEBER)) {
      const d = await ok(await rota("contas-receber/[id]", "GET", { id: cr[k as Chave] }));
      expect([d.valor, d.valorRecebido, d.saldo], k).toEqual(e.slice(0, 3));
      const q = quadroDeValores(d);
      expect([q.aberto.total, q.recebido.parcelas], k).toEqual([e[2], e[1]]);
      if (k === "encargos") expect(q.recebido.total).toBe(210.57);
    }
  });

  it("receber: a planilha do Exportar, a do pacote de dados e o total com o filtro da categoria do rateio", async () => {
    const numeros = Object.fromEntries((await prisma.contaReceber.findMany({ where: { empresaId: E } })).map((c: any) => [c.id, c.numero]));
    const linhas = await csv("contas-receber/exportar", "periodo=todos&cancelados=1");
    const { conteudoDoArquivo } = await import("@/lib/exportacao/servidor");
    let pacote = "";
    for await (const x of conteudoDoArquivo("contas_receber", E, async () => ({}), { linhas: 0 })) pacote += new TextDecoder().decode(x);
    for (const [k, e] of Object.entries(RECEBER)) {
      const l = linhas.find((x) => x["Número"] === numeros[cr[k as Chave]])!;
      expect([num(l["Valor"]), num(l["Recebido"]), num(l["Em aberto"])], k).toEqual(e.slice(0, 3));
      if (e[3]) expect(l["Situação"], k).toBe(`Vencido ${e[3]} ${e[3] === 1 ? "dia" : "dias"}`);
      const v = (n: number) => n.toFixed(2).replace(".", ",");
      expect(pacote.split("\r\n").find((x) => x.startsWith(`${numeros[cr[k as Chave]]};`)), k).toContain(`;${v(e[0])};${v(e[1])};`);
    }
    expect(linhas).toHaveLength(15);
    expect(linhas.find((x) => x["Número"] === numeros[cr.parcela1])!["Data do recebimento"]).toBe("30/11/2026");
    expect(linhas.find((x) => x["Número"] === numeros[cr.parcela2])!["Situação"]).toBe("Vence hoje");
    // 50,01 recebidos nas três categorias = 16,69 + 16,66 + 16,66 (a sobra na 1ª): a Instalação tem 33,33, 16,66 e 16,67
    const parte = (await csv("contas-receber/exportar", "periodo=todos&categoria=inst"))[0];
    expect([num(parte["Valor"]), num(parte["Recebido"]), num(parte["Em aberto"])]).toEqual([33.33, 16.66, 16.67]);
    const tela = await paginaReceber({ categoria: "inst" });
    expect([tela.totalFiltrado, tela.abertoFiltrado]).toEqual([33.33, 16.67]);
  });

  it("receber e pagar: posição de contas, relação (tela, planilhas, PDF) e baixas do mês", async () => {
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const r = await posicaoDaEmpresa(E, {}, ["receber", "pagar"], AGORA);
    expect(r.total).toMatchObject({ vencido: 1985.39, aVencer: 826.66, emAberto: ABERTO_RECEBER, baixado: BAIXADO_RECEBER });
    const pp = await posicaoDaEmpresa(E, { lado: "pagar" }, ["receber", "pagar"], AGORA);
    expect(pp.total).toMatchObject({ vencido: 756.77, aVencer: 116.65, emAberto: ABERTO_PAGAR, baixado: 1691.69 });
    // Dezembro pelo vencimento: receber 666,67 + 400,10 + 900,62 vencidos; hoje 33,33; a vencer 49,99 + 710,01
    const { lerXlsx } = await import("@/lib/folha/planilha");
    const total = [2760.72 - 840.09, 760 - 49.99, 33.33 - 33.33, 1967.39 - 756.77, 383.34 - 383.34, 0].map((v) => Math.round(v * 100) / 100);
    const q = "mes=2026-12&filtro=vencimento";
    const csvTxt = await (await rota("financeiro/relatorios/relacao-contas", "GET", {}, undefined, `formato=csv&${q}`)).text();
    expect(csvTxt.trim().split(/\r?\n/).pop()!.split(";").slice(3).map((c) => num(c.replace(/"/g, "")))).toEqual(total);
    const xlsx: any[] = lerXlsx(Buffer.from(await (await rota("financeiro/relatorios/relacao-contas", "GET", {}, undefined, `formato=xlsx&${q}`)).arrayBuffer()));
    expect(xlsx[xlsx.length - 1].slice(3).map(Number)).toEqual(total);
    const pdf = await textoDoPdf(new Uint8Array(await (await rota("financeiro/relatorios/relacao-contas", "GET", {}, undefined, `formato=pdf&${q}`)).arrayBuffer()));
    expect(pdf.replace(/\s+/g, " ")).toMatch(/Total geral 1\.920,63 710,01 0,00 1\.210,62 0,00 0,00/);
    // Novembro pela baixa: a parcela paga às 23h30 de 30/11 está nele
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const nov = await baixasDaEmpresa(E, { mes: "2026-11" }, ["receber", "pagar"], AGORA);
    expect(nov.linhas.filter((l: any) => l.dia === "2026-11-30")).toHaveLength(2);
    // 33,34 + 100 + 210,57 + 4.999 + 890 + 875 + 868
    expect((nov.total as any).liquido ?? (nov.total as any).total).toBe(7975.91);
    const novPagar = await baixasDaEmpresa(E, { mes: "2026-11", lado: "pagar" }, ["receber", "pagar"], AGORA);
    expect((novPagar.total as any).liquido ?? (novPagar.total as any).total).toBe(1308.35);
  });

  it("receber: inadimplentes (tela, planilha e lembrete), régua e e-mails", async () => {
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const { csvInadimplentes, mensagemLembreteCliente } = await import("@/lib/financeiro/inadimplentes");
    const { formatarMoeda } = await import("@/lib/utils");
    const a: any = await inadimplentesDaEmpresa(E, AGORA);
    const parcelas = a.clientes.flatMap((c: any) => c.parcelas);
    const vencidas = (Object.entries(RECEBER) as [Chave, readonly number[]][]).filter(([, e]) => e[3] > 0);
    expect(parcelas).toHaveLength(vencidas.length);
    for (const [k, e] of vencidas) {
      const p = parcelas.find((x: any) => x.id === cr[k]);
      expect([p.saldo, p.dias], k).toEqual([e[2], e[3]]);
    }
    const plan = csvInadimplentes(a.clientes).split("\n").slice(1).map((l) => l.split(";"));
    const somaDe = (ls: string[][]) => Math.round(ls.reduce((s, l) => s + num(l[6]), 0) * 100) / 100;
    // As parcelas, o "Total" e a soma dos totais por faixa de atraso: três vezes o mesmo número
    expect(somaDe(plan.filter((l) => l[1]))).toBe(1985.39);
    expect(num(plan.find((l) => l[0] === "Total")![6])).toBe(1985.39);
    expect(somaDe(plan.filter((l) => l[0].startsWith("Total ")))).toBe(1985.39);
    const doB = a.clientes.find((c: any) => c.nome === "Hotel Fictício");
    expect(texto(mensagemLembreteCliente({ parcelas: doB.parcelas, formatar: formatarMoeda }))).toContain("Total em aberto: R$ 1.300,72");

    const { previaDoDia } = await import("@/lib/financeiro/regua-cobranca-server");
    const itens = await previaDoDia(E, AGORA);
    expect(itens.length).toBeGreaterThan(0);
    for (const i of itens) expect(i.saldo, i.descricao).toBe((Object.entries(RECEBER) as [Chave, readonly number[]][]).find(([k]) => cr[k] === i.contaId)![1][2]);

    const email = await import("@/lib/email");
    const ultimo = () => texto(correio.enviados[correio.enviados.length - 1].html);
    expect((await email.enviarLembreteRegua(cr.parcial, 3)).ok).toBe(true);
    expect(ultimo()).toContain("R$ 666,67"); expect(ultimo()).toContain("21/12/2026"); expect(ultimo()).not.toContain("1.000,00");
    expect((await email.enviarLembreteRegua(cr.fatura, 3)).ok).toBe(true);
    expect(ultimo()).toContain("R$ 900,62");
    expect((await email.enviarLembreteVencimento(cr.rateada)).ok).toBe(true);
    expect(ultimo()).toContain("R$ 49,99"); expect(ultimo()).toContain("31/12/2026");
  });

  it("receber: o portal do cliente, financeiro", async () => {
    const a = await telaPortal("ca"), b = await telaPortal("cb");
    expect(a).toContain("Em aberto: R$ 801,32"); expect(a).toContain("5 vencid");
    for (const v of ["R$ 666,67", "R$ 33,33", "R$ 49,99", "R$ 10,00", "R$ 5,00", "R$ 2,00", "R$ 1,00", "R$ 33,34"]) expect(a, v).toContain(v);
    expect(a).toContain("Pago em 30/11/2026");
    expect(a).not.toContain("777,00"); expect(a).not.toContain("555,00");
    expect(b).toContain("Em aberto: R$ 2.010,73"); expect(b).toContain("2 vencid");
    for (const v of ["R$ 400,10", "R$ 900,62", "R$ 710,01"]) expect(b, v).toContain(v);
    expect(b).not.toContain("700,00");
  });

  it("Frivo IA: contas a receber e a pagar com o número da lista", async () => {
    expect(await ia("contas_receber", { situacao: "vencidas" })).toMatchObject({ quantidade: 7, total: 1985.39 });
    expect(await ia("contas_receber", { situacao: "vence_hoje" })).toMatchObject({ quantidade: 1, total: 33.33 });
    expect(await ia("contas_receber", { situacao: "em_aberto", periodo: "todos" })).toMatchObject({ quantidade: 11, total: ABERTO_RECEBER });
    expect(await ia("contas_pagar", { situacao: "vencidas" })).toMatchObject({ quantidade: 2, total: 756.77 });
    expect(await ia("contas_pagar", { situacao: "vence_hoje" })).toMatchObject({ quantidade: 1, total: 33.33 });
    expect(await ia("contas_pagar", { situacao: "a_vencer", periodo: "todos" })).toMatchObject({ quantidade: 2, total: 83.32 });
    const h = await ia("historico_cliente", { cliente: "Mercado" });
    expect(h.financeiro).toMatchObject({ vencido: { quantidade: CLIENTE_A.qtdVencidas, total: CLIENTE_A.vencido }, emAberto: { quantidade: 8, total: CLIENTE_A.aberto } });
  });

  it("Frivo IA: os maiores vencidos são pelo que falta, com o dia do vencimento", async () => {
    const r = await ia("resumo_financeiro", {});
    expect([r.aReceber, r.vencidos]).toEqual([{ valor: ABERTO_RECEBER, quantidade: 11 }, { valor: 1985.39, quantidade: 7, clientes: 2 }]);
    expect(r.recebidoMes).toBe(383.34); // 333,33 + 50,01 em dezembro
    expect(r.proximos7).toEqual({ valor: 33.33, quantidade: 1 });
    expect(r.maioresVencidos.map((c: any) => [c.valor, c.vencimento])).toEqual([
      [900.62, "20/12/2026"], [666.67, "21/12/2026"], [400.1, "05/12/2026"], [10, "15/11/2026"], [5, "20/11/2026"],
    ]);
  });

  /* ───────── contas a pagar ───────── */

  it("pagar: cards, lista, detalhe e planilhas", async () => {
    const p = await paginaPagar();
    expect(Object.fromEntries(Object.entries(p.resumo).map(([k, x]: any) => [k, [x.v, x.q]]))).toEqual(CARDS_PAGAR);
    expect(p.totalAberto).toBe(ABERTO_PAGAR);
    const { detalheContaPagar } = await import("@/lib/financeiro/conta-pagar-detalhe-server");
    const linhas = await csv("contas-pagar/exportar", "periodo=todos&cancelados=1");
    const { contas } = await paginaPagar({ cancelados: "1" });
    for (const [k, e] of Object.entries(PAGAR)) {
      const id = cp[k as keyof typeof PAGAR];
      const c = contas.find((x: any) => x.id === id);
      const l = linhas.find((x) => x["Número"] === c.numero)!;
      expect([num(l["Valor"]), num(l["Pago"]), num(l["Em aberto"])], k).toEqual([...e]);
      const d = (await detalheContaPagar(E, id, { role: "ADMIN", permissoes: permissoesTotais() }))!;
      expect([Number(c.valorTotal), Number(c.valorPago)], k).toEqual(e.slice(0, 2));
      expect([d.valorTotal, d.valorPago], k).toEqual(e.slice(0, 2));
      if (k !== "cancelada") expect([Number(c.saldoRestante), d.saldo], k).toEqual([e[2], e[2]]);
    }
    expect(linhas.find((x) => x["Descrição"] === "Paga em parte")!["Situação"]).toBe("Vencido 1 dia");
  });

  /* ───────── fatura ───────── */

  it("fatura: editar o rascunho sem mudar nada não muda a retenção (produto não entra na base)", () => {
    expect(aposEditar).toBe(FATURA.retido);
  });

  it("fatura: o valor da nota e o valor a pagar na tela, na conta, nas planilhas e no relatório de retenções", async () => {
    const m = await prisma.medicao.findUnique({ where: { id: medicaoId } });
    expect([m.valorTotal, m.valorLiquido, m.valorRetencoes].map(Number)).toEqual([FATURA.bruto, FATURA.nota, FATURA.retido]);
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/faturas/[id]/page");
    const el = await Pagina({ params: Promise.resolve({ id: medicaoId }), searchParams: Promise.resolve({}) } as any);
    const situacao = achar(el, (p) => "aReceber" in p && "passos" in p).props;
    expect([situacao.total, Math.round(situacao.aReceber * 100) / 100]).toEqual([FATURA.nota, FATURA.aPagar]);
    const { linhasExportacao } = await import("@/lib/acoes-massa/server");
    const [cab, l] = await linhasExportacao("faturas", [medicaoId], E);
    expect(["Valor (R$)", "Retenções (R$)", "A receber (R$)"].map((t) => num(l[cab.indexOf(t)]))).toEqual([FATURA.nota, FATURA.retido, FATURA.aPagar]);
    const { retencoesDoPeriodo } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const ret = JSON.stringify(await retencoesDoPeriodo(E, { de: "2026-12-01", ate: "2026-12-31" }, AGORA));
    expect(ret).toContain("760.01");
  });

  it("fatura: o detalhe da conta a receber abre as retenções com os valores da fatura", async () => {
    const d = await ok(await rota("contas-receber/[id]", "GET", { id: cr.fatura }));
    expect(d.retencoes.linhas.map((l: any) => l.valor)).toEqual([FATURA.iss, FATURA.ir]);
    expect([d.retencoes.bruto, d.retencoes.total, d.retencoes.liquido]).toEqual([FATURA.nota, FATURA.retido, d.valor]);
  });

  it("fatura: portal (financeiro e início), página pública, PDF e e-mail mostram valor da fatura, impostos retidos e valor a pagar, igual ao boleto", async () => {
    const tres = ["Valor da fatura R$ 950,02", "Impostos retidos - R$ 49,40", "Valor a pagar R$ 900,62"];
    for (const v of tres) expect(aguardando.portal, v).toContain(v);
    for (const v of ["Valor da fatura R$ 950,02", "Impostos retidos R$ 49,40", "Valor a pagar R$ 900,62"]) expect(aguardando.inicio, v).toContain(v);
    // Aprovada, a cobrança no portal abre os mesmos três valores
    const aprovada = await telaPortal("cb");
    for (const v of tres) expect(aprovada, v).toContain(v);
    // O boleto cobra o saldo da conta (lib/financeiro/boleto-server), que é o valor a pagar
    const { saldoDaConta } = await import("@/lib/financeiro/parcelas");
    expect(saldoDaConta(await prisma.contaReceber.findUnique({ where: { id: cr.fatura } }))).toBe(FATURA.aPagar);
    const { default: Publica } = await import("@/app/(publico)/medicao/[token]/page");
    const el = await Publica({ params: Promise.resolve({ token: tokenFatura }), searchParams: Promise.resolve({}) } as any);
    const doc = achar(el, (p) => p.medicao && p.empresa && p.cliente);
    const t = texto(renderToStaticMarkup(doc));
    for (const v of ["R$ 1.000,02", "R$ 50,00", ...tres]) expect(t, v).toContain(v);
    const { default: Imprimir } = await import("@/app/(publico)/medicao/[token]/imprimir/page");
    const impresso = await Imprimir({ params: Promise.resolve({ token: tokenFatura }), searchParams: Promise.resolve({}) } as any);
    const docImpresso = texto(renderToStaticMarkup(achar(impresso, (p) => p.medicao && p.empresa && p.cliente)));
    for (const v of ["R$ 1.000,02", "R$ 50,00", ...tres]) expect(docImpresso, v).toContain(v);
    const { default: Lista } = await import("@/app/(dashboard)/financeiro/faturas/page");
    const tabela = achar(await Lista({ searchParams: Promise.resolve({ periodo: "todos" }) } as any), (p) => p.cartoes && p.linhas);
    expect(texto(renderToStaticMarkup(tabela.props.linhas[0].celulas.valor))).toContain("950,02");
    const { enviarMedicao } = await import("@/lib/email");
    await enviarMedicao(medicaoId);
    const mail = correio.enviados[correio.enviados.length - 1];
    for (const v of tres) expect(texto(mail.html), v).toContain(v);
    // Modelo de e-mail editado pela empresa: os três valores saem do mesmo jeito
    await prisma.emailTemplate.create({ data: { empresaId: E, tipo: "MEDICAO_DISPONIVEL", nome: "Fatura", assunto: "Fatura", corpo: "<p>Fatura do mês.</p>" } });
    await enviarMedicao(medicaoId);
    for (const v of tres) expect(texto(correio.enviados[correio.enviados.length - 1].html), v).toContain(v);
    // Sem retenção, o quadro não aparece
    await prisma.medicao.update({ where: { id: medicaoId }, data: { valorRetencoes: 0 } });
    await enviarMedicao(medicaoId);
    expect(correio.enviados[correio.enviados.length - 1].html).not.toContain("Valor a pagar");
    await prisma.medicao.update({ where: { id: medicaoId }, data: { valorRetencoes: FATURA.retido } });
  });

  it("Frivo IA: a fatura do cliente e a da OS com o valor da lista de faturas", async () => {
    const h = await ia("historico_cliente", { cliente: "Hotel" });
    expect(h.financeiro).toMatchObject({ vencido: { quantidade: CLIENTE_B.qtdVencidas, total: CLIENTE_B.vencido }, emAberto: { quantidade: 3, total: CLIENTE_B.aberto } });
    expect(h.faturas.map((f: any) => f.valor)).toEqual([FATURA.nota]);
    const os = await ia("consultar_os", { numero: "OS-1" });
    expect(os.medicoes.map((f: any) => f.valor)).toEqual([FATURA.nota]);
  });

  /* ───────── contador ───────── */

  it("pacote do contador: a relação de contas de dezembro pela competência", async () => {
    const { montarPacote } = await import("@/lib/contador/pacote-server");
    const { zip } = await montarPacote(E, "2026-12", AGORA);
    const { inflateRawSync } = await import("node:zlib");
    const b = Buffer.from(zip);
    let xlsx: Buffer | null = null;
    for (let i = b.indexOf("PK\u0003\u0004"); i >= 0; ) {
      const n = b.readUInt16LE(i + 26), x = b.readUInt16LE(i + 28), nome = b.toString("utf8", i + 30, i + 30 + n), ini = i + 30 + n + x, tam = b.readUInt32LE(i + 18);
      if (nome.endsWith("contas-a-receber-e-a-pagar-2026-12.xlsx")) { const c = b.subarray(ini, ini + tam); xlsx = b.readUInt16LE(i + 8) === 8 ? inflateRawSync(c) : Buffer.from(c); break; }
      i = b.indexOf("PK\u0003\u0004", ini + tam);
    }
    expect(xlsx).not.toBeNull();
    const { lerXlsx } = await import("@/lib/folha/planilha");
    const linhas: any[] = lerXlsx(xlsx!);
    const soma = (nome: string, col: number) => Math.round(linhas.slice(1).filter((l) => l[2] === nome).reduce((s, l) => s + Number(l[col] || 0), 0) * 100) / 100;
    // Em aberto: Mercado 666,67 + 49,99; fornecedor −(666,67 + 90,10 + 49,99). As parcelas têm a competência do
    // lançamento (22/11) e ficam em novembro
    expect(soma("Mercado Fictício", 3)).toBe(716.66);
    expect(soma("Fornecedor Fictício", 3)).toBe(-806.76);
  });
});

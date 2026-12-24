/**
 * Relação de contas a receber/pagar, PostgreSQL real e a PÁGINA real: as duas listas num relatório só, pelo vencimento,
 * pela competência e pela baixa; o pagar negativo; só a empresa de quem chama; sem a cancelada, a excluída e o
 * lançamento parcelado; cada lado só para quem pode ver a lista dele.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/relacao-contas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relacao_contas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({}), usePathname: () => "/" }));

/** "Agora": 12/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-12T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const logar = (permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.test", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Relação de contas a receber/pagar (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const cr = (dados: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
    id: `cr${++n}`, empresaId: "e1", clienteId: "c1", numero: `CR-${n}`, descricao: "Manutenção mensal", valor: 1000, status: "A_RECEBER",
    dataVencimento: d("2026-12-01"), ...dados,
  } });
  const cp = (dados: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: {
    id: `cp${++n}`, empresaId: "e1", numero: `CP-${n}`, fornecedor: "Posto Fictício", descricao: "Combustível", valorTotal: 1500, valorPago: 0,
    saldoRestante: 1500, status: "PENDENTE", dataVencimento: d("2026-12-01"), ...dados,
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12345678000190", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício S.A.", nomeFantasia: "Hospital Fictício", cpfCnpj: "11222333000181" },
      { id: "cX", empresaId: "e2", nome: "Da outra", cpfCnpj: "11222333000343" },
    ] });
    // Receber
    await cr({ id: "rVencida" });                                                           // 01/12, vencida, 1.000 em aberto
    await cr({ id: "rParcial", dataVencimento: d("2026-12-20"), dataCompetencia: d("2026-11-15"), valorRecebido: 400 }); // a vencer 600
    await prisma.contaReceberRecebimento.create({ data: { id: "rec1", empresaId: "e1", contaReceberId: "rParcial", valor: 400, jurosMulta: 10, data: d("2026-12-05") } });
    await cr({ id: "rHoje", descricao: "Visita", dataVencimento: d("2026-12-12") });          // vencendo hoje
    await cr({ id: "rPerda", status: "PERDA", valorRecebido: 300, valorPerda: 700, dataVencimento: d("2026-12-02") });
    await prisma.contaReceberRecebimento.create({ data: { id: "rec2", empresaId: "e1", contaReceberId: "rPerda", valor: 300, data: d("2026-11-20") } });
    await cr({ id: "rCancelada", status: "CANCELADO" });
    await cr({ id: "rExcluida", excluidaEm: AGORA });
    await cr({ id: "rParcelado", status: "PARCELADO" });
    await cr({ id: "rNovembro", dataVencimento: d("2026-11-30") });
    await cr({ id: "rOutra", empresaId: "e2", clienteId: "cX" });
    // Pagar
    await cp({ id: "pVencida" });                                                           // 01/12, vencida, -1.500
    await cp({ id: "pPaga", descricao: "Aluguel", fornecedor: "Imobiliária Fictícia", valorTotal: 2000, valorPago: 2000, saldoRestante: 0, status: "PAGO_TOTAL",
      dataVencimento: d("2026-12-01") });
    await prisma.pagamentoContaPagar.create({ data: { id: "pg1", contaPagarId: "pPaga", valor: 2000, dataPagamento: d("2026-12-03") } });
    await cp({ id: "pCancelada", status: "CANCELADO" });
    await cp({ id: "pOutra", empresaId: "e2" });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("pelo vencimento: as duas listas no mês, o pagar negativo, só a empresa, sem cancelada, excluída e parcelado", async () => {
    const { relacaoContasDaEmpresa } = await import("@/lib/financeiro/relacao-contas-server");
    const r = await relacaoContasDaEmpresa("e1", { mes: "2026-12", filtro: "vencimento", lados: ["pagar", "receber"] }, AGORA);
    expect(r.linhas.map((l) => l.rotulo)).toEqual(["01/12/2026", "02/12/2026", "12/12/2026", "20/12/2026"]);
    const dia1 = r.linhas[0];
    // Aluguel (pago, -2.000), Combustível (-1.500 vencido), Manutenção mensal (+1.000 vencido)
    expect(dia1.filhos.map((f) => [f.rotulo, f.valores.vencido, f.valores.baixado])).toEqual([
      ["Aluguel", 0, -200000], ["Combustível", -150000, 0], ["Manutenção mensal", 100000, 0],
    ]);
    expect(dia1.filhos[0].filhos.map((f) => f.rotulo)).toEqual(["Imobiliária Fictícia"]);
    expect(dia1.filhos[2].filhos.map((f) => [f.rotulo, f.href])).toEqual([["Hospital Fictício", "/financeiro/contas-receber?conta=rVencida"]]);
    // A perda: o recebido continua baixado, o perdido vai para a perda
    expect(r.linhas[1].valores).toMatchObject({ emAberto: 0, baixado: 30000, perda: 70000 });
    expect(r.linhas[2].valores).toMatchObject({ emAberto: 100000, vencendoHoje: 100000 });
    // Baixa parcial com juros: o baixado é o líquido (400 + 10); falta 600, a vencer
    expect(r.linhas[3].valores).toMatchObject({ emAberto: 60000, aVencer: 60000, baixado: 41000 });
    expect(r.total).toEqual({ emAberto: 110000, aVencer: 60000, vencendoHoje: 100000, vencido: -50000, baixado: -129000, perda: 70000 });
  });

  it("só um lado; pela competência (sem ela, o vencimento)", async () => {
    const { relacaoContasDaEmpresa } = await import("@/lib/financeiro/relacao-contas-server");
    const pagar = await relacaoContasDaEmpresa("e1", { mes: "2026-12", filtro: "vencimento", lados: ["pagar"] }, AGORA);
    expect(pagar.parcelas).toBe(2);
    expect(pagar.total.emAberto).toBe(-150000);
    const nov = await relacaoContasDaEmpresa("e1", { mes: "2026-11", filtro: "competencia", lados: ["receber"] }, AGORA);
    expect(nov.linhas.map((l) => [l.rotulo, l.valores.emAberto])).toEqual([["15/11/2026", 60000], ["30/11/2026", 100000]]);
  });

  it("pela baixa: o que entrou e saiu no mês, no dia da baixa", async () => {
    const { relacaoContasDaEmpresa } = await import("@/lib/financeiro/relacao-contas-server");
    const dez = await relacaoContasDaEmpresa("e1", { mes: "2026-12", filtro: "baixa", lados: ["pagar", "receber"] }, AGORA);
    expect(dez.linhas.map((l) => [l.rotulo, l.valores.baixado, l.valores.emAberto])).toEqual([
      ["03/12/2026", -200000, 0], ["05/12/2026", 41000, 60000],
    ]);
    const nov = await relacaoContasDaEmpresa("e1", { mes: "2026-11", filtro: "baixa", lados: ["receber"] }, AGORA);
    expect(nov.linhas.map((l) => [l.rotulo, l.valores.baixado, l.valores.perda])).toEqual([["20/11/2026", 30000, 70000]]);
  });

  it("a página: os filtros da URL; cada lado só para quem pode ver a lista dele", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    try {
      const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/relacao-contas/page");
      logar();
      const el: any = await Pagina({ searchParams: Promise.resolve({ filtro: "baixa", mes: "2026-11" }) });
      expect(el.props).toMatchObject({ hoje: "2026-12-12", params: { mes: "2026-11", filtro: "baixa", lados: ["pagar", "receber"] }, permitidos: ["pagar", "receber"] });
      // Só o receber: o pagar pedido na URL não vem
      logar(montarPermissoes({ financeiro: ["contasReceber"] }));
      const so: any = await Pagina({ searchParams: Promise.resolve({ lados: "pagar" }) });
      expect(so.props.params.lados).toEqual(["receber"]);
      expect(so.props.relacao.total.emAberto).toBe(260000);
      logar(montarPermissoes({ financeiro: ["fluxoCaixa"] }));
      await expect(Pagina({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    } finally {
      vi.useRealTimers();
    }
  });

  it("os chips: a origem, a categoria (a principal e as do rateio) e o centro de custo; a lista é a do mês, só da empresa", async () => {
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catPecas", empresaId: "e1", nome: "Peças" }, { id: "catManut", empresaId: "e1", nome: "Manutenção" },
      { id: "catInst", empresaId: "e1", nome: "Instalação" }, { id: "catOutra", empresaId: "e2", nome: "Da outra empresa" },
    ] });
    await prisma.centroCusto.createMany({ data: [{ id: "ccObras", empresaId: "e1", nome: "Obras" }, { id: "ccOutra", empresaId: "e2", nome: "Centro da outra" }] });
    const jan = d("2027-01-10");
    // Pagar: reembolso de despesa de campo, na categoria Peças e no centro Obras; outro manual, sem nada
    await cp({ id: "pReembolso", descricao: "Reembolso", reembolsoTipo: "GRUPO", categoriaId: "catPecas", centroCustoId: "ccObras", dataVencimento: jan });
    await cp({ id: "pManual", descricao: "Avulsa", dataVencimento: jan });
    // Receber: a renegociação (uma conta foi renegociada para dentro dela), com rateio em Manutenção e Instalação
    await cr({ id: "rReneg", descricao: "Renegociação", valor: 1000, dataVencimento: jan });
    await cr({ id: "rVelha", status: "RENEGOCIADO", renegociadaEmId: "rReneg", dataVencimento: d("2026-10-01") });
    const ra = await prisma.contaReceberRateio.create({ data: { empresaId: "e1", contaReceberId: "rReneg", categoriaId: "catManut", valor: 600, percentual: 60 } });
    await prisma.contaReceberRateio.create({ data: { empresaId: "e1", contaReceberId: "rReneg", categoriaId: "catInst", valor: 400, percentual: 40, ordem: 1 } });
    await prisma.contaReceberRateioCentro.create({ data: { empresaId: "e1", rateioId: ra.id, centroCustoId: "ccObras", valor: 600, percentual: 100 } });
    // A outra empresa, no mesmo mês, com a categoria e o centro dela
    await cp({ id: "pOutraJan", empresaId: "e2", categoriaId: "catOutra", centroCustoId: "ccOutra", dataVencimento: jan });

    const { relacaoContasDaEmpresa } = await import("@/lib/financeiro/relacao-contas-server");
    const base = { mes: "2027-01", filtro: "vencimento" as const, lados: ["pagar", "receber"] as ("pagar" | "receber")[] };
    const tudo = await relacaoContasDaEmpresa("e1", base, AGORA);
    expect(tudo.parcelas).toBe(3);
    expect(tudo.opcoes.origens.map((o) => o.rotulo)).toEqual(["Lançamento manual", "Renegociação", "Despesa de campo"]);
    expect(tudo.opcoes.categorias.map((o) => [o.valor, o.rotulo])).toEqual([
      ["catInst", "Instalação"], ["catManut", "Manutenção"], ["catPecas", "Peças"], ["sem", "(Sem categoria)"],
    ]);
    expect(tudo.opcoes.centros.map((o) => o.rotulo)).toEqual(["Obras", "(Sem centro de custo)"]);

    const descricoes = async (f: Record<string, string[]>) =>
      (await relacaoContasDaEmpresa("e1", { ...base, ...f }, AGORA)).linhas.flatMap((l) => l.filhos.map((x) => x.rotulo));
    expect(await descricoes({ origens: ["DESPESA_CAMPO", "RENEGOCIACAO"] })).toEqual(["Reembolso", "Renegociação"]);
    // A conta aparece por qualquer categoria do rateio, com a parte dela (400,00 de 1.000,00); a lista do chip continua a do mês
    expect(await descricoes({ categorias: ["catInst"] })).toEqual(["Renegociação"]);
    expect(await descricoes({ categorias: ["sem"] })).toEqual(["Avulsa"]);
    expect(await descricoes({ centros: ["ccObras"] })).toEqual(["Reembolso", "Renegociação"]);
    expect(await descricoes({ centros: ["ccObras"], origens: ["MANUAL"] })).toEqual([]);
    // O id de outra empresa na URL não traz nada dela
    expect(await descricoes({ categorias: ["catOutra"] })).toEqual([]);
    const filtrada = await relacaoContasDaEmpresa("e1", { ...base, categorias: ["catInst"] }, AGORA);
    expect(filtrada.total.emAberto).toBe(40000);
    expect(filtrada.opcoes.categorias).toHaveLength(4);
    // A outra empresa só vê o dela
    const outra = await relacaoContasDaEmpresa("e2", base, AGORA);
    expect(outra.opcoes.categorias.map((o) => o.rotulo)).toEqual(["Da outra empresa"]);
    expect(outra.opcoes.centros.map((o) => o.rotulo)).toEqual(["Centro da outra"]);
  });

  it("a página e o Exportar levam os chips da URL", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    try {
      const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/relacao-contas/page");
      logar();
      const el: any = await Pagina({ searchParams: Promise.resolve({ mes: "2027-01", categorias: "catPecas", centros: "" }) });
      expect(el.props.params).toMatchObject({ mes: "2027-01", categorias: ["catPecas"], centros: null, origens: null });
      expect(el.props.relacao.parcelas).toBe(1);
    } finally {
      vi.useRealTimers();
    }
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/financeiro/relatorios/relacao-contas/route");
    const texto = await (await GET(new NextRequest("http://localhost/api/financeiro/relatorios/relacao-contas?formato=csv&mes=2027-01&origens=RENEGOCIACAO"))).text();
    expect(texto).toContain("Renegociação");
    expect(texto).not.toContain("Reembolso");
  });

  it("a engrenagem de cada nível: a ordem e os valores tirados, na página e no Exportar", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    try {
      const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/relacao-contas/page");
      logar();
      // Janeiro: Avulsa, Reembolso e Renegociação, todas em 10/01
      const el: any = await Pagina({ searchParams: Promise.resolve({ mes: "2027-01", ordem1: "za", ocultar1: ["Avulsa", "Outra que não existe"] }) });
      expect(el.props.params).toMatchObject({ ordem: ["az", "za", "az"], ocultos: [[], ["Avulsa", "Outra que não existe"], []] });
      expect(el.props.relacao.linhas[0].filhos.map((f: any) => f.rotulo)).toEqual(["Renegociação", "Reembolso"]);
      // A lista do nível continua com todas (a engrenagem não tira da lista)
      expect(el.props.relacao.niveis[1].map((o: any) => o.valor)).toEqual(["Avulsa", "Reembolso", "Renegociação"]);
      expect(el.props.relacao.total.emAberto).toBe(100000 - 150000);
    } finally {
      vi.useRealTimers();
    }
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/financeiro/relatorios/relacao-contas/route");
    const texto = await (await GET(new NextRequest("http://localhost/api/financeiro/relatorios/relacao-contas?formato=csv&mes=2027-01&ordem1=za&ocultar1=Avulsa"))).text();
    expect(texto.split("\r\n").slice(1, 3).map((l) => l.split(";")[1])).toEqual(["Renegociação", "Reembolso"]);
    expect(texto).not.toContain("Avulsa");
  });

  it("o Exportar: Imprimir (PDF), CSV e XLS com os filtros da tela; cada lado pela permissão", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/financeiro/relatorios/relacao-contas/route");
    const { dataDoExcel, lerXlsx } = await import("@/lib/folha/planilha");
    const { PDFDocument } = await import("pdf-lib");
    const pedir = (qs: string) => GET(new NextRequest(`http://localhost/api/financeiro/relatorios/relacao-contas?${qs}`));
    logar();
    const pdf = await pedir("formato=pdf&mes=2026-12");
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toContain("inline");
    expect((await PDFDocument.load(new Uint8Array(await pdf.arrayBuffer()))).getTitle()).toBe("Relação de contas a receber/pagar");

    const csv = await pedir("formato=csv&mes=2026-12&lados=pagar");
    expect(csv.headers.get("content-disposition")).toBe('attachment; filename="relacao-contas-2026-12-vencimento.csv"');
    const texto = await csv.text();
    expect(texto.split("\r\n")[1]).toBe("01/12/2026;Aluguel;Imobiliária Fictícia;0,00;0,00;0,00;0,00;-2000,00;0,00");
    expect(texto).not.toContain("Hospital");

    const xlsx = await pedir("formato=xlsx&mes=2026-12&filtro=baixa");
    const linhas = lerXlsx(Buffer.from(await xlsx.arrayBuffer()));
    expect(linhas[0][0]).toBe("Data da baixa");
    // A data sai como data do Excel (o número de série), e não como texto
    expect(linhas.slice(1).map((l) => [l[0], l[7]])).toEqual([[dataDoExcel("03/12/2026")!.serie, -2000], [dataDoExcel("05/12/2026")!.serie, 410], ["Total geral", -1590]]);

    // Só o receber: o pagar pedido não vem; sem nenhum dos dois, 403
    logar(montarPermissoes({ financeiro: ["contasReceber"] }));
    expect(await (await pedir("formato=csv&mes=2026-12&lados=pagar")).text()).not.toContain("Aluguel");
    logar(montarPermissoes({ financeiro: ["fluxoCaixa"] }));
    expect((await pedir("formato=csv")).status).toBe(403);
    sessao.atual = null;
    expect((await pedir("formato=csv")).status).toBe(401);
  });
});

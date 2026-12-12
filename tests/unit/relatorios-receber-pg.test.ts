/**
 * Contas a receber, PR 8 (proposta, Parte 4), PostgreSQL real, a PÁGINA real e as ROTAS reais:
 *  - Relação de contas a receber (PDF): responde application/pdf, abre no pdf-lib, tem as folhas da paginação com
 *    muitas linhas; só traz contas da empresa da sessão; o filtro e a ordem são os da tela (a mesma função comum), e o
 *    total é o "Total do filtro" da tela; o cabeçalho tem os nomes do filtro; sem permissão = 403;
 *  - Exportar (CSV): as colunas de antes no mesmo lugar e as novas no fim, preenchidas; o filtro e a ordem da tela;
 *    só a empresa da sessão.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorios-receber-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorios_receber_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({}), usePathname: () => "/" }));

/** "Agora": 15/11/2026, meio-dia em Brasília */
const AGORA = new Date("2026-11-15T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const logar = (empresaId = "e1", permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Contas a receber, Relatórios e Exportar do PR 8 (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const conta = (numero: string, dados: Record<string, unknown> = {}) =>
    prisma.contaReceber.create({ data: {
      id: numero, empresaId: "e1", clienteId: "c1", numero, descricao: `Conta ${numero}`,
      valor: 100, status: "A_RECEBER", dataVencimento: d("2026-11-20"), criadoEm: new Date(Date.UTC(2026, 10, 1, 15, 0, ++seq)), ...dados,
    } });

  async function tela(sp: Record<string, string> = {}) {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-receber/page");
    const el: any = await Pagina({ searchParams: Promise.resolve({ periodo: "todos", por: "100", ...sp }) });
    return el.props as { contas: { numero: string; dataVencimento: string | null }[]; total: number; totalFiltrado: number; abertoFiltrado: number };
  }
  async function relacao(sp: Record<string, string> = {}, empresaId = "e1") {
    const { dadosDaRelacaoReceber } = await import("@/lib/financeiro/relacao-receber-server");
    return dadosDaRelacaoReceber({ empresaId, sp: { periodo: "todos", ...sp }, agora: AGORA });
  }
  const numerosDaRelacao = (m: { grupos: { linhas: { numero: string }[] }[] }) => m.grupos.flatMap((g) => g.linhas.map((l) => l.numero.replace(/ \(\d+\/\d+\)$/, "")));
  async function pdf(qs: string) {
    const { GET } = await import("@/app/api/contas-receber/relatorios/relacao/route");
    return GET(new NextRequest(`http://localhost/api/contas-receber/relatorios/relacao${qs}`));
  }
  async function csv(qs: string) {
    const { GET } = await import("@/app/api/contas-receber/exportar/route");
    const res = await GET(new NextRequest(`http://localhost/api/contas-receber/exportar${qs}`));
    // O BOM fica no texto (o text() da resposta o tiraria)
    const texto = new TextDecoder("utf-8", { ignoreBOM: true }).decode(new Uint8Array(await res.arrayBuffer()));
    const linhas = texto.replace(/^\uFEFF/, "").split("\n").map((l) => l.slice(1, -1).split('";"'));
    return { res, texto, cabecalho: linhas[0], linhas: linhas.slice(1) };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/(dashboard)/financeiro/contas-receber/page");
    await import("@/app/api/contas-receber/relatorios/relacao/route");
    await import("@/app/api/contas-receber/exportar/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício Ltda", nomeFantasia: "Clima Fictício", cnpj: "12345678000190", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício São Lucas", cpfCnpj: "11111111000111" },
      { id: "c2", empresaId: "e1", nome: "Padaria Pão Quente", cpfCnpj: "33333333000133" },
      { id: "cX", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "22222222000122" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbA", empresaId: "e1", nome: "Inter PJ" },
      { id: "cbX", empresaId: "e2", nome: "Banco da outra" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cat1", empresaId: "e1", nome: "Manutenção preventiva", tipo: "RECEITA" },
      { id: "cat2", empresaId: "e1", nome: "Peças", tipo: "RECEITA" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "cc1", empresaId: "e1", nome: "Obras" },
      { id: "cc2", empresaId: "e1", nome: "Contratos" },
    ] });
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-43", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: d("2026-01-01") } });
    await prisma.contaReceberRecorrencia.create({ data: {
      id: "rec1", empresaId: "e1", clienteId: "c2", descricao: "Locação de 2 splits", valor: 150, diaVencimento: 10,
      primeiroVencimento: d("2026-07-10"), competenciaInicial: d("2026-07-01"), ocorrencias: 12,
    } });

    // A conta com tudo: recebida em parte, com rateio (dois centros), contrato, previsão, competência, código e NSU
    await conta("FULL", {
      valor: 1000, valorRecebido: 400, dataRecebimento: d("2026-11-18"), formaPagamento: "PIX", contaBancariaId: "cbA",
      previsaoRecebimento: d("2026-11-25"), dataCompetencia: d("2026-11-01"), codigoReferencia: "PED-9", nsu: "123456",
      categoriaId: "cat1", centroCustoId: "cc1", contratoId: "ct1", dataVencimento: d("2026-11-20"),
    });
    await prisma.contaReceberRateio.create({ data: {
      empresaId: "e1", contaReceberId: "FULL", categoriaId: "cat1", valor: 600, percentual: 60, ordem: 0,
      centros: { create: [{ empresaId: "e1", centroCustoId: "cc1", valor: 600, percentual: 100 }] },
    } });
    await prisma.contaReceberRateio.create({ data: {
      empresaId: "e1", contaReceberId: "FULL", categoriaId: "cat2", valor: 400, percentual: 40, ordem: 1,
      centros: { create: [{ empresaId: "e1", centroCustoId: "cc2", valor: 400, percentual: 100 }] },
    } });
    // A ocorrência 5 de 12 da repetição, vencida
    await conta("REP", { clienteId: "c2", recorrenciaId: "rec1", recorrenciaNumero: 5, valor: 150, status: "ATRASADO", dataVencimento: d("2026-11-10") });
    // Antiga, só com o texto do banco
    await conta("ANT", { banco: "Bradesco agência 1", valor: 75.5, dataVencimento: d("2026-11-01"), status: "ATRASADO" });
    // Sem vencimento, recebida, cancelada (fora da lista padrão)
    await conta("SEM", { valor: 220, status: "PREVISTO", dataVencimento: null });
    await conta("REC", { clienteId: "c2", valor: 330, status: "RECEBIDO", dataRecebimento: d("2026-11-05"), dataVencimento: d("2026-11-05"), formaPagamento: "BOLETO" });
    await conta("CAN", { valor: 999, status: "CANCELADO", dataVencimento: d("2026-11-20") });
    // A renegociação: a original (não soma no Valor) e a nova
    await conta("NOVA", { valor: 700, dataVencimento: d("2026-12-20") });
    await conta("ORIG", { valor: 650, status: "RENEGOCIADO", renegociadaEmId: "NOVA", dataVencimento: d("2026-09-10") });
    // Da outra empresa, com o que poderia casar
    await prisma.contaReceber.create({ data: {
      id: "X-OUTRA", empresaId: "e2", clienteId: "cX", numero: "X-OUTRA", descricao: "Alheia PED-9", valor: 9999, status: "A_RECEBER",
      dataVencimento: d("2026-11-20"), contaBancariaId: "cbX", codigoReferencia: "PED-9",
    } });

    logar();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  describe("Relação de contas a receber (PDF)", () => {
    it("o mesmo filtro e a mesma ordem da tela (agrupados por vencimento); o total é o 'Total do filtro' da tela", async () => {
      const filtros: Record<string, string>[] = [
        {}, { contas: "cbA" }, { contas: "branco" }, { origem: "REPETICAO" }, { q: "PED-9" }, { status: "VENCIDO" }, { card: "VENCIDO" },
        { cancelados: "1" }, { clienteId: "c2" }, { categoria: "cat2" }, { centro: "cc2" }, { periodo: "", mes: "2026-11" },
        { ordem: "total", dir: "desc" }, { ordem: "situacao" }, { ordem: "aReceber", dir: "desc" }, { ordem: "resumo" },
      ];
      for (const sp of filtros) {
        const t = await tela(sp);
        const m = await relacao(sp);
        // A tela agrupada pelo vencimento, sem trocar a ordem dentro do dia (sort estável); sem vencimento no fim
        const chave = (c: { dataVencimento: string | null }) => c.dataVencimento?.slice(0, 10) ?? "~sem";
        const esperado = [...t.contas].sort((a, b) => (chave(a) < chave(b) ? -1 : chave(a) > chave(b) ? 1 : 0)).map((c) => c.numero);
        expect(numerosDaRelacao(m), JSON.stringify(sp)).toEqual(esperado);
        expect(m.total.quantidade).toBe(t.total);
        expect(m.total.valor, JSON.stringify(sp)).toBe(Math.round(t.totalFiltrado * 100));
        expect(m.total.emAberto, JSON.stringify(sp)).toBe(Math.round(t.abertoFiltrado * 100));
      }
      // Dentro do dia, a ordem da tela: por total, do maior
      const m = await relacao({ ordem: "total", dir: "desc", periodo: "", mes: "2026-11" });
      const g20 = m.grupos.find((g) => g.chave === "2026-11-20")!;
      expect(g20.linhas.map((l) => l.numero)).toEqual(["FULL"]);
      expect(m.grupos.map((g) => g.chave)).toEqual(["2026-11-01", "2026-11-05", "2026-11-10", "2026-11-20"]);
    });

    it("linhas como a lista: número com '5/12', '2 categorias', situação com os dias e '(parcial)'; sem vencimento no fim", async () => {
      const m = await relacao();
      const linhas = Object.fromEntries(m.grupos.flatMap((g) => g.linhas).map((l) => [l.numero, l]));
      expect(linhas["REP (5/12)"]).toMatchObject({ cliente: "Padaria Pão Quente", situacao: "Vencido 5 dias", valor: 15000, emAberto: 15000 });
      expect(linhas.FULL).toMatchObject({ categoria: "2 categorias", situacao: "A vencer (parcial)", valor: 100000, recebido: 40000, emAberto: 60000 });
      expect(linhas.ORIG).toMatchObject({ situacao: "Renegociada", emAberto: null });
      expect(m.grupos.at(-1)!.rotulo).toBe("Sem vencimento");
      expect(m.grupos[0].rotulo).toBe("Vencimento em 10/09/2026");
      expect(m.empresa).toBe("Clima Fictício Ltda"); // a razão social, como no cabeçalho do Conta Azul
      expect(m.logo).toBeNull();
      expect(m.geradoEm).toBe("15/11/2026 às 12:00");
    });

    it("o cabeçalho tem o filtro em texto, com os nomes da empresa (o id de outra empresa não mostra nada dela)", async () => {
      const m = await relacao({ contas: "cbA,branco", clienteId: "c1", centro: "cc1", categoria: "cat1", periodo: "", mes: "2026-11" });
      expect(m.filtro).toEqual([
        "Vencimento: Novembro de 2026", "Conta: Inter PJ, (Em branco)", "Cliente: Hospital Fictício São Lucas", "Categoria: Manutenção preventiva", "Centro de custo: Obras",
      ]);
      const alheio = await relacao({ contas: "cbX", clienteId: "cX" });
      expect(alheio.filtro).toEqual(["Vencimento: Todo o período", "Conta: (conta não encontrada)", "Cliente: (cliente não encontrado)"]);
      expect(alheio.grupos).toEqual([]);
    });

    it("só a empresa da sessão: a rota usa a empresa do login, nunca a de um parâmetro", async () => {
      expect(numerosDaRelacao(await relacao({ q: "PED-9" }))).toEqual(["FULL"]);
      expect(numerosDaRelacao(await relacao({ q: "PED-9" }, "e2"))).toEqual(["X-OUTRA"]);
      expect(numerosDaRelacao(await relacao())).not.toContain("X-OUTRA");
      // A rota: logado na e2, só a conta dela (um empresaId na query não muda nada)
      logar("e2");
      const res = await pdf("?periodo=todos&empresaId=e1");
      expect(res.status).toBe(200);
      expect((await PDFDocument.load(await res.arrayBuffer())).getPageCount()).toBe(1);
      logar();
    });

    it("a rota responde application/pdf, que abre no pdf-lib; lista vazia = PDF de uma folha (não erro)", async () => {
      const res = await pdf("?periodo=todos");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toContain("relacao-contas-a-receber.pdf");
      const doc = await PDFDocument.load(await res.arrayBuffer());
      // As folhas da paginação (uma linha de filtro: "Vencimento: Todo o período")
      const { paginarRelacao } = await import("@/lib/financeiro/relacao-receber");
      const { capacidadesRelacao } = await import("@/lib/financeiro/relacao-receber-pdf");
      expect(doc.getPageCount()).toBe(paginarRelacao(await relacao(), capacidadesRelacao(1)).length);
      expect(doc.getTitle()).toBe("Relação de contas a receber");
      const vazio = await pdf("?periodo=todos&q=nada-casa-com-isto");
      expect(vazio.status).toBe(200);
      expect((await PDFDocument.load(await vazio.arrayBuffer())).getPageCount()).toBe(1);
    });

    it("muitas linhas: as folhas da paginação (100 contas de um dia = 4 folhas em A4 deitado)", async () => {
      await prisma.contaReceber.createMany({ data: Array.from({ length: 100 }, (_, i) => ({
        id: `LOTE-${i}`, empresaId: "e1", clienteId: "c1", numero: `LOTE-${String(i).padStart(3, "0")}`, descricao: "Lote fictício", valor: 10,
        status: "A_RECEBER", dataVencimento: d("2026-12-15"),
      })) });
      const { paginarRelacao } = await import("@/lib/financeiro/relacao-receber");
      const { capacidadesRelacao } = await import("@/lib/financeiro/relacao-receber-pdf");
      const m = await relacao({ q: "Lote fictício" });
      expect(m.total).toEqual({ quantidade: 100, valor: 100000, recebido: 0, emAberto: 100000 });
      expect(paginarRelacao(m, capacidadesRelacao(1))).toHaveLength(4);
      const res = await pdf("?periodo=todos&q=Lote%20fict%C3%ADcio");
      const doc = await PDFDocument.load(await res.arrayBuffer());
      expect(doc.getPageCount()).toBe(4);
      expect(doc.getPage(0).getWidth()).toBeGreaterThan(doc.getPage(0).getHeight());
      await prisma.contaReceber.deleteMany({ where: { descricao: "Lote fictício" } });
    });

    it("sem a permissão de contas a receber: 403; sem login: 401", async () => {
      logar("e1", montarPermissoes({ financeiro: ["visualizar"] }));
      expect((await pdf("?periodo=todos")).status).toBe(403);
      sessao.atual = null;
      expect((await pdf("?periodo=todos")).status).toBe(401);
      logar();
    });
  });

  describe("Exportar (CSV)", () => {
    it("as colunas de antes no mesmo lugar e as novas no fim, preenchidas", async () => {
      const { cabecalho, linhas, res, texto } = await csv("?periodo=todos");
      expect(res.headers.get("content-type")).toContain("text/csv");
      expect(texto.startsWith("\uFEFF")).toBe(true);
      expect(cabecalho).toEqual([
        "Número", "Cliente", "CNPJ", "Descrição", "Categoria", "Vencimento", "Valor", "Status", "Parcela", "Recebido", "Em aberto",
        "Previsão de recebimento", "Data do recebimento", "Forma de recebimento", "Conta de recebimento", "Competência",
        "Código de referência", "Centro de custo", "Rateio", "Origem", "Documento de origem", "Data do lançamento", "NSU",
      ]);
      const por = Object.fromEntries(linhas.map((l) => [l[0], l]));
      expect(por.FULL).toEqual([
        "FULL", "Hospital Fictício São Lucas", "11111111000111", "Conta FULL", "Manutenção preventiva", "20/11/2026", "1000", "A vencer", "", "400", "600",
        "25/11/2026", "18/11/2026", "PIX", "Inter PJ", "01/11/2026", "PED-9", "Obras, Contratos",
        "Manutenção preventiva: 600 (60%); Peças: 400 (40%)", "Contrato", "Contrato CT-43", "01/11/2026", "123456",
      ]);
      expect(por.REP.slice(8, 9)).toEqual(["5/12"]);
      expect(por.REP[19]).toBe("Repetição");
      expect(por.ANT[14]).toBe("Bradesco agência 1"); // a conta antiga mostra o texto do banco
      expect(por.ANT[19]).toBe("Lançamento manual");
      expect(por.NOVA[19]).toBe("Renegociação");
      expect(por.REC.slice(12, 14)).toEqual(["05/11/2026", "Boleto"]);
      expect(por.SEM[5]).toBe("");
      // Cada linha com as 23 colunas
      for (const l of linhas) expect(l).toHaveLength(23);
    });

    it("o mesmo filtro e a mesma ordem da tela", async () => {
      for (const sp of [{}, { ordem: "total", dir: "desc" }, { ordem: "situacao" }, { ordem: "aReceber" }, { contas: "cbA,branco" }, { origem: "CONTRATO" }, { cancelados: "1", ordem: "vencimento", dir: "desc" }] as Record<string, string>[]) {
        const t = await tela(sp);
        const qs = new URLSearchParams({ periodo: "todos", ...sp }).toString();
        const { linhas } = await csv(`?${qs}`);
        expect(linhas.map((l) => l[0]), JSON.stringify(sp)).toEqual(t.contas.map((c) => c.numero));
      }
    });

    it("só a empresa da sessão", async () => {
      expect((await csv("?periodo=todos&q=PED-9")).linhas.map((l) => l[0])).toEqual(["FULL"]);
      expect((await csv("?periodo=todos")).texto).not.toContain("X-OUTRA");
      logar("e2");
      expect((await csv("?periodo=todos")).linhas.map((l) => l[0])).toEqual(["X-OUTRA"]);
      logar();
    });
  });
});

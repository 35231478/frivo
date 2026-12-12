/**
 * Contas a pagar, P8 (proposta, Parte 4), PostgreSQL real, a PÁGINA real e as ROTAS reais:
 *  - Relação de contas a pagar (PDF): responde application/pdf, abre no pdf-lib; só traz contas da empresa da sessão; o
 *    filtro e a ordem são os da tela (a mesma função comum), e o total é o "Total do filtro" da tela; o cabeçalho tem os
 *    nomes do filtro; sem login = 401, sem permissão = 403;
 *  - Exportar (CSV): as colunas de antes no mesmo lugar e as novas no fim, preenchidas; o filtro e a ordem da tela;
 *    só a empresa da sessão;
 *  - o período soma aos outros filtros (categoria, Conta, Mais filtros) na tela, no PDF e na planilha.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorios-pagar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorios_pagar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({}), usePathname: () => "/" }));

/** "Agora": 15/11/2026, meio-dia em Brasília */
const AGORA = new Date("2026-11-15T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const logar = (empresaId = "e1", permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Contas a pagar, Relatórios e Exportar do P8 (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const conta = (numero: string, dados: Record<string, unknown> = {}) => {
    const valor = Number(dados.valorTotal ?? 100);
    return prisma.contaPagar.create({ data: {
      id: numero, empresaId: "e1", fornecedorId: "f1", fornecedor: "Elétrica Fictícia", numero, descricao: `Conta ${numero}`,
      valorTotal: valor, saldoRestante: valor, status: "PENDENTE", dataVencimento: d("2026-11-20"),
      criadoEm: new Date(Date.UTC(2026, 10, 1, 15, 0, ++seq)), ...dados,
    } });
  };

  async function tela(sp: Record<string, string> = {}) {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-pagar/page");
    const el: any = await Pagina({ searchParams: Promise.resolve({ periodo: "todos", por: "100", ...sp }) });
    return el.props as { contas: { numero: string; dataVencimento: string | null }[]; total: number; totalFiltrado: number; totalAberto: number };
  }
  async function relacao(sp: Record<string, string> = {}, empresaId = "e1") {
    const { dadosDaRelacaoPagar } = await import("@/lib/financeiro/relacao-pagar-server");
    return dadosDaRelacaoPagar({ empresaId, sp: { periodo: "todos", ...sp }, agora: AGORA });
  }
  const numerosDaRelacao = (m: { grupos: { linhas: { numero: string }[] }[] }) => m.grupos.flatMap((g) => g.linhas.map((l) => l.numero.replace(/ \([\d/]+\)$/, "")));
  async function pdf(qs: string) {
    const { GET } = await import("@/app/api/contas-pagar/relatorios/relacao/route");
    return GET(new NextRequest(`http://localhost/api/contas-pagar/relatorios/relacao${qs}`));
  }
  async function csv(qs: string) {
    const { GET } = await import("@/app/api/contas-pagar/exportar/route");
    const res = await GET(new NextRequest(`http://localhost/api/contas-pagar/exportar${qs}`));
    const texto = new TextDecoder("utf-8", { ignoreBOM: true }).decode(new Uint8Array(await res.arrayBuffer()));
    const linhas = texto.replace(/^﻿/, "").split("\n").map((l) => l.slice(1, -1).split('";"'));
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
    await import("@/app/(dashboard)/financeiro/contas-pagar/page");
    await import("@/app/api/contas-pagar/relatorios/relacao/route");
    await import("@/app/api/contas-pagar/exportar/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício Ltda", nomeFantasia: "Clima Fictício", cnpj: "12345678000190", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@x.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x" } });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Elétrica Fictícia", documento: "11111111000111" },
      { id: "f2", empresaId: "e1", nome: "Gás Fictício" },
      { id: "fX", empresaId: "e2", nome: "Fornecedor da outra" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbA", empresaId: "e1", nome: "Inter PJ" },
      { id: "cbX", empresaId: "e2", nome: "Banco da outra" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cat1", empresaId: "e1", nome: "Peças", tipo: "DESPESA" },
      { id: "cat2", empresaId: "e1", nome: "Frete", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "cc1", empresaId: "e1", nome: "Obras" },
      { id: "cc2", empresaId: "e1", nome: "Contratos" },
    ] });
    await prisma.contaPagarRecorrencia.create({ data: {
      id: "rec1", empresaId: "e1", descricao: "Aluguel do galpão", favorecidoNome: "Gás Fictício", diaVencimento: 10, valor: 150, inicioAno: 2026, inicioMes: 7,
    } });
    await prisma.notaCompra.create({ data: {
      id: "nf1", empresaId: "e1", fornecedorId: "f1", chaveAcesso: "1".repeat(44), numero: "4521", serie: "1", dataEmissao: d("2026-11-01"),
      valorTotal: 300, xml: "<nfe/>", emitenteNome: "Elétrica Fictícia", emitenteCnpj: "11111111000111",
    } });

    // A conta com tudo: paga em parte, com rateio (dois centros), previsão, competência, código, agendada
    await conta("FULL", {
      valorTotal: 1000, valorPago: 400, saldoRestante: 600, status: "PAGO_PARCIAL", dataPagamento: d("2026-11-12"), formaPagamento: "PIX",
      contaBancariaId: "cbA", previsaoPagamento: d("2026-11-25"), dataCompetencia: d("2026-11-01"), codigoReferencia: "PED-9",
      categoriaId: "cat1", centroCustoId: "cc1", agendadoEm: new Date("2026-11-14T13:30:00.000Z"), agendadoPorId: "uA",
    });
    await prisma.contaPagarRateio.create({ data: {
      empresaId: "e1", contaPagarId: "FULL", categoriaId: "cat1", valor: 600, percentual: 60, ordem: 0,
      centros: { create: [{ empresaId: "e1", centroCustoId: "cc1", valor: 600, percentual: 100 }] },
    } });
    await prisma.contaPagarRateio.create({ data: {
      empresaId: "e1", contaPagarId: "FULL", categoriaId: "cat2", valor: 400, percentual: 40, ordem: 1,
      centros: { create: [{ empresaId: "e1", centroCustoId: "cc2", valor: 400, percentual: 100 }] },
    } });
    // Da repetição, vencida
    await conta("REP", { fornecedorId: "f2", fornecedor: "Gás Fictício", recorrenciaId: "rec1", refAno: 2026, refMes: 11, valorTotal: 150, status: "VENCIDO", dataVencimento: d("2026-11-10") });
    // A parcela 2/3 da nota de compra
    await conta("NF-2", { notaCompraId: "nf1", parcelaNumero: 2, parcelaTotal: 3, valorTotal: 100, categoriaId: "cat2", dataVencimento: d("2026-11-01") });
    // Sem fornecedor de cadastro (texto antigo), sem vencimento, paga, cancelada (fora da lista padrão)
    await conta("ANT", { fornecedorId: null, fornecedor: "Fornecedor antigo em texto", valorTotal: 75.5, dataVencimento: null });
    await conta("PAG", { fornecedorId: "f2", fornecedor: "Gás Fictício", valorTotal: 330, valorPago: 330, saldoRestante: 0, status: "PAGO_TOTAL", dataPagamento: d("2026-11-05"), dataVencimento: d("2026-11-05"), formaPagamento: "BOLETO" });
    await conta("CAN", { valorTotal: 999, status: "CANCELADO", dataVencimento: d("2026-11-20") });
    // Do mês seguinte, com a categoria cat2 (o período de novembro a tira)
    await conta("DEZ", { valorTotal: 50, categoriaId: "cat2", dataVencimento: d("2026-12-10") });
    // Da outra empresa, com o que poderia casar
    await prisma.contaPagar.create({ data: {
      id: "X-OUTRA", empresaId: "e2", fornecedorId: "fX", fornecedor: "Fornecedor da outra", numero: "X-OUTRA", descricao: "Alheia PED-9",
      valorTotal: 9999, saldoRestante: 9999, status: "PENDENTE", dataVencimento: d("2026-11-20"), contaBancariaId: "cbX", codigoReferencia: "PED-9",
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

  describe("Relação de contas a pagar (PDF)", () => {
    it("o mesmo filtro e a mesma ordem da tela (agrupados por vencimento); o total é o 'Total do filtro' da tela", async () => {
      const filtros: Record<string, string>[] = [
        {}, { contas: "cbA" }, { contas: "branco" }, { origem: "REPETICAO" }, { origem: "NF" }, { origem: "MANUAL" }, { fornecedor: "PED-9" },
        { status: "VENCIDO" }, { card: "VENCIDO" }, { cancelados: "1" }, { fornecedorId: "f2" }, { categoria: "cat2" }, { centro: "cc2" },
        { agendado: "SIM" }, { periodo: "", mes: "2026-11" }, { periodo: "", mes: "2026-11", categoria: "cat2" },
        { ordem: "total", dir: "desc" }, { ordem: "situacao" }, { ordem: "aPagar", dir: "desc" }, { ordem: "resumo" },
      ];
      for (const sp of filtros) {
        const t = await tela(sp);
        const m = await relacao(sp);
        const chave = (c: { dataVencimento: string | null }) => c.dataVencimento?.slice(0, 10) ?? "~sem";
        const esperado = [...t.contas].sort((a, b) => (chave(a) < chave(b) ? -1 : chave(a) > chave(b) ? 1 : 0)).map((c) => c.numero);
        expect(numerosDaRelacao(m), JSON.stringify(sp)).toEqual(esperado);
        expect(m.total.quantidade).toBe(t.total);
        expect(m.total.valor, JSON.stringify(sp)).toBe(Math.round(t.totalFiltrado * 100));
        expect(m.total.emAberto, JSON.stringify(sp)).toBe(Math.round(t.totalAberto * 100));
      }
    });

    it("o período soma à categoria (não troca): novembro com Frete = a parcela da nota e a do rateio, sem a de dezembro", async () => {
      expect(numerosDaRelacao(await relacao({ periodo: "", mes: "2026-11", categoria: "cat2" }))).toEqual(["NF-2", "FULL"]);
      expect((await tela({ periodo: "", mes: "2026-11", categoria: "cat2" })).contas.map((c) => c.numero)).toEqual(["NF-2", "FULL"]);
      expect(numerosDaRelacao(await relacao({ categoria: "cat2" }))).toContain("DEZ");
    });

    it("linhas como a lista: '2/3', '2 categorias', Agendado, fornecedor em texto; sem vencimento no fim", async () => {
      const m = await relacao();
      const linhas = Object.fromEntries(m.grupos.flatMap((g) => g.linhas).map((l) => [l.numero, l]));
      expect(linhas["NF-2 (2/3)"]).toMatchObject({ cliente: "Elétrica Fictícia", categoria: "Frete", valor: 10000, emAberto: 10000 });
      expect(linhas.FULL).toMatchObject({ categoria: "2 categorias", situacao: "Agendado", valor: 100000, recebido: 40000, emAberto: 60000 });
      expect(linhas.PAG).toMatchObject({ recebido: 33000, emAberto: 0 });
      expect(linhas.ANT).toMatchObject({ cliente: "Fornecedor antigo em texto" });
      expect(m.grupos.at(-1)!.rotulo).toBe("Sem vencimento");
      expect(m.colunas).toEqual({ pessoa: "Fornecedor", quitado: "Pago" });
      expect(m.titulo).toBe("Relação de contas a pagar");
      expect(m.empresa).toBe("Clima Fictício Ltda"); // a razão social, como no cabeçalho do Conta Azul
      expect(m.logo).toBeNull();
    });

    it("o cabeçalho tem o filtro em texto, com os nomes da empresa (o id de outra empresa não mostra nada dela)", async () => {
      const m = await relacao({ contas: "cbA,branco", fornecedorId: "f1", centro: "cc1", categoria: "cat1", agendado: "SIM", periodo: "", mes: "2026-11" });
      expect(m.filtro).toEqual([
        "Vencimento: Novembro de 2026", "Conta: Inter PJ, (Em branco)", "Fornecedor: Elétrica Fictícia", "Categoria: Peças", "Centro de custo: Obras",
        "Situação do agendamento: Agendadas",
      ]);
      const alheio = await relacao({ contas: "cbX", fornecedorId: "fX" });
      expect(alheio.filtro).toEqual(["Vencimento: Todo o período", "Conta: (conta não encontrada)", "Fornecedor: (fornecedor não encontrado)"]);
      expect(alheio.grupos).toEqual([]);
    });

    it("só a empresa da sessão; a rota responde application/pdf que abre no pdf-lib", async () => {
      expect(numerosDaRelacao(await relacao({ fornecedor: "PED-9" }))).toEqual(["FULL"]);
      expect(numerosDaRelacao(await relacao({ fornecedor: "PED-9" }, "e2"))).toEqual(["X-OUTRA"]);
      const res = await pdf("?periodo=todos");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toContain("relacao-contas-a-pagar.pdf");
      const doc = await PDFDocument.load(await res.arrayBuffer());
      expect(doc.getTitle()).toBe("Relação de contas a pagar");
      expect(doc.getPage(0).getWidth()).toBeGreaterThan(doc.getPage(0).getHeight());
      logar("e2");
      const outra = await pdf("?periodo=todos&empresaId=e1");
      expect((await PDFDocument.load(await outra.arrayBuffer())).getPageCount()).toBe(1);
      logar();
      const vazio = await pdf("?periodo=todos&fornecedor=nada-casa-com-isto");
      expect(vazio.status).toBe(200);
    });

    it("sem a permissão de ver o financeiro: 403; sem login: 401", async () => {
      logar("e1", montarPermissoes({ estoque: ["visualizar"] }));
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
      expect(texto.startsWith("﻿")).toBe(true);
      expect(cabecalho).toEqual([
        "Número", "Fornecedor", "CNPJ/CPF", "Descrição", "Categoria", "Centro de custo", "Vencimento", "Valor", "Situação", "Pago", "Em aberto",
        "Previsão de pagamento", "Data do pagamento", "Forma de pagamento", "Conta de pagamento", "Competência", "Código de referência",
        "Parcela", "Rateio", "Origem", "Documento de origem", "Data do lançamento", "Agendado em",
      ]);
      const por = Object.fromEntries(linhas.map((l) => [l[0], l]));
      expect(por.FULL).toEqual([
        "FULL", "Elétrica Fictícia", "11111111000111", "Conta FULL", "2 categorias", "Obras, Contratos", "20/11/2026", "1000", "Agendado", "400", "600",
        "25/11/2026", "12/11/2026", "PIX", "Inter PJ", "01/11/2026", "PED-9",
        "", "Peças: 600 (60%); Frete: 400 (40%)", "Lançamento manual", "", "01/11/2026", "14/11/2026 às 10:30",
      ]);
      expect(por["NF-2"].slice(17, 21)).toEqual(["2/3", "", "Nota de compra", "Nota de compra 4521"]);
      expect(por.REP[19]).toBe("Repetição");
      expect(por.ANT[1]).toBe("Fornecedor antigo em texto");
      expect(por.ANT[6]).toBe("");
      expect(por.PAG.slice(12, 14)).toEqual(["05/11/2026", "Boleto"]);
      for (const l of linhas) expect(l).toHaveLength(23);
    });

    it("o mesmo filtro e a mesma ordem da tela", async () => {
      for (const sp of [{}, { ordem: "total", dir: "desc" }, { ordem: "situacao" }, { ordem: "aPagar" }, { contas: "cbA,branco" }, { origem: "NF" },
        { cancelados: "1", ordem: "vencimento", dir: "desc" }, { periodo: "", mes: "2026-11", categoria: "cat2" }] as Record<string, string>[]) {
        const t = await tela(sp);
        const qs = new URLSearchParams({ periodo: "todos", ...sp }).toString();
        const { linhas } = await csv(`?${qs}`);
        expect(linhas.map((l) => l[0]), JSON.stringify(sp)).toEqual(t.contas.map((c) => c.numero));
      }
    });

    it("só a empresa da sessão", async () => {
      expect((await csv("?periodo=todos&fornecedor=PED-9")).linhas.map((l) => l[0])).toEqual(["FULL"]);
      expect((await csv("?periodo=todos")).texto).not.toContain("X-OUTRA");
      logar("e2");
      expect((await csv("?periodo=todos")).linhas.map((l) => l[0])).toEqual(["X-OUTRA"]);
      logar();
    });
  });
});

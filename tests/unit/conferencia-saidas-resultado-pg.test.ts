/**
 * Os números do resultado e do caixa em toda saída do sistema: DRE, competência, fluxo de caixa (diário e mensal),
 * extrato e saldo das contas têm o mesmo valor na tela, na impressão, no PDF, na planilha, nos relatórios agendados por
 * e-mail, no pacote do contador, na Visão geral e na Frivo IA. Os valores esperados são os calculados à mão.
 *  - e1: a empresa fictícia de docs/financeiro/conferencia-numeros.md, em 22/12/2026;
 *  - e2: os casos da virada, em 31/12/2026 às 23h30 (já é 2027 em UTC). A conta à mão está em montarVirada.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/conferencia-saidas-resultado-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { trechosDoPdf } from "./pdf-texto-util";
import { permissoesTotais } from "@/lib/permissoes";
import { lerXlsx } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_saidas_resultado_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({ push() {}, replace() {}, refresh() {} }) }));
vi.setConfig({ testTimeout: 60_000 });

const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const r2 = (v: number) => Math.round(v * 100) / 100;
const soma = (vs: number[]) => r2(vs.reduce((s, v) => s + v, 0));
const HOJE = { e1: new Date("2026-12-22T15:00:00Z"), e2: new Date("2027-01-01T02:30:00Z") };
type Empresa = keyof typeof HOJE;
const EMPRESAS: Empresa[] = ["e1", "e2"];

/** Os valores calculados à mão, por empresa */
const ESPERADO = {
  e1: {
    ano: "2026", meses: ["2026-10", "2026-11", "2026-12"],
    saldo: 10105.72, contas: { "Banco Fictício": 8211.62, "Caixa da loja": 2014.6, "Cartão Fictício": -120.5 },
    // Competência: receitas e despesas do mês, com os encargos na data da baixa. Os 800,00 da R9, de outubro, foram
    // renegociados em dezembro: contam em dezembro, e a venda continua em outubro
    competencia: [[3282.34, -1252.5], [11890, -2885.5], [2079.45, -3775.4]],
    receitaBruta: [3250, 12500, 2023.45], receitaLiquida: [3250, 11850, 2023.45], resultado: [2029.84, 9004.5, -1945.95],
    resultadoAno: 9088.39, brutaAno: 17773.45,
    // As vendas: a receita líquida do imposto retido, sem encargo
    vendas: [4050, 11850, 1223.45],
    // Com o imposto retido na fonte, como a Relação de vendas: 650,00 retidos em novembro
    vendasBruto: [4050, 12500, 1223.45],
    // Caixa: entrou e saiu das contas, e o saldo no fim do mês (dezembro com o que ainda vence)
    caixa: [[2979.84, 1200], [933.33, 2845.5], [123.45, 385.4]], caixaAno: -394.28,
    saldoFim: [12279.84, 10367.67, 19321.72],
  },
  e2: {
    ano: "2026", meses: ["2026-10", "2026-11", "2026-12"],
    saldo: 1674.27, contas: { "Banco da virada": 1650.82, "Caixa da virada": 23.45 },
    competencia: [[10, -10], [301.01, -0.1], [825.05, -110.12]],
    receitaBruta: [0, 300, 850.05], receitaLiquida: [0, 300, 825.05], resultado: [0, 300.91, 714.93],
    resultadoAno: 1515.84, brutaAno: 1650.05,
    vendas: [0, 300, 825.05],
    vendasBruto: [0, 300, 850.05],
    caixa: [[500, 0], [34.24, 0], [150.1, 10.07]], caixaAno: 674.27,
    saldoFim: [1500, 1534.24, 1674.27],
  },
} as const;

/**
 * A empresa da virada. Saldo inicial de 1.000,00 em 1º/10.
 *  A0 500,00 de setembro, recebida em 10/10 com 10,00 de juros e 10,00 de tarifa: caixa 500,00; competência +10,00 e −10,00
 *  A1 100,00 de novembro em 3 (33,33 + 33,33 + 33,34); a 1ª recebida às 23h30 de 30/11 com 1,01 de juros e multa e 0,10 de
 *     tarifa: caixa de novembro 34,24
 *  A2 200,00 sem data de competência, vence em 20/11, em 2 de 100,00 (20/11 e 20/12): receita de novembro inteira
 *  A3 50,05 de 31/12, recebida às 23h30 de 31/12 com 0,05 de desconto: caixa de dezembro 50,00
 *  A4 300,00 de dezembro, recebida em parte (100,10) e com uma baixa de 50,00 estornada: caixa de dezembro 100,10
 *  A5 500,00 com 5% de ISS retido (cobra 475,00 da 1ª de 2 parcelas; a 2ª, cancelada, leva a parte dela do imposto)
 *  D1 10,00 de 31/12, paga às 23h30 de 31/12 com 0,07 de juros e multa: caixa −10,07
 *  D2 100,00 de dezembro rateada em 33,34 + 33,33 + 33,33, em aberto
 *  T1 23,45 do banco para o caixa: não é receita nem despesa
 */
async function montarVirada(prisma: any) {
  const { criarReceita } = await import("@/lib/financeiro/nova-receita-server");
  const { parcelarConta, registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
  const { estornarRecebimento } = await import("@/lib/financeiro/perda-estorno-server");
  const { criarDespesa } = await import("@/lib/financeiro/nova-despesa-server");
  const { registrarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
  const { criarTransferencia } = await import("@/lib/financeiro/transferencias-server");
  const { conferirRetencaoAvulsa } = await import("@/lib/financeiro/retencao-avulsa");
  const { gravarRateioPagar } = await import("@/lib/financeiro/rateio-pagar-server");
  const { executarLoteReceber } = await import("@/lib/financeiro/lote-server");
  const e = { empresaId: "e2", usuarioId: "u-e2" };
  await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Cliente da virada", cpfCnpj: "44.444.444/0001-44" } });
  await prisma.contaBancaria.createMany({ data: [
    { id: "b2", empresaId: "e2", nome: "Banco da virada", tipo: "CONTA_CORRENTE", padrao: true, saldoInicial: 1000, saldoInicialEm: dia("2026-10-01") },
    { id: "x2", empresaId: "e2", nome: "Caixa da virada", tipo: "CAIXA", saldoInicial: 0, saldoInicialEm: dia("2026-10-01") },
  ] });
  await prisma.categoriaFinanceira.createMany({ data: [
    { id: "g301b", empresaId: "e2", nome: "Receitas de serviços", grupo: true, codigo: "3.01", tipo: "RECEITA" },
    { id: "g402b", empresaId: "e2", nome: "Custos dos serviços", grupo: true, codigo: "4.02", tipo: "DESPESA" },
  ] });
  await prisma.categoriaFinanceira.createMany({ data: [
    { id: "serv2", empresaId: "e2", nome: "Serviços", tipo: "RECEITA", grupoId: "g301b" }, { id: "mat2", empresaId: "e2", nome: "Material", tipo: "DESPESA", grupoId: "g402b" },
    { id: "esc2", empresaId: "e2", nome: "Escritório", tipo: "DESPESA", grupoId: "g402b" }, { id: "alu2", empresaId: "e2", nome: "Aluguel", tipo: "DESPESA", grupoId: "g402b" },
  ] });
  await prisma.centroCusto.create({ data: { id: "cc2", empresaId: "e2", nome: "Campo" } });
  const tx = <T,>(f: (t: any) => Promise<T>): Promise<T> => prisma.$transaction(f, { timeout: 20_000 });
  const receita = (descricao: string, valor: number, comp: string, venc: string, extra: object = {}): Promise<any> => tx((t) => criarReceita(t, { ...e, entrada: {
    clienteId: "c2", clienteCnpj: null, descricao, valor, dataCompetencia: dia(comp), dataVencimento: dia(venc), categoriaId: "serv2", categoria: "Serviços",
    centroCustoId: null, contaBancariaId: "b2", banco: null, formaPagamento: "PIX", observacao: null, codigoReferencia: null, nsu: null, ...extra,
  } as any }));
  const receber = (contaId: string, data: Date, extra: object = {}): Promise<any> => tx((t) => registrarRecebimento(t, { ...e, contaId, data, origem: "MANUAL", contaBancariaId: "b2", ...extra } as any));
  const parcelar = (contaId: string, parcelas: { vencimento: string; valor: number }[]): Promise<any> => tx((t) => parcelarConta(t, { ...e, contaId, parcelas }));

  const a0 = await receita("A0", 500, "2026-09-10", "2026-09-10");
  await receber(a0.id, dia("2026-10-10"), { jurosMulta: 10, tarifa: 10 });
  const a1 = await receita("A1", 100, "2026-11-10", "2026-11-10");
  const p1 = await parcelar(a1.id, [{ vencimento: "2026-11-10", valor: 33.33 }, { vencimento: "2026-12-10", valor: 33.33 }, { vencimento: "2027-01-10", valor: 33.34 }]);
  await receber(p1[0].id, new Date("2026-12-01T02:30:00Z"), { jurosMulta: 1.01, multa: 0.34, tarifa: 0.1 });
  const a2 = await receita("A2", 200, "2026-11-20", "2026-11-20");
  await prisma.contaReceber.update({ where: { id: a2.id }, data: { dataCompetencia: null } });
  await parcelar(a2.id, [{ vencimento: "2026-11-20", valor: 100 }, { vencimento: "2026-12-20", valor: 100 }]);
  const a3 = await receita("A3", 50.05, "2026-12-31", "2026-12-31");
  await receber(a3.id, new Date("2027-01-01T02:30:00Z"), { desconto: 0.05 });
  const a4 = await receita("A4", 300, "2026-12-02", "2026-12-02");
  await receber(a4.id, dia("2026-12-05"), { valor: 100.1 });
  const b4 = await receber(a4.id, dia("2026-12-06"), { valor: 50 });
  await tx((t) => estornarRecebimento(t, { ...e, contaId: a4.id, recebimentoId: b4.recebimentoId, motivo: "Baixa errada" } as any));
  const ret: any = conferirRetencaoAvulsa({ valorBruto: 1000, aliquotas: { iss: 5 } } as any, 950);
  const a5 = await receita("A5", 950, "2026-12-03", "2026-12-03", { retencao: ret.campos });
  const p5 = await parcelar(a5.id, [{ vencimento: "2026-12-03", valor: 475 }, { vencimento: "2027-01-03", valor: 475 }]);
  await executarLoteReceber({ ...e, motivo: "Conferência", acao: "cancelar", ids: [p5[1].id] } as any);

  const despesa = (descricao: string, valor: number, d: string): Promise<any> => tx((t) => criarDespesa(t, { empresaId: "e2", entrada: {
    favorecido: "Fornecedor da virada", descricao, valor, dataCompetencia: d, dataVencimento: d, categoriaId: "mat2", centroCustoId: null, contaBancariaId: "b2", criadoPorId: "u-e2",
  } as any }));
  const d1 = await despesa("D1", 10, "2026-12-31");
  await tx((t) => registrarPagamentoPagar(t, { empresaId: "e2", contaId: d1.id, pagamento: { valor: 10.07, jurosMulta: 0.07, multa: 0.02, dataPagamento: new Date("2027-01-01T02:30:00Z"), contaBancariaId: "b2", usuarioId: "u-e2" } as any }));
  const d2 = await despesa("D2", 100, "2026-12-15");
  const centro = (valor: number) => [{ centroCustoId: "cc2", valor, percentual: 100 }];
  await tx((t) => gravarRateioPagar(t, { empresaId: "e2", contaId: d2.id, linhas: [
    { categoriaId: "mat2", valor: 33.34, percentual: 33.34, centros: centro(33.34) }, { categoriaId: "esc2", valor: 33.33, percentual: 33.33, centros: centro(33.33) },
    { categoriaId: "alu2", valor: 33.33, percentual: 33.33, centros: centro(33.33) },
  ] } as any));
  const t1: any = await criarTransferencia("e2", "u-e2", { contaOrigemId: "b2", contaDestinoId: "x2", descricao: "Troco", observacao: null, data: "2026-12-10", valor: 23.45 } as any, HOJE.e2, prisma);
  expect(t1.ok).toBe(true);
}

/** O texto de um PDF do sistema, um pedaço por item */
const textosDoPdf = trechosDoPdf;
function lerZip(bytes: Uint8Array): Record<string, Buffer> {
  const b = Buffer.from(bytes);
  const saida: Record<string, Buffer> = {};
  for (let p = 0; b.readUInt32LE(p) === 0x04034b50;) {
    const metodo = b.readUInt16LE(p + 8), tam = b.readUInt32LE(p + 18), n = b.readUInt16LE(p + 26), x = b.readUInt16LE(p + 28);
    const dados = b.subarray(p + 30 + n + x, p + 30 + n + x + tam);
    saida[b.subarray(p + 30, p + 30 + n).toString("utf8")] = metodo === 8 ? inflateRawSync(dados) : Buffer.from(dados);
    p += 30 + n + x + tam;
  }
  return saida;
}
/** 1234.5 → "1.234,50" (o que a impressão e o PDF mostram, sem o sinal nem o R$) */
const br = (v: number) => Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

describe.skipIf(!URL_PG)("os números do resultado e do caixa em toda saída (PostgreSQL real)", () => {
  let prisma: any;
  const entrar = (e: Empresa) => {
    vi.setSystemTime(HOJE[e]);
    sessao.atual = { user: { id: `u-${e}`, name: "Ana", email: "a@x.com", empresaId: e, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  };
  const csv = async (rota: string, query: string): Promise<string[][]> => {
    const { GET } = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const res: Response = await GET(new NextRequest(`http://localhost/api/${rota}?${query}`));
    expect(res.status, `${rota}?${query}`).toBe(200);
    const linhas = (await res.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
    // O período e os filtros vêm no fim, depois de uma linha em branco: aqui interessam os números
    return linhas.at(-1)![0].startsWith("Gerado em") ? linhas.slice(0, linhas.findLastIndex((l) => l.length === 1 && l[0] === "")) : linhas;
  };
  const num = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));
  const imprimir = async (tela: string, sp: object) => {
    const Pagina = (await import(/* @vite-ignore */ `@/app/(dashboard)/financeiro/${tela}/imprimir/page`)).default;
    return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve(sp) })).replace(/ /g, " ");
  };
  const ia = async (e: Empresa, nome: string, entrada: object = {}): Promise<any> => {
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const r: any = await executarFerramenta(nome, entrada, { empresaId: e, usuarioId: `u-${e}`, role: "ADMIN", permissoes: permissoesTotais(), agora: HOJE[e] } as any);
    expect(r.ok, r.erro).toBe(true);
    return r.dados;
  };
  /** O arquivo que o agendador anexa ao e-mail (o mensal, enviado no dia 1º do mês seguinte a `mes`) */
  const anexo = async (e: Empresa, id: string, mes: string, formato: "XLSX" | "PDF") => {
    const { gerarRelatorio } = await import("@/lib/relatorios/agendador-server");
    const { diasDoPeriodo } = await import("@/lib/relatorios/agendador-periodos");
    const seguinte = mes === "2026-12" ? "2027-01-01" : `2026-${String(Number(mes.slice(5)) + 1).padStart(2, "0")}-01`;
    expect(diasDoPeriodo("mes-anterior", seguinte).mes).toBe(mes);
    const quem = { empresaId: e, usuarioId: `u-${e}`, id: `u-${e}`, role: "ADMIN", permissoes: permissoesTotais() };
    return gerarRelatorio({ relatorio: id, periodo: "mes-anterior" }, { empresaId: e, hoje: seguinte, formato, empresa: { nome: "Clima", cnpj: "", logo: null }, agora: HOJE[e], quem } as any);
  };
  /** A linha da planilha pelo rótulo (sem o recuo do nível) */
  const linhaDe = (t: unknown[][], rotulo: string) => {
    const l = t.find((x) => String(x[0] ?? "").trim() === rotulo);
    expect(l, `linha ${rotulo}`).toBeTruthy();
    return l!.slice(1).map(Number);
  };
  const valoresDre = (d: { linhas: any[] }, id: string): number[] => {
    const l = d.linhas.find((x) => (x.secao?.id ?? x.id) === id);
    return [...(l.secao ?? l).valores];
  };
  const rotuloDre = (d: { linhas: any[] }, id: string): string => { const l = d.linhas.find((x) => (x.secao?.id ?? x.id) === id); return (l.secao ?? l).rotulo; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(HOJE.e1);
    for (const [i, e] of EMPRESAS.entries()) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima Fictícia ${i + 1}`, cnpj: `1234567800019${i}`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u@${e}.com`, senha: "x" } });
    }
    const { montarEmpresaConferencia } = await import("./helpers/empresa-conferencia");
    await montarEmpresaConferencia(prisma, { empresaId: "e1", usuarioId: "u-e1" });
    vi.setSystemTime(HOJE.e2);
    await montarVirada(prisma);
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  describe.each(EMPRESAS)("empresa %s", (e) => {
    const x = ESPERADO[e];
    beforeEach(() => entrar(e));

    it("saldo das contas: Contas financeiras, Visão geral, fluxo mensal, extrato e o fluxo da IA", async () => {
      const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
      const { contasFinanceirasDaEmpresa } = await import("@/lib/financeiro/contas-financeiras-server");
      const { dadosSaldo } = await import("@/lib/dashboard/visao-geral-server");
      const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
      const porNome = (cs: { nome: string; saldo: number }[]) => Object.fromEntries(cs.map((c) => [c.nome, c.saldo]));
      expect((await saldosDaEmpresa(e, HOJE[e])).total).toBe(x.saldo);
      const contas = await contasFinanceirasDaEmpresa(e, HOJE[e]);
      expect([contas.total, porNome(contas.contas as any)]).toEqual([x.saldo, x.contas]);
      const painel = await dadosSaldo(e, HOJE[e]);
      expect([painel.total, porNome(painel.contas)]).toEqual([x.saldo, x.contas]);
      expect((await fluxoMensalDaEmpresa(e, { ano: "2026" }, HOJE[e])).total.saldoFinal.realizado).toBe(x.saldo);
    });

    it("fluxo diário: tela, planilha, impressão, extrato (tela, planilha e impressão) e a IA", async () => {
      const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
      const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
      for (const [i, mes] of x.meses.entries()) {
        const f = await fluxoDiarioDaEmpresa(e, { mes }, HOJE[e]);
        expect(f.saldoFinal, mes).toBe(x.saldoFim[i]);
        const arq = await csv("financeiro/fluxo-caixa/exportar", `mes=${mes}`);
        const total = arq.at(-1)!;
        expect(total[0]).toBe("Total");
        expect(total.slice(1).map(num), mes).toEqual([f.totais.recebimentos, -f.totais.pagamentos, f.totais.transferenciasEntrada, -f.totais.transferenciasSaida, x.saldoFim[i]].map((v) => v || 0));
        expect(await imprimir("fluxo-caixa", { mes })).toContain(br(x.saldoFim[i]));
        const m = await ia(e, "fluxo_mes", { mes });
        expect([m.entra, m.sai, m.saldoFinal], `IA ${mes}`).toEqual([f.totais.recebimentos, f.totais.pagamentos, x.saldoFim[i]]);
        if (mes !== "2026-12" || e === "e2") expect([m.entra, m.sai], mes).toEqual(x.caixa[i]);
        const ext = await extratoDaEmpresa(e, { mes }, HOJE[e]);
        expect(ext.saldoFinal).toBe(x.saldoFim[i]);
        const planilha = await csv("financeiro/extrato/exportar", `mes=${mes}`);
        expect(num(planilha.at(-1)![4]), `extrato ${mes}`).toBe(x.saldoFim[i]);
        const papel = await imprimir("extrato", { mes });
        for (const v of [ext.totais.receitasRealizadas.v, ext.totais.despesasRealizadas.v, ext.totais.total.v]) expect(papel, mes).toContain(br(v));
      }
    });

    it("entrou e saiu no mês: fluxo mensal, planilha, gráfico de 6 meses, baixas por e-mail e recebido no mês da IA", async () => {
      const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
      const { resumoFinanceiro } = await import("@/lib/financeiro-server");
      const m = await fluxoMensalDaEmpresa(e, { ano: "2026" }, HOJE[e]);
      expect(m.meses.slice(9).map((y) => [y.recebimentos.realizado, y.pagamentos.realizado])).toEqual(x.caixa);
      const arq = await csv("financeiro/fluxo-caixa/exportar", "visao=mensal&ano=2026&ver=realizado");
      const linha = (r: string) => arq.find((l) => l[0] === r)!.slice(10, 13).map(num);
      expect(linha("Total de recebimentos")).toEqual(x.caixa.map((c) => c[0]));
      expect(linha("Total de pagamentos")).toEqual(x.caixa.map((c) => -c[1] || 0));
      const r: any = await resumoFinanceiro(e);
      expect(r.meses.slice(3).map((y: any) => [y.entradas, y.saidas])).toEqual(x.caixa);
      expect((await ia(e, "resumo_financeiro")).recebidoMes).toBe(x.caixa[2][0]);
      for (const [i, mes] of x.meses.entries()) {
        const [rec, pag] = (await anexo(e, "baixas", mes, "XLSX")).map((a) => lerXlsx(Buffer.from(a.bytes)));
        const ultimo = (t: unknown[][]) => { const l = [...t].reverse().find((y) => String(y[0]).startsWith("Total")); return l ? l.filter((v) => typeof v === "number" || /^-?\d/.test(String(v))).map(Number) : [0]; };
        expect(ultimo(rec), `baixas a receber ${mes}`).toContain(x.caixa[i][0]);
        expect(ultimo(pag), `baixas a pagar ${mes}`).toContain(x.caixa[i][1]);
      }
    });

    it("competência: tela, planilha e impressão", async () => {
      const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
      for (const [i, mes] of x.meses.entries()) {
        const c = await competenciaDaEmpresa(e, { mes }, HOJE[e]);
        expect([c.totais.receitas.v, c.totais.despesas.v], mes).toEqual(x.competencia[i]);
        const arq = await csv("financeiro/competencia/exportar", `mes=${mes}`);
        const valores = arq.slice(1).map((l) => num(l[arq[0].indexOf("Valor")]));
        expect([soma(valores.filter((v) => v > 0)), soma(valores.filter((v) => v < 0))], `planilha ${mes}`).toEqual(
          // O desconto obtido é entrada; os dois totais da tela são por tipo, como na planilha
          x.competencia[i]);
        const papel = await imprimir("competencia", { mes });
        for (const v of [...x.competencia[i], soma([...x.competencia[i]])]) expect(papel, mes).toContain(br(v));
      }
    });

    it("DRE: tela, relatório agendado (planilha e PDF) e pacote do contador (planilha e PDF)", async () => {
      const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
      const { montarPacote } = await import("@/lib/contador/pacote-server");
      const d = await dreDaEmpresa(e, "competencia", { ano: "2026" }, HOJE[e]);
      const linhas = [["RECEITA_BRUTA", x.receitaBruta, x.brutaAno], ["RECEITA_LIQUIDA", x.receitaLiquida, null], ["RESULTADO_LIQUIDO", x.resultado, x.resultadoAno]] as const;
      for (const [id, meses, ano] of linhas) {
        const v = valoresDre(d, id);
        expect(v.slice(9, 12), id).toEqual(meses);
        if (ano !== null) expect(v[12], id).toBe(ano);
        const [xlsx] = await anexo(e, "dre", "2026-12", "XLSX");
        const l = linhaDe(lerXlsx(Buffer.from(xlsx.bytes)), rotuloDre(d, id));
        expect(l.slice(9, 13), `agendado ${id}`).toEqual([...meses, v[12]]);
        const [pdf] = await anexo(e, "dre", "2026-12", "PDF");
        const textos = await textosDoPdf(pdf.bytes);
        for (const valor of [...meses, v[12]]) if (valor) expect(textos.join("|"), `PDF agendado ${id}`).toContain(br(valor));
      }
      for (const [i, mes] of x.meses.entries()) {
        const { zip } = await montarPacote(e, mes, HOJE[e]);
        const arqs = lerZip(zip);
        const t = lerXlsx(arqs[`relatorios/dre-${mes}.xlsx`]);
        const pdf = (await textosDoPdf(arqs[`relatorios/dre-${mes}.pdf`])).join("|");
        for (const [id, meses] of linhas) {
          expect(linhaDe(t, rotuloDre(d, id))[0], `pacote ${mes} ${id}`).toBe(meses[i]);
          if (meses[i]) expect(pdf, `PDF do pacote ${mes} ${id}`).toContain(br(meses[i]));
        }
        // O detalhe do mês não some: cada categoria com valor na tela está no arquivo
        for (const y of d.linhas) if (y.tipo === "secao") for (const g of y.secao.grupos) for (const c of g.categorias)
          if (c.valores[9 + i]) expect(linhaDe(t, c.rotulo)[0], `${mes} ${c.rotulo}`).toBe(c.valores[9 + i]);
      }
    });

    it("DRE por centro de custo: tela, planilha da tela e relatório agendado fecham com o resultado", async () => {
      const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
      for (const [i, mes] of x.meses.entries()) {
        const d = await dreCentrosDaEmpresa(e, { mes }, HOJE[e]);
        const { GET } = await import("@/app/api/financeiro/relatorios/dre-centro-custo/route");
        const res: Response = await GET(new NextRequest(`http://localhost/x?mes=${mes}&formato=xlsx`));
        const tela = lerXlsx(Buffer.from(await res.arrayBuffer()));
        const [env] = await anexo(e, "dre-centro-custo", mes, "XLSX");
        const email = lerXlsx(Buffer.from(env.bytes));
        if (!d.quantidade) continue;
        // A 1ª aba: Total › Resultado líquido
        const coluna = tela.find((l) => l[0] === "Centro de custo")!.indexOf("Resultado líquido") - 1;
        expect(linhaDe(tela, "Total")[coluna], mes).toBe(x.resultado[i]);
        expect(linhaDe(email, "Total")).toEqual(linhaDe(tela, "Total"));
      }
    });

    it("Visão de caixa: tela, relatório agendado e o acumulado sem resto de centavo", async () => {
      const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
      const d = await dreDaEmpresa(e, "caixa", { ano: "2026" }, HOJE[e]);
      const v = valoresDre(d, "RESULTADO_LIQUIDO");
      expect(v.slice(9)).toEqual([...x.caixa.map(([a, b]) => r2(a - b)), x.caixaAno]);
      for (const id of ["visao-de-caixa", "dre"]) {
        const [xlsx] = await anexo(e, id, "2026-12", "XLSX");
        const t = lerXlsx(Buffer.from(xlsx.bytes));
        if (id === "visao-de-caixa") expect(linhaDe(t, rotuloDre(d, "RESULTADO_LIQUIDO")).slice(9, 13)).toEqual(v.slice(9));
        for (const l of t) for (const c of l) if (typeof c === "number" || /^-?\d+\.\d{3,}$/.test(String(c))) expect(Number(c), `${id} ${l[0]}`).toBe(r2(Number(c)));
      }
    });

    it("vendas do mês: o gráfico da Visão geral, com o imposto retido, e o faturado da IA, sem ele, são a competência, com a renegociada no mês da venda", async () => {
      const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
      const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
      for (const [i, mes] of x.meses.entries()) {
        const c = await competenciaDaEmpresa(e, { mes }, HOJE[e]);
        expect(soma(c.todas.filter((l) => l.tipo === "ENTRADA" && !l.encargo).map((l) => l.valor)), `competência ${mes}`).toBe(x.receitaLiquida[i]);
      }
      expect((await dadosFaturamento(e, HOJE[e])).meses.slice(9).map((m) => m.valor), "gráfico").toEqual(x.vendasBruto);
      expect((await ia(e, "resumo_financeiro")).faturadoMes, "IA").toBe(x.vendas[2]);
      expect((await ia(e, "resumo_financeiro")).vendasMes, "IA, vendas").toBe(x.vendasBruto[2]);
    });

    it("a mensalidade prevista do mês está nas vendas do gráfico e da IA, e fica fora do faturado", async () => {
      const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
      const dia = new Date("2026-12-10T00:00:00.000Z");
      const { clienteId } = await prisma.contaReceber.findFirstOrThrow({ where: { empresaId: e, clienteId: { not: null } }, select: { clienteId: true } });
      const contrato = await prisma.contrato.create({ data: { empresaId: e, clienteId, numero: `CT-PREV-${e}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 111.11, dataInicio: new Date("2026-12-01T00:00:00.000Z"), dataFim: new Date("2027-11-30T00:00:00.000Z") } });
      const conta = await prisma.contaReceber.create({ data: { empresaId: e, clienteId, contratoId: contrato.id, refAno: 2026, refMes: 12, numero: `CR-PREV-${e}`, descricao: "Mensalidade prevista", valor: 111.11, status: "PREVISTO", dataCompetencia: dia, dataVencimento: dia } });
      try {
        const r = await ia(e, "resumo_financeiro");
        expect([r.vendasMes, r.faturadoMes]).toEqual([r2(x.vendasBruto[2] + 111.11), x.vendas[2]]);
        expect((await dadosFaturamento(e, HOJE[e])).meses[11].valor).toBe(r.vendasMes);
      } finally {
        await prisma.contaReceber.delete({ where: { id: conta.id } });
        await prisma.contrato.delete({ where: { id: contrato.id } });
      }
    });

    it("Visão geral: o fluxo dos dias em volta de hoje fecha com o fluxo diário", async () => {
      const { dadosFluxo } = await import("@/lib/dashboard/visao-geral-server");
      const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
      const painel = new Map((await dadosFluxo(e, HOJE[e])).dias.map((d) => [d.dia, d]));
      const comuns = (await fluxoDiarioDaEmpresa(e, { mes: "2026-12" }, HOJE[e])).dias.filter((d) => painel.has(d.dia));
      expect(comuns.length).toBeGreaterThan(5);
      for (const d of comuns) expect(painel.get(d.dia), d.dia).toEqual(d);
    });
  });

  it("extrato de conta inativa: a aba Movimentações, a planilha e a impressão têm as mesmas linhas", async () => {
    entrar("e2");
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const conta = await prisma.contaBancaria.findFirst({ where: { empresaId: "e2", recebimentos: { some: {} } } });
    await prisma.contaBancaria.update({ where: { id: conta.id }, data: { ativo: false } });
    try {
      const tela = await extratoDaEmpresa("e2", { periodo: "todos" }, HOJE.e2, undefined, { contaTravada: conta.id });
      expect(tela.visiveis.length).toBeGreaterThan(0);
      const planilha = await csv("financeiro/extrato/exportar", `periodo=todos&travada=${conta.id}`);
      expect(planilha.length - 1).toBe(tela.visiveis.length);
      const papel = await imprimir("extrato", { periodo: "todos", travada: conta.id });
      expect(papel).toContain(conta.nome);
      expect(papel).not.toContain("Nenhuma");
      // Conta de outra empresa não abre
      const alheia = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1" } });
      expect((await csv("financeiro/extrato/exportar", `periodo=todos&travada=${alheia.id}`)).length).toBe(1);
    } finally { await prisma.contaBancaria.update({ where: { id: conta.id }, data: { ativo: true } }); }
  });

  it("Exportar da DRE e da Visão de caixa: os valores do relatório, só nos meses com movimento", async () => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    for (const e of EMPRESAS) for (const base of ["competencia", "caixa"] as const) {
      entrar(e);
      const d = await dreDaEmpresa(e, base, { ano: "2026" }, HOJE[e]);
      const arq = await csv("financeiro/relatorios/dre", `base=${base}&ano=2026&formato=csv`);
      const meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"].map((m) => `${m}/2026`);
      const indices = arq[0].slice(1).map((t) => (t === "Total 2026" ? 12 : meses.indexOf(t)));
      expect(indices.at(-1)).toBe(12);
      for (const id of ["RECEITA_BRUTA", "RECEITA_LIQUIDA", "LUCRO_BRUTO", "RESULTADO_LIQUIDO"]) {
        const l = arq.find((y) => y[0] === rotuloDre(d, id))!, todos = valoresDre(d, id);
        expect(l.slice(1).map(num), `${e} ${base} ${id}`).toEqual(indices.map((i) => todos[i]));
        // O mês que não aparece não tem valor
        todos.forEach((v, i) => { if (!indices.includes(i)) expect(v, `${e} ${base} ${id} ${i}`).toBe(0); });
      }
    }
  });

  // Início do dono (24/12): quanto entra e sai nesta semana
  it("a semana do Painel financeiro: receitas e despesas iguais ao Extrato que abrem, também na virada do ano", async () => {
    const { dadosFluxo } = await import("@/lib/dashboard/visao-geral-server");
    const { hrefSemana } = await import("@/lib/dashboard/visao-geral");
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    // O Pedido de compra previsto está no gráfico, mas não no Extrato: não entra no total da semana
    const pedido = await prisma.pedidoCompraInterno.create({ data: {
      empresaId: "e1", numero: "PC-SEMANA", solicitanteId: "u-e1", status: "SOLICITADO", movimento: "PEDIDO", gerarFinanceiro: true,
      parcelas: [{ vencimento: "2026-12-23", valor: 777.77 }], itens: { create: [{ descricao: "Gás R-410A", quantidade: 1, valorEstimado: 777.77 }] },
    } });
    try {
      let comValor = 0;
      for (const e of EMPRESAS) for (const dia of ["2026-12-01", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-31", "2027-01-01"]) {
        const agora = new Date(`${dia}T15:00:00Z`), { semana, dias } = await dadosFluxo(e, agora);
        for (const [tipo, valor] of [["RECEITA", semana.receitas], ["DESPESA", -semana.despesas]] as const) {
          const lista = await extratoDaEmpresa(e, Object.fromEntries(new URL(hrefSemana(tipo), "http://x").searchParams), agora);
          expect(lista.totais.total.v + 0, `${e} ${dia} ${tipo}`).toBe(valor + 0);
          expect([lista.periodo.dias!.de, lista.periodo.dias!.ate]).toEqual([semana.de, semana.ate]);
          if (valor) comValor += 1;
        }
        if (e === "e1" && dia === "2026-12-22") expect(dias.find((d) => d.dia === "2026-12-23")!.pagamentos).toBeGreaterThanOrEqual(777.77);
      }
      expect(comValor).toBeGreaterThan(8);
      expect((await dadosFluxo("e1", new Date("2027-01-01T15:00:00Z"))).semana).toMatchObject({ de: "2026-12-28", ate: "2027-01-03" });
    } finally { await prisma.pedidoCompraInterno.delete({ where: { id: pedido.id } }); }
  });
});

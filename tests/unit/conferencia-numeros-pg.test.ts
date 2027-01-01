/**
 * Conferência dos números (docs/financeiro/conferencia-numeros.md): três meses de uma empresa fictícia calculados à mão
 * e comparados em todas as telas, relatórios e arquivos em que cada valor aparece. O número daqui é o da planilha, não
 * o que o sistema devolveu.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/conferencia-numeros-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conferencia_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const MESES = ["2026-10", "2026-11", "2026-12"] as const;
const r2 = (v: number) => Math.round(v * 100) / 100;
const soma = (vs: number[]) => r2(vs.reduce((s, v) => s + v, 0));

describe.skipIf(!URL_PG)("conferência dos números (PostgreSQL real)", () => {
  let prisma: any;
  let agora: Date;
  let ids: Awaited<ReturnType<typeof import("./helpers/empresa-conferencia").montarEmpresaConferencia>>;
  const logar = (empresaId: string) => {
    sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: "a@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  };
  /** O CSV da rota de exportar, em linhas de colunas */
  const csv = async (rota: string, query: string): Promise<string[][]> => {
    const { GET } = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const res: Response = await GET(new NextRequest(`http://localhost/api/${rota}?${query}`));
    expect(res.status, `${rota}?${query}`).toBe(200);
    const linhas = (await res.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
    // O período e os filtros vêm no fim, depois de uma linha em branco: aqui interessam os números
    return linhas.at(-1)![0].startsWith("Gerado em") ? linhas.slice(0, linhas.findLastIndex((l) => l.length === 1 && l[0] === "")) : linhas;
  };
  const num = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));
  const coluna = (linhas: string[][], titulo: string) => { const i = linhas[0].indexOf(titulo); expect(i, titulo).toBeGreaterThanOrEqual(0); return linhas.slice(1).map((l) => l[i]); };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const h = await import("./helpers/empresa-conferencia");
    agora = h.AGORA_CONFERENCIA;
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(agora);
    for (const [i, e] of ["e1", "e2", "e3", "e4"].entries()) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima Fictícia ${i + 1}`, cnpj: `1234567800019${i}`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u@${e}.com`, senha: "x" } });
    }
    ids = await h.montarEmpresaConferencia(prisma, { empresaId: "e1", usuarioId: "u-e1" });
    await h.montarOperacaoConferencia(prisma, { empresaId: "e2", usuarioId: "u-e2" });
    logar("e1");
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /* ───────── o realizado: saldo, extrato, fluxo diário, fluxo mensal, painel ───────── */

  it("o saldo é o mesmo nas contas, no painel inicial, no extrato e no fluxo mensal", async () => {
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    const { dadosSaldo } = await import("@/lib/dashboard/visao-geral-server");
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const s = await saldosDaEmpresa("e1", agora);
    expect([...s.porConta]).toEqual(expect.arrayContaining([["e1-banco", 8211.62], ["e1-caixa", 2014.6], ["e1-cartao", -120.5]]));
    expect(soma([...s.porConta.values()])).toBe(10105.72);
    expect(JSON.stringify(await dadosSaldo("e1", agora))).toContain("8211.62");
    const m = await fluxoMensalDaEmpresa("e1", { ano: "2026" }, agora);
    expect(m.total.saldoFinal).toEqual({ previsto: 19375.21, realizado: 10105.72 });
  });

  it("entradas e saídas de cada mês: extrato, fluxo diário, fluxo mensal, baixas e o gráfico do painel financeiro", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const esperado = [[2979.84, 1200], [933.33, 2845.5], [123.45, 385.4]];
    const mensal = (await fluxoMensalDaEmpresa("e1", { ano: "2026" }, agora)).meses.slice(9);
    expect(mensal.map((m) => [m.recebimentos.realizado, m.pagamentos.realizado])).toEqual(esperado);
    expect((await resumoFinanceiro("e1")).meses.slice(3).map((m: any) => [m.entradas, m.saidas])).toEqual(esperado);
    const saldoFinal = [12279.84, 10367.67, 19321.72]; // dezembro soma o que ainda vence no mês
    for (const [i, mes] of MESES.entries()) {
      const e = await extratoDaEmpresa("e1", { mes }, agora);
      const realizadas = e.linhas.filter((l) => l.situacao !== "EM_ABERTO" && !["TRANSFERENCIA", "SALDO_INICIAL"].some((o) => l.origem.startsWith(o)) && l.contaId);
      expect([soma(realizadas.filter((l) => l.tipo === "ENTRADA" && ["RECEBIMENTO", "CONTA_ANTIGA"].includes(l.origem)).map((l) => l.valor)), soma(realizadas.filter((l) => l.tipo === "SAIDA" && l.origem === "PAGAMENTO").map((l) => l.valor))], mes).toEqual(esperado[i]);
      expect(e.saldoFinal, mes).toBe(saldoFinal[i]);
      expect((await fluxoDiarioDaEmpresa("e1", { mes }, agora)).saldoFinal, mes).toBe(saldoFinal[i]);
      for (const [j, lado] of (["receber", "pagar"] as const).entries())
        expect(Number((await baixasDaEmpresa("e1", { mes, lado } as any, ["receber", "pagar"], agora as any) as any).total.liquido), `${lado} ${mes}`).toBe(esperado[i][j]);
    }
  });

  it("juros, multa, desconto e tarifa: cada um na sua coluna das baixas", async () => {
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const total = async (mes: string, lado: string) => ((await baixasDaEmpresa("e1", { mes, lado } as any, ["receber", "pagar"], agora as any)) as any).total;
    expect(await total("2026-10", "receber")).toMatchObject({ principal: 3000, juros: 12.34, multa: 20, desconto: 50, tarifa: 2.5, liquido: 2979.84 });
    expect(await total("2026-11", "pagar")).toMatchObject({ principal: 2870.5, juros: 10, multa: 5, desconto: 40, liquido: 2845.5 });
  });

  it("virada de ano: 2027 parte do que há em conta (realizado) e do projetado do extrato (previsto)", async () => {
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const [jan] = (await fluxoMensalDaEmpresa("e1", { ano: "2027" }, agora)).meses;
    expect(jan.saldoAnterior).toEqual({ previsto: 19321.72, realizado: 10105.72 });
    expect(jan.saldoFinal).toEqual({ previsto: 18555.06, realizado: 10105.72 });
  });

  /* ───────── o que está em aberto ───────── */

  it("em aberto: painel financeiro, painel inicial, inadimplentes, IA e as listas exportadas", async () => {
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { dadosReceberPagar } = await import("@/lib/dashboard/visao-geral-server");
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    expect(await resumoFinanceiro("e1")).toMatchObject({
      aReceberMes: { valor: 11339.33, qtd: 6 }, recebidoMes: { valor: 123.45, qtd: 1 }, vencidoReceber: { valor: 1933.33, qtd: 4 },
      aPagarMes: { valor: 2990, qtd: 4 }, pagasVencidas: { valor: 1900, qtd: 2 },
    });
    expect(await dadosReceberPagar("e1", { receber: true } as any, agora)).toMatchObject({
      receber: { vencidos: { valor: 1933.33, quantidade: 4 }, hoje: { valor: 9350, quantidade: 1 }, restante: { valor: 956, quantidade: 2 } },
      pagar: { vencidos: { valor: 1900, quantidade: 2 }, hoje: { valor: 0, quantidade: 0 }, restante: { valor: 1090, quantidade: 2 } },
    });
    const i = await inadimplentesDaEmpresa("e1", agora);
    expect([i.total, i.parcelas]).toEqual([1933.33, 4]);
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const ia: any = await executarFerramenta("resumo_financeiro", {}, { empresaId: "e1", usuarioId: "u-e1", role: "ADMIN", permissoes: permissoesTotais(), agora } as any);
    // A de 9.350,00 vence hoje: não é vencida
    expect(soma((ia.dados ?? ia).maioresVencidos.map((c: any) => c.valor))).toBe(1933.33);
    expect(soma(coluna(await csv("contas-receber/exportar", "periodo=todos&card=VENCIDO"), "Em aberto").map(num))).toBe(1933.33);
    expect(soma(coluna(await csv("contas-receber/exportar", "mes=2026-12&card=EM_ABERTO"), "Em aberto").map(num))).toBe(11339.33);
  });

  it("retenção: bruto 10.000,00, ISS 500,00 e IR 150,00; a conta cobra 9.350,00", async () => {
    const { retencoesDoPeriodo } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const [l, ...resto] = await retencoesDoPeriodo("e1", { de: "2026-10-01", ate: "2026-12-31" }, agora);
    expect(resto).toEqual([]);
    expect(l.total).toBe(650);
  });

  /* ───────── competência e DRE ───────── */

  it("competência e DRE: a parcela cancelada sai e o resto do lançamento fica, na receita e na despesa", async () => {
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    // Lançamento pelo valor dele e os encargos no dia da baixa. Outubro: 4.050,00 + 12,34 + 20,00 e 1.200,00 + 50,00 + 2,50;
    // novembro: 11.850,00 + 40,00 e 2.870,50 + 10,00 + 5,00; dezembro: 1.223,45 + 56,00 da renegociação da R9
    // Os 800,00 da R9, de outubro, foram renegociados em dezembro: contam em dezembro, e o ano não muda
    const esperado = [[3282.34, -1252.5], [11890, -2885.5], [2079.45, -3775.4]];
    for (const [i, mes] of MESES.entries()) {
      const c = await competenciaDaEmpresa("e1", { mes }, agora);
      expect([c.totais.receitas.v, c.totais.despesas.v], mes).toEqual(esperado[i]);
    }
    const dez = (await competenciaDaEmpresa("e1", { mes: "2026-12" }, agora)).visiveis;
    expect(dez.find((l) => l.descricao.startsWith("R5"))?.valor).toBe(600); // 900 menos a 3ª parcela
    expect(dez.find((l) => l.descricao.startsWith("P5"))?.valor).toBe(400); // 600 menos a 1ª parcela
    const linhas: any[] = (await dreDaEmpresa("e1", "competencia", { ano: "2026" }, agora)).linhas;
    const valores = (id: string) => (linhas.find((l) => (l.secao?.id ?? l.id) === id).secao ?? linhas.find((l) => l.id === id)).valores.slice(9);
    expect(valores("RECEITA_BRUTA")).toEqual([3250, 12500, 2023.45, 17773.45]);
    expect(valores("RECEITA_LIQUIDA")).toEqual([3250, 11850, 2023.45, 17123.45]);
    // D-13 (#1324): a perda de 250 (dezembro) entra como despesa, em linha própria; os encargos da baixa (#1348), na data dela
    expect(valores("RESULTADO_LIQUIDO")).toEqual([2029.84, 9004.5, -1945.95, 9088.39]);
  });

  /* ───────── rateio ───────── */

  it("rateio: cada categoria com a parte dela no fluxo mensal e na análise, somando o total no centavo", async () => {
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { analiseCategoriasDaEmpresa } = await import("@/lib/financeiro/analise-categorias-server");
    const dez = (await fluxoMensalDaEmpresa("e1", { ano: "2026" }, agora)).meses[11];
    const previsto = (o: any) => Object.fromEntries(Object.entries(o).map(([k, v]: any) => [k, v.previsto]));
    expect(previsto(dez.pagamentosPorCategoria)).toEqual({ Material: 1785.4, Escritório: 390, Aluguel: 1200 });
    expect(previsto(dez.recebimentosPorCategoria)).toEqual({ Manutenção: 11096.12, Instalação: 333.33, Projeto: 33.33 });
    expect(soma(Object.values(previsto(dez.recebimentosPorCategoria)) as number[])).toBe(dez.recebimentos.previsto);
    const analise = await analiseCategoriasDaEmpresa("e1", { mes: "2026-12", lado: "previsto" }, agora);
    expect(analise.despesas.map((c) => [c.nome, c.valor])).toEqual([["Material", 1785.4], ["Aluguel", 1200], ["Escritório", 390]]);
    expect(analise.receitas.map((c) => [c.nome, c.valor])).toEqual([["Manutenção", 11096.12], ["Instalação", 333.33], ["Projeto", 33.33]]);
  });

  it("relatórios novos: centros de custo, categorias por mês, posição de contas e situação dos contratos com os mesmos números", async () => {
    const { analiseCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const { categoriasMensalDaEmpresa } = await import("@/lib/financeiro/categorias-mensal-server");
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const { situacaoContratosDaEmpresa } = await import("@/lib/financeiro/situacao-contratos-server");
    // Receitas 17.773,45 + 88,34 + 40,00; despesas 650,00 + 7.845,90 + 15,00 + 52,50 + a perda de 250,00 (D-13); o saldo é o da DRE
    const ano = await analiseCentrosDaEmpresa("e1", {}, agora);
    expect(ano.total).toMatchObject({ receitas: 17901.79, despesas: 8813.4, saldo: 9088.39 });
    expect(ano.meses.slice(9).map((m) => m.saldo)).toEqual([2029.84, 9004.5, -1945.95]);
    expect((await analiseCentrosDaEmpresa("e1", { mes: "2026-12" }, agora)).linhas.map((l) => [l.nome, l.saldo])).toEqual([["Campo", 62.79], ["Sede", -2008.74]]);
    const cat = await categoriasMensalDaEmpresa("e1", { lado: "previsto", tipo: "despesas" }, agora);
    expect(cat.meses.slice(9).map((m) => m.total)).toEqual([1200, 2845.5, 3375.4]);
    expect(cat.linhas.map((l) => [l.nome, l.valores[11]]).filter(([, v]) => v)).toEqual(expect.arrayContaining([["Material", 1785.4], ["Escritório", 390], ["Aluguel", 1200]]));
    expect((await posicaoDaEmpresa("e1", { mes: "2026-12", lado: "receber" }, ["receber", "pagar"], agora)).total).toMatchObject({ vencido: 1033.33, aVencer: 10306, emAberto: 11339.33, baixado: 123.45, perda: 0 });
    expect((await posicaoDaEmpresa("e1", { mes: "2026-12", lado: "pagar" }, ["receber", "pagar"], agora)).total).toMatchObject({ vencido: 1900, aVencer: 1090, emAberto: 2990, baixado: 385.4 });
    // Contrato: 1.234,56 em novembro e 1.302,46 em dezembro
    const ct = (await situacaoContratosDaEmpresa("e2", {}, agora)).total;
    expect(soma([ct.aFaturar, ct.aVencer, ct.vencido, ct.recebido])).toBe(2537.02);
  });

  it("rateio: o filtro de categoria e de centro acha a conta por qualquer linha, no extrato e na competência", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const nomes = (ls: { descricao: string }[]) => ls.map((l) => l.descricao.slice(0, 3).trim()).sort();
    for (const filtro of [{ categoria: "e1-instalacao" }, { categoria: "e1-escritorio" }, { centro: "e1-sede" }] as Record<string, string>[]) {
      const e: any = await extratoDaEmpresa("e1", { mes: "2026-12", ...filtro }, agora);
      const c = await competenciaDaEmpresa("e1", { mes: "2026-12", ...filtro }, agora);
      const conta = filtro.categoria === "e1-instalacao" ? "R11" : "P9";
      expect(nomes(e.visiveis ?? e.linhas), JSON.stringify(filtro)).toContain(conta);
      expect(nomes(c.visiveis), JSON.stringify(filtro)).toContain(conta);
    }
  });

  it("encargos na data da baixa, cada um na categoria padrão dele; estornada a baixa, saem", async () => {
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const encargos = async (mes: string) => (await competenciaDaEmpresa("e1", { mes }, agora)).visiveis.filter((l) => l.encargo).map((l) => [l.dia, l.categoria, l.tipo === "SAIDA" ? -l.valor : l.valor]).sort();
    expect(await encargos("2026-10")).toEqual([
      ["2026-10-25", "Juros recebidos", 12.34], ["2026-10-25", "Multas recebidas", 20], ["2026-10-25", "Tarifas", -2.5], ["2026-10-31", "Descontos financeiros concedidos", -50],
    ]);
    expect(await encargos("2026-11")).toEqual([["2026-11-10", "Juros pagos", -10], ["2026-11-10", "Multas pagas", -5], ["2026-11-20", "Descontos financeiros obtidos", 40]]);
    expect(await encargos("2026-12")).toEqual([["2026-12-22", "Juros recebidos", 40], ["2026-12-22", "Multas recebidas", 16]]);
  });

  it("com filtro de categoria ou centro, a conta rateada mostra e soma só a parte dela, na tela e no arquivo", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const receber = (await import("@/app/(dashboard)/financeiro/contas-receber/page")).default as any;
    const pagar = (await import("@/app/(dashboard)/financeiro/contas-pagar/page")).default as any;
    const de = async (pagina: any, q: object) => (await pagina({ searchParams: Promise.resolve({ mes: "2026-12", ...q }) })).props;
    const total = (linhas: string[][], titulo: string) => soma(coluna(linhas, titulo).filter(Boolean).map(num));
    const linha = <T extends { descricao: string }>(ls: T[], nome: string) => ls.find((l) => l.descricao.startsWith(nome))!;

    // Escritório: P7 90,00 + P9 300,00 (de 1.000,00); na competência, mais os 400,00 da P5
    const e: any = await extratoDaEmpresa("e1", { mes: "2026-12", categoria: "e1-escritorio" }, agora);
    expect(linha<any>(e.visiveis, "P9")).toMatchObject({ valor: 1000, parte: 300 });
    expect([e.totais.despesasEmAberto.v, e.totais.total.v]).toEqual([390, -390]);
    // O saldo da linha é o da conta, com os 1.000,00 inteiros: o filtro não muda o saldo
    const inteiro: any = await extratoDaEmpresa("e1", { mes: "2026-12" }, agora);
    expect(linha<any>(e.visiveis, "P9").saldo).toBe(linha<any>(inteiro.linhas, "P9").saldo);
    const c = await competenciaDaEmpresa("e1", { mes: "2026-12", categoria: "e1-escritorio" }, agora);
    expect(linha<any>(c.visiveis, "P9")).toMatchObject({ valor: 300, valorCheio: 1000 });
    expect(c.totais.despesas.v).toBe(-790);
    const cp = await de(pagar, { categoria: "e1-escritorio" });
    expect([cp.totalFiltrado, cp.totalAberto]).toEqual([390, 390]);
    expect(linha<any>(cp.contas, "P9")).toMatchObject({ valorTotal: 1000, parte: { valorTotal: 300, valorPago: 0, saldoRestante: 300 } });

    // Instalação: 300,00 da R5 + 33,33 da R11
    const cr = await de(receber, { categoria: "e1-instalacao" });
    expect([cr.totalFiltrado, cr.abertoFiltrado]).toEqual([333.33, 333.33]);
    // Sede: 66,66 da R11 a receber; 1.200,00 + 90,00 + 300,00 em aberto e 85,40 pagos
    const sede: any = await extratoDaEmpresa("e1", { mes: "2026-12", centro: "e1-sede" }, agora);
    expect([sede.totais.receitasEmAberto.v, sede.totais.despesasEmAberto.v, sede.totais.despesasRealizadas.v]).toEqual([66.66, 1590, 85.4]);
    // Categoria e centro juntos: do Material da P9, nada é da Sede
    const nada: any = await extratoDaEmpresa("e1", { mes: "2026-12", categoria: "e1-material", centro: "e1-sede" }, agora);
    expect(nada.visiveis.map((l: any) => l.descricao.slice(0, 3))).toEqual(["P10"]);

    // Os arquivos com o mesmo filtro
    expect(total(await csv("contas-pagar/exportar", "mes=2026-12&categoria=e1-escritorio"), "Valor")).toBe(390);
    expect(total(await csv("contas-receber/exportar", "mes=2026-12&centro=e1-sede"), "Em aberto")).toBe(66.66);
    expect(total(await csv("financeiro/extrato/exportar", "mes=2026-12&categoria=e1-escritorio"), "Valor")).toBe(-390);
    expect(total(await csv("financeiro/competencia/exportar", "mes=2026-12&categoria=e1-escritorio"), "Valor")).toBe(-790);
    const rel = await csv("financeiro/relatorios/relacao-contas", "formato=csv&mes=2026-12&filtro=vencimento&lados=pagar,receber&categorias=e1-escritorio");
    expect(num(rel.at(-1)![3])).toBe(-390);
  });

  it("parcela cancelada leva a parte dela do imposto: 10.000,00 em 2, uma cancelada = ISS 250,00 e IR 75,00", async () => {
    const { criarReceita } = await import("@/lib/financeiro/nova-receita-server");
    const { parcelarConta } = await import("@/lib/financeiro/parcelas-server");
    const { executarLoteReceber } = await import("@/lib/financeiro/lote-server");
    const { conferirRetencaoAvulsa } = await import("@/lib/financeiro/retencao-avulsa");
    const { retencoesDoPeriodo } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    await prisma.cliente.create({ data: { id: "c4", empresaId: "e4", nome: "Cliente", cpfCnpj: "4" } });
    await prisma.categoriaFinanceira.create({ data: { id: "g4", empresaId: "e4", nome: "Serviços", grupo: true, codigo: "3.01", tipo: "RECEITA" } });
    await prisma.categoriaFinanceira.create({ data: { id: "k4", empresaId: "e4", nome: "Manutenção", grupoId: "g4", tipo: "RECEITA" } });
    const ret: any = conferirRetencaoAvulsa({ valorBruto: 10000, aliquotas: { iss: 5, ir: 1.5 } } as any, 9350);
    const dia = new Date("2026-11-30");
    const conta = await prisma.$transaction((tx: any) => criarReceita(tx, { empresaId: "e4", usuarioId: "u-e4", entrada: {
      clienteId: "c4", clienteCnpj: null, descricao: "Retida em 2", valor: 9350, dataCompetencia: dia, dataVencimento: dia, categoriaId: "k4", categoria: "Manutenção", centroCustoId: null,
      contaBancariaId: null, banco: null, formaPagamento: "PIX", observacao: null, codigoReferencia: null, nsu: null, retencao: ret.campos } as any }));
    const ps = await prisma.$transaction((tx: any) => parcelarConta(tx, { empresaId: "e4", contaId: conta.id, usuarioId: "u-e4", parcelas: [{ vencimento: "2026-11-30", valor: 4675 }, { vencimento: "2026-12-30", valor: 4675 }] }));
    const ver = async () => {
      const [l] = await retencoesDoPeriodo("e4", { de: "2026-10-01", ate: "2026-12-31" }, agora) as any[];
      const linhas: any[] = (await dreDaEmpresa("e4", "competencia", { ano: "2026" }, agora)).linhas;
      const v = (id: string) => (linhas.find((x) => (x.secao?.id ?? x.id) === id).secao ?? linhas.find((x) => x.id === id)).valores[10];
      return [l?.total, v("RECEITA_BRUTA"), v("RECEITA_LIQUIDA")];
    };
    expect(await ver()).toEqual([650, 10000, 9350]);
    const cancelar = (id: string) => executarLoteReceber({ empresaId: "e4", usuarioId: "u-e4", motivo: "Conferência", acao: "cancelar", ids: [id] } as any);
    await cancelar(ps[1].id);
    expect(await ver()).toEqual([325, 5000, 4675]);
    await cancelar(ps[0].id);
    expect(await ver()).toEqual([undefined, 0, 0]);
  });

  /* ───────── arquivos exportados ───────── */

  it("exportados: competência, extrato, contas a pagar e relação de contas com os mesmos totais da tela", async () => {
    const total = (linhas: string[][], titulo: string) => soma(coluna(linhas, titulo).filter(Boolean).map(num));
    const comp = await csv("financeiro/competencia/exportar", "mes=2026-12");
    expect(total(comp, "Valor")).toBe(-1695.95);
    // Extrato: a última linha é o projetado do mês; as realizadas somam 123,45 - 385,40
    const ext = await csv("financeiro/extrato/exportar", "mes=2026-12");
    expect(num(coluna(ext, "Saldo").at(-1)!)).toBe(19321.72);
    const feitas = ext.filter((l) => ["Situação", "Recebido", "Pago"].includes(l[2]));
    expect(total(feitas, "Valor")).toBe(-261.95);
    const receber = await csv("contas-receber/exportar", "mes=2026-12");
    expect([total(receber, "Valor"), total(receber, "Recebido"), total(receber, "Em aberto")]).toEqual([11462.78, 123.45, 11339.33]);
    const pagar = await csv("contas-pagar/exportar", "mes=2026-12");
    expect([total(pagar, "Valor"), total(pagar, "Pago"), total(pagar, "Em aberto")]).toEqual([3375.4, 385.4, 2990]);
    // Relação: em aberto, a vencer, vencendo hoje, vencido, baixado (líquido) e perda, com a despesa negativa
    const relacao = (mes: string) => csv("financeiro/relatorios/relacao-contas", `formato=csv&mes=${mes}&filtro=vencimento&lados=pagar,receber`);
    expect((await relacao("2026-12")).at(-1)!.slice(3).map(num)).toEqual([8349.33, -134, 9350, -866.67, -261.95, 0]);
    expect((await relacao("2026-10")).at(-1)!.slice(3).map(num)).toEqual([0, 0, 0, 0, 1779.84, 250]);
    // Conta rateada: todas as categorias e centros, não só a maior
    const p9 = (l: string[]) => l[2].startsWith("P9") || l[1].startsWith("P9");
    expect(comp.find(p9)!.slice(4, 6)).toEqual(["Material, Escritório", "Campo, Sede"]);
    expect(ext.find(p9)!.slice(6, 8)).toEqual(["Material, Escritório", "Campo, Sede"]);
  });

  it("exportados do fluxo, das baixas, das retenções, do DRE e da margem: o total do arquivo é o da planilha", async () => {
    const ultima = async (rota: string, q: string) => (await csv(rota, q)).at(-1)!;
    expect((await ultima("financeiro/fluxo-caixa/exportar", "mes=2026-11")).slice(1).map(num)).toEqual([933.33, -2845.5, 1000, -1000, 10367.67]);
    expect((await ultima("financeiro/fluxo-caixa/exportar", "visao=mensal&ano=2026&ver=ambos")).slice(-2).map(num)).toEqual([19375.21, 10105.72]);
    expect((await ultima("financeiro/fluxo-caixa/exportar", "visao=categorias&mes=2026-12&lado=previsto"))[1]).toBe("8087,38");
    const tot = async (rota: string, q: string) => (await ultima(`financeiro/relatorios/${rota}`, `formato=csv&${q}`)).slice(1).filter((x) => /^-?[\d.]+,\d+$/.test(x)).map(num);
    expect(await tot("baixas", "lado=receber&mes=2026-10")).toEqual([3000, 32.34, 50, 2.5, 2979.84]);
    expect(await tot("baixas", "lado=pagar&mes=2026-11")).toEqual([2870.5, 15, 40, 2845.5]);
    // D-13 (#1324): a perda de 250 entra na DRE por centro, no centro da conta
    expect(await tot("dre-centro-custo", "mes=2026-12")).toEqual([62.79, -2008.74, -1945.95]);
    logar("e2");
    expect(await tot("margem", "visao=os&periodo=ano")).toEqual([999.99, -363.64, -50, -85.4, 0, -499.04, 500.95, 50.1]);
    expect(await tot("margem", "visao=obra&periodo=ano")).toEqual([999.99, -309.09, -50, -85.4, 0, -444.49, 555.5, 55.6]);
    expect(await tot("margem", "visao=contrato&periodo=ano")).toEqual([2537.02, 0, 0, 0, 0, 0, 2537.02, 100]);
    logar("e1");
  });

  it("cards das listas: Vencidos + Vencem hoje + A vencer + Recebidos/Pagos somam o Total, com o parcial (Conta Azul)", async () => {
    const receber = (await import("@/app/(dashboard)/financeiro/contas-receber/page")).default as any;
    const pagar = (await import("@/app/(dashboard)/financeiro/contas-pagar/page")).default as any;
    const cards = async (pagina: any, q: object) => Object.fromEntries(Object.entries((await pagina({ searchParams: Promise.resolve(q) })).props.resumo).map(([k, x]: any) => [k, x.v]));
    expect(await cards(receber, { mes: "2026-11" })).toEqual({ VENCIDO: 900, VENCE_HOJE: 0, A_VENCER: 0, RECEBIDO: 933.33, PERDA: 0, TOTAL: 1833.33 });
    expect(await cards(pagar, { mes: "2026-12" })).toEqual({ VENCIDO: 1900, VENCE_HOJE: 0, A_VENCER: 1090, PAGO: 385.4, TOTAL: 3375.4 });
    // A página não muda o total do período nem o do filtro
    const p2 = (await receber({ searchParams: Promise.resolve({ mes: "2026-12", porPagina: "25", pagina: "2" }) })).props;
    expect([p2.totalFiltrado, p2.abertoFiltrado, p2.resumo.VENCIDO.v, p2.resumo.VENCE_HOJE.v, p2.resumo.A_VENCER.v]).toEqual([11462.78, 11339.33, 1033.33, 9350, 956]);
    // A renegociação (856,00) entra pelas parcelas novas, em dezembro; a conta original (800,00) sai de outubro
    expect(p2.resumo.TOTAL.v).toBe(11462.78);
    expect(await cards(receber, { mes: "2026-10" })).toEqual({ VENCIDO: 0, VENCE_HOJE: 0, A_VENCER: 0, RECEBIDO: 3000, PERDA: 250, TOTAL: 3250 });
  });

  it("filtro por data do pagamento e do recebimento: o parcial entra, no receber e no pagar", async () => {
    const numeros = async (rota: string, q: string) => coluna(await csv(rota, `periodo=todos&${q}`), "Descrição").map((d) => d.split(" ")[0]).sort();
    expect(await numeros("contas-receber/exportar", "recDe=2026-11-01&recAte=2026-11-30")).toEqual(["R3", "R4"]);
    expect(await numeros("contas-pagar/exportar", "pagDe=2026-12-01&pagAte=2026-12-31")).toEqual(["P10", "P4"]);
  });

  /* ───────── operação: OS, obra, estoque, comissão e contrato ───────── */

  it("margem por OS e por obra: o material pelo custo de cada saída, e a saída desfeita não deixa resto", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    const valores = (l: any) => [l.receita, l.material, l.maoDeObra, l.despesaCampo, l.custo, l.lucro, l.margem];
    const nov = await margemDaEmpresa("e2", { mes: "2026-11" }, agora);
    // 4 × 50 + 2 × 54,5455 de gás (o médio depois da compra a 60); o tubo saiu a 12, entrou outra compra a 15 e a saída foi desfeita: zero
    expect(valores(nov.linhas.find((l) => l.rotulo === "OS-0001"))).toEqual([999.99, 309.09, 50, 85.4, 444.49, 555.5, 55.6]);
    // 23h30 de 30/11 é novembro
    expect(nov.linhas.find((l) => l.rotulo === "OS-0002")?.material).toBe(54.55);
    expect((await margemDaEmpresa("e2", { mes: "2026-12" }, agora)).linhas).toEqual([]);
    const obra = (await margemDaEmpresa("e2", { mes: "2026-11", visao: "obra" }, agora)).linhas[0];
    expect(valores(obra)).toEqual([999.99, 309.09, 50, 85.4, 444.49, 555.5, 55.6]);
    const custo: any = (await custoRealDasObras("e2", ["e2-obra"], false)).get("e2-obra");
    expect(custo.total).toBe(444.49);
  });

  it("estoque: o saldo gravado é o do razão", async () => {
    const { conferirSaldos } = await import("@/lib/estoque/servidor");
    expect((await prisma.produto.findMany({ where: { empresaId: "e2" }, orderBy: { id: "asc" } })).map((p: any) => [p.id, Number(p.saldo)])).toEqual([["e2-cobre", 30], ["e2-gas", 8]]);
    expect(await conferirSaldos("e2")).toEqual([]);
  });

  it("comissão: 5% de 999,99 = 50,00, liberada conforme o dinheiro entra; o dia 1º fica em dezembro", async () => {
    const { movimentosAbertos, relatorioDeComissoes, sincronizarComissoes } = await import("@/lib/comissoes/servidor");
    await sincronizarComissoes("e2", {}, agora);
    expect(soma((await movimentosAbertos("e2", "2026-11")).map((m) => m.valor))).toBe(16.67);
    expect(soma((await movimentosAbertos("e2", "2026-12")).map((m) => m.valor))).toBe(50);
    expect((await relatorioDeComissoes("e2", "2026-11", "RECEBIMENTO")).total).toBe(16.67);
    expect((await relatorioDeComissoes("e2", "2026-12", "RECEBIMENTO")).total).toBe(33.33);
  });

  it("reajuste do contrato: 1.234,56 + 5,5% = 1.302,46, só do aniversário em diante", async () => {
    expect(Number((await prisma.contrato.findUnique({ where: { id: "e2-contrato" } })).valorMensal)).toBe(1302.46);
    const cs = await prisma.contaReceber.findMany({ where: { contratoId: "e2-contrato", numero: { startsWith: "CR-CT" } }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
    expect(cs.map((c: any) => [c.refMes, Number(c.valor)])).toEqual([[11, 1234.56], [12, 1302.46], [1, 1302.46]]);
  });

  it("conciliação: o saldo do Frivo ao lado do saldo do banco é o do extrato e o da conta", async () => {
    const { importarExtrato } = await import("@/lib/financeiro/conciliacao-server");
    const { saldoDoBancoDaConta } = await import("@/lib/financeiro/conciliacao-saldo-server");
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    // O banco diz 8.211,62 em 22/12; falta no Frivo só uma tarifa de 12,30 que o arquivo traz em 30/11
    const ofx = `OFXHEADER:100\n<OFX><BANKTRANLIST><DTSTART>20261130<DTEND>20261222
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261130<TRNAMT>-12.30<FITID>t1<MEMO>Tarifa</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261222<TRNAMT>123.45<FITID>t2<MEMO>R12</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>8211.62<DTASOF>20261222</LEDGERBAL></OFX>`;
    expect(await importarExtrato({ empresaId: "e1", contaId: "e1-banco", usuarioId: "u-e1", arquivoNome: "extrato.ofx", bytes: new TextEncoder().encode(ofx) })).toMatchObject({ ok: true, novos: 2 });
    const s = await saldoDoBancoDaConta("e1", "e1-banco", { de: "2026-12-01", ate: "2026-12-31" }, agora);
    expect(s!.ultimo).toEqual({ dia: "2026-12-22", banco: 8211.62, frivo: 8211.62, diferenca: 0 });
    const soBanco = await extratoDaEmpresa("e1", { mes: "2026-11", contas: "e1-banco" }, agora);
    const nov = await saldoDoBancoDaConta("e1", "e1-banco", { de: "2026-11-01", ate: "2026-11-30" }, agora);
    expect(nov!.dias.at(-1)!.frivo).toBe(soBanco.linhas.at(-1)!.saldo);
  });

  /* ───────── fuso, dado antigo e duas abas ───────── */

  it("23h de 31/12: o painel, o fluxo e os vencidos ainda são de dezembro; à meia-noite de Brasília viram", async () => {
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    try {
      // 02h de 1º/01 em UTC. Vencidos até 30/12: 1.933,33 + 9.350,00 + 856,00; os 100,00 vencem hoje
      const antes = new Date("2027-01-01T02:00:00Z");
      vi.setSystemTime(antes);
      expect((await inadimplentesDaEmpresa("e1", antes)).total).toBe(12139.33);
      expect((await resumoFinanceiro("e1")).aReceberMes.valor).toBe(11339.33);
      expect((await fluxoMensalDaEmpresa("e1", {}, antes)).ano).toBe(2026);
      const depois = new Date("2027-01-01T03:00:00Z");
      vi.setSystemTime(depois);
      expect((await inadimplentesDaEmpresa("e1", depois)).total).toBe(12239.33);
      // Janeiro: 333,34 da R4 e 300,00 da R5
      expect((await resumoFinanceiro("e1")).aReceberMes.valor).toBe(633.34);
      expect((await fluxoMensalDaEmpresa("e1", {}, depois)).ano).toBe(2027);
    } finally { vi.setSystemTime(agora); }
  });


  it("perto da meia-noite e conta cancelada com pagamento antigo: o painel mostra o mesmo que o extrato", async () => {
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { recebidoNoPeriodo } = await import("@/lib/financeiro/parcelas-server");
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    await prisma.cliente.create({ data: { id: "c3", empresaId: "e3", nome: "Cliente", cpfCnpj: "1" } });
    const cr = (numero: string, valor: number, extra: object) => prisma.contaReceber.create({ data: { empresaId: "e3", clienteId: "c3", numero, descricao: numero, valor, dataVencimento: new Date("2026-10-31"), ...extra } });
    // 22h de 31/10 em Brasília (01h de 01/11 em UTC): outubro
    await cr("CR-1", 100, { status: "RECEBIDO", valorRecebido: 100, recebimentos: { create: { empresaId: "e3", valor: 100, data: new Date("2026-11-01T01:00:00Z"), origem: "MANUAL" } } });
    await cr("CR-2", 40, { status: "RECEBIDO", valorRecebido: 0, dataRecebimento: new Date("2026-11-01T01:00:00Z") });
    // Dia civil 1º/11: novembro
    await cr("CR-3", 7, { status: "RECEBIDO", valorRecebido: 7, recebimentos: { create: { empresaId: "e3", valor: 7, data: new Date("2026-11-01"), origem: "MANUAL" } } });
    // Como o sistema deixava antes: cancelada com 300,00 pagos
    await prisma.contaPagar.create({ data: { empresaId: "e3", numero: "CP-1", fornecedor: "F", descricao: "Cancelada", valorTotal: 1000, valorPago: 300, saldoRestante: 700, status: "CANCELADO", dataVencimento: new Date("2026-10-20"), pagamentos: { create: { valor: 300, dataPagamento: new Date("2026-10-20") } } } });
    const meses = (await resumoFinanceiro("e3")).meses.slice(3).map((m: any) => [m.entradas, m.saidas]);
    expect(meses).toEqual([[140, 0], [7, 0], [0, 0]]);
    expect((await recebidoNoPeriodo("e3", { gte: new Date("2026-10-01"), lt: new Date("2026-11-01") })).valor).toBe(140);
    // O link do "Recebido este mês" abre a lista com as mesmas contas que ele somou
    const { filtroListaReceber } = await import("@/lib/financeiro/lista-receber-server");
    const lista = await filtroListaReceber("e3", { periodo: "todos", recDe: "2026-10-01", recAte: "2026-10-31" }, agora);
    expect((await prisma.contaReceber.findMany({ where: lista.where, orderBy: { numero: "asc" } })).map((c: any) => c.numero)).toEqual(["CR-1", "CR-2"]);
    for (const [mes, valor] of [["2026-10", 140], ["2026-11", 7]] as const)
      expect(soma((await extratoDaEmpresa("e3", { mes }, agora)).linhas.filter((l) => l.contaId).map((l) => l.valor)), mes).toBe(valor);
  });

  it("duas abas: receber a mesma conta duas vezes ao mesmo tempo grava uma baixa só", async () => {
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    const { registrarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
    const conta = await prisma.contaReceber.create({ data: { empresaId: "e3", clienteId: "c3", numero: "CR-D", descricao: "Duas abas", valor: 10.1, status: "A_RECEBER", dataVencimento: new Date("2026-12-22") } });
    const data = new Date("2026-12-22");
    const receber = () => prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e3", contaId: conta.id, data, origem: "MANUAL", usuarioId: "u-e3" }));
    const r = await Promise.allSettled([receber(), receber()]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(Number((await prisma.contaReceberRecebimento.aggregate({ where: { contaReceberId: conta.id }, _sum: { valor: true } }))._sum.valor)).toBe(10.1);
    const cp = await prisma.contaPagar.create({ data: { empresaId: "e3", numero: "CP-D", fornecedor: "F", descricao: "Duas abas", valorTotal: 10.1, saldoRestante: 10.1, status: "PENDENTE", dataVencimento: data } });
    const pagar = () => prisma.$transaction((tx: any) => registrarPagamentoPagar(tx, { empresaId: "e3", contaId: cp.id, pagamento: { valor: 10.1, dataPagamento: data, contaBancariaId: null, usuarioId: "u-e3" } as any }));
    const p = await Promise.allSettled([pagar(), pagar()]);
    expect(p.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await prisma.pagamentoContaPagar.count({ where: { contaPagarId: cp.id } })).toBe(1);
  });

  it("duas abas: pagar numa e cancelar na outra ao mesmo tempo nunca deixa conta cancelada com pagamento", async () => {
    const { registrarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
    const { DELETE } = await import("@/app/api/contas-pagar/[id]/route");
    logar("e3");
    for (let i = 0; i < 8; i++) {
      const { id } = await prisma.contaPagar.create({ data: { empresaId: "e3", numero: `CP-X${i}`, fornecedor: "F", descricao: "Corrida", valorTotal: 50, saldoRestante: 50, status: "PENDENTE", dataVencimento: new Date("2026-12-22") } });
      await Promise.allSettled([
        DELETE(new NextRequest(`http://localhost/api/contas-pagar/${id}`, { method: "DELETE", body: JSON.stringify({ motivo: "Duplicada" }) }), { params: Promise.resolve({ id }) }),
        prisma.$transaction((tx: any) => registrarPagamentoPagar(tx, { empresaId: "e3", contaId: id, pagamento: { valor: 50, dataPagamento: new Date("2026-12-22"), contaBancariaId: null, usuarioId: "u-e3" } as any })),
      ]);
      const c = await prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: true } });
      expect([c.status, c.pagamentos.length]).toEqual(c.status === "CANCELADO" ? ["CANCELADO", 0] : ["PAGO_TOTAL", 1]);
    }
    logar("e1");
  });

  it("conta paga em parte não cancela: o pagamento continuaria fora do extrato", async () => {
    const { executarLotePagar } = await import("@/lib/financeiro/lote-server");
    const r: any = await executarLotePagar({ empresaId: "e1", usuarioId: "u-e1", motivo: "Conferência", acao: "cancelar", ids: [ids.p4] } as any);
    expect(r.ignoradas.map((i: any) => i.motivo)).toEqual(["Já tem pagamento lançado: estorne o pagamento antes de cancelar."]);
    expect((await prisma.contaPagar.findUnique({ where: { id: ids.p4 } })).status).toBe("PAGO_PARCIAL");
  });
});

/**
 * Prova dos relatórios (docs/financeiro/prova-mes/): março de 2027 com todos os casos, calculado à mão na planilha
 * docs/financeiro/prova-mes/prova-marco-2027.xlsx (cada número é uma fórmula sobre a aba Lançamentos) e comparado
 * linha a linha com DRE, Visão de caixa, fluxo de caixa diário e mensal, competência, contas por vencimento, cards,
 * baixas, retenções, posição e DRE por centro. O número esperado é o da planilha, lido do arquivo.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/prova-mes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { lerXlsxAbas, type Tabela } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_prova_mes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const r2 = (v: number) => Math.round(v * 100) / 100 + 0; // + 0: sem -0
const num = (t: string) => r2(Number(t.replace(/\./g, "").replace(",", ".")));
/** O código do lançamento (R1, P6b…): a primeira palavra da descrição */
const codigo = (descricao: string) => descricao.split(" ")[0];
/** Data da planilha (número de série) em AAAA-MM-DD */
const diaDaSerie = (n: number) => new Date(Math.round((n - 25569) * 86_400_000)).toISOString().slice(0, 10);

/* ───────── a planilha ───────── */
const PLANILHA = new Map(lerXlsxAbas(readFileSync(path.join(RAIZ, "docs/financeiro/prova-mes/prova-marco-2027.xlsx"))).map((a) => [a.nome, a.tabela]));
const aba = (nome: string): Tabela => { const t = PLANILHA.get(nome); if (!t) throw new Error(`A planilha não tem a aba ${nome}`); return t; };
/** As linhas da aba como objetos, pelo título da coluna */
const linhas = (nome: string) => { const [titulos, ...resto] = aba(nome); return resto.filter((l) => l.some((c) => c != null)).map((l) => Object.fromEntries(titulos.map((t, i) => [String(t), l[i] ?? null]))); };
const valor = (c: unknown) => r2(Number(c ?? 0));
/** O valor de uma linha (pela primeira coluna) numa aba de duas ou mais colunas */
const daLinha = (nome: string, rotulo: string, coluna: string) => { const l = linhas(nome).find((x) => Object.values(x)[0] === rotulo); if (!l) throw new Error(`${nome}: sem a linha ${rotulo}`); return valor(l[coluna]); };
const cartao = (onde: string, item: string) => valor(linhas("Cards e totais").find((l) => l.Onde === onde && l.Item === item)?.Valor);
/** Código → valor, só as linhas com valor (a aba lista todos os lançamentos) */
const porCodigo = (nome: string, coluna: string, filtro: (l: Record<string, unknown>) => boolean = () => true) =>
  Object.fromEntries(linhas(nome).filter((l) => /^[RP]\d/.test(String(l["Código"])) && filtro(l) && valor(l[coluna]) !== 0).map((l) => [String(l["Código"]), valor(l[coluna])]));

describe.skipIf(!URL_PG)("prova dos relatórios: março de 2027 (PostgreSQL real)", () => {
  let prisma: any;
  let agora: Date;
  /** O arquivo da rota de exportar, em linhas de colunas */
  const csv = async (rota: string, query: string): Promise<string[][]> => {
    const { GET } = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const res: Response = await GET(new NextRequest(`http://localhost/api/${rota}?${query}`));
    expect(res.status, `${rota}?${query}`).toBe(200);
    const linhas = (await res.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
    // O período e os filtros vêm no fim, depois de uma linha em branco: aqui interessam os números
    return linhas.at(-1)![0].startsWith("Gerado em") ? linhas.slice(0, linhas.findLastIndex((l) => l.length === 1 && l[0] === "")) : linhas;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const h = await import("./helpers/empresa-prova-mes");
    agora = h.AGORA_PROVA;
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(agora);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@x.com" } });
    await prisma.usuario.create({ data: { id: "u-e1", empresaId: "e1", nome: "Ana", email: "u@e1.com", senha: "x" } });
    await h.montarEmpresaProva(prisma, { empresaId: "e1", usuarioId: "u-e1" });
    sessao.atual = { user: { id: "u-e1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a planilha e o banco descrevem o mesmo mês: valor, competência e vencimento de cada conta", async () => {
    const receber = await prisma.contaReceber.findMany({ where: { empresaId: "e1" } });
    const pagar = await prisma.contaPagar.findMany({ where: { empresaId: "e1" } });
    const doBanco = Object.fromEntries([
      ...receber.map((c: any) => [codigo(c.descricao), [Number(c.valor), c.dataCompetencia.toISOString().slice(0, 10), c.dataVencimento.toISOString().slice(0, 10)]]),
      ...pagar.map((c: any) => [codigo(c.descricao), [Number(c.valorTotal), c.dataCompetencia.toISOString().slice(0, 10), c.dataVencimento.toISOString().slice(0, 10)]]),
    ]);
    // Na despesa paga, o valor gravado é o da competência (D-03); na receita, o da conta
    const daPlanilha = Object.fromEntries(linhas("Lançamentos").map((l) => [String(l["Código"]), [
      l.Tipo === "Despesa" ? Math.abs(valor(l["Valor com encargos"])) : valor(l["Valor da conta"]), diaDaSerie(Number(l["Competência"])), diaDaSerie(Number(l["Vencimento"])),
    ]]));
    expect(doBanco).toEqual(daPlanilha);
    expect(Object.keys(daPlanilha)).toHaveLength(21);
  });

  /* ───────── caixa ───────── */

  it("saldo de cada conta hoje: Banco, Caixa e Cartão", async () => {
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    const s = await saldosDaEmpresa("e1", agora);
    const id: Record<string, string> = { "Banco Fictício": "e1-banco", "Caixa da loja": "e1-caixa", "Cartão Fictício": "e1-cartao" };
    for (const l of linhas("Contas").filter((x) => x.Conta !== "Total")) expect(s.porConta.get(id[String(l.Conta)]), String(l.Conta)).toBe(valor(l["Saldo hoje (20/03)"]));
  });

  it("caixa, linha a linha: as baixas de março do extrato são as da planilha, com o mesmo valor", async () => {
    const ext = await csv("financeiro/extrato/exportar", "mes=2027-03");
    const [t] = ext;
    const iSit = t.indexOf("Situação"), iVal = t.indexOf("Valor"), iDesc = t.indexOf("Descrição");
    const feitas: Record<string, number> = {};
    for (const l of ext.slice(1).filter((x) => ["Recebido", "Pago"].includes(x[iSit]))) feitas[codigo(l[iDesc])] = r2((feitas[codigo(l[iDesc])] ?? 0) + num(l[iVal]));
    expect(feitas).toEqual(porCodigo("Caixa", "Valor no caixa de março"));
    // As transferências: o banco manda 2.000,00 ao Caixa e paga a fatura de 300,00 do cartão
    const transf = ext.slice(1).filter((x) => x[iSit] === "Transferido").map((x) => num(x[iVal]));
    expect(r2(transf.filter((v) => v > 0).reduce((a, b) => a + b, 0))).toBe(daLinha("Fluxo mensal", "Transferências de entrada", "Realizado"));
  });

  it("DRE por competência e Visão de caixa, linha a linha, em março", async () => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const { tabelaDre } = await import("@/lib/relatorios/agendador");
    for (const [base, coluna] of [["competencia", "Competência"], ["caixa", "Caixa"]] as const) {
      const t: any = tabelaDre(await dreDaEmpresa("e1", base, { ano: "2027" }, agora) as any, base, "2027-03-31");
      // jan, fev, mar e o total: março é a 4ª célula
      // Seções e resultados pelo número (02, 02T): o nome na planilha ainda é o antigo, com o sinal
      const chave = (r: unknown) => /^\d\dT?(?= )/.exec(String(r))?.[0] ?? String(r);
      const doFrivo = (t.secoes.flatMap((x: any) => x.linhas) as { celulas: unknown[] }[]).map((l) => [chave(l.celulas[0]), r2(Number(l.celulas[3]))] as const);
      const da = (k: string) => doFrivo.find(([r]) => r === k)![1];
      // Os quatro totais que a planilha não tem: cada um é a soma das linhas de cima
      expect([da("01T"), da("05T"), da("06T"), da("07T")], base).toEqual([da("01"), r2(da("04T") + da("05")), r2(da("04T") + da("05") + da("06")), r2(da("06T") + da("07"))]);
      const esperado = linhas("DRE").map((l) => [chave(l.Linha), valor(l[coluna])]).filter(([rotulo, v]) => v !== 0 || doFrivo.some(([r]) => r === rotulo));
      expect(doFrivo.filter(([r]) => !["01T", "05T", "06T", "07T"].includes(r)), base).toEqual(esperado);
    }
  });

  it("ponte entre competência e caixa: a diferença dos resultados é a soma das diferenças de cada lançamento", async () => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const resultado = async (base: "competencia" | "caixa") => {
      const d: any = await dreDaEmpresa("e1", base, { ano: "2027" }, agora);
      return d.linhas.find((l: any) => l.id === "RESULTADO_LIQUIDO").valores[2];
    };
    const total = linhas("Ponte").find((l) => l["Código"] === "Total")!;
    expect(r2((await resultado("caixa")) - (await resultado("competencia")))).toBe(valor(total["Diferença (caixa − competência)"]));
    const confere = linhas("Ponte").filter((l) => l["Código"] === "Confere").at(-1)!;
    expect(valor(confere["Diferença (caixa − competência)"])).toBe(0);
  });

  it("DRE por centro de custo: Campo, Sede e o total", async () => {
    const arq = await csv("financeiro/relatorios/dre-centro-custo", "formato=csv&mes=2027-03");
    const t = arq.findIndex((l) => l[0] === "Centro de custo");
    const titulos = arq[t];
    for (const l of linhas("DRE por centro")) {
      const doFrivo = arq.slice(t + 1).find((x) => x[0] === l["Centro de custo"])!;
      for (const col of ["Receita líquida", "Custos", "Lucro bruto", "Despesas operacionais", "Resultado líquido"])
        expect(num(doFrivo[titulos.indexOf(col)]), `${l["Centro de custo"]} ${col}`).toBe(valor(l[col]));
    }
  });

  /* ───────── fluxo de caixa ───────── */

  it("fluxo de caixa diário, dia a dia: recebimentos, pagamentos, transferências e saldo", async () => {
    const arq = await csv("financeiro/fluxo-caixa/exportar", "mes=2027-03");
    const tudo = arq.slice(arq.findIndex((l) => l[0] === "Data") + 1);
    // As contas começam em março: o saldo inicial delas tem linha própria (#1794), com o valor do fluxo mensal; o resto não muda
    const iniciais = tudo.filter((l) => l[0] === "Saldo inicial");
    expect(iniciais.map((l) => num(l.at(-1)!))).toEqual([daLinha("Fluxo mensal", "Saldo inicial", "Realizado")]);
    const corpo = tudo.filter((l) => l[0] !== "Saldo inicial");
    const plan = linhas("Fluxo diário");
    expect(corpo.map((l) => l[0])).toEqual(plan.map((l) => l.Data));
    for (const [i, l] of plan.entries()) {
      const doFrivo = corpo[i].slice(1).map((c) => (c === "" ? 0 : num(c)));
      expect(doFrivo, String(l.Data)).toEqual(["Recebimentos", "Pagamentos", "Transferências (entrada)", "Transferências (saída)", "Saldo final"].map((k) => valor(l[k])));
    }
    const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    expect((await fluxoDiarioDaEmpresa("e1", { mes: "2027-03" }, agora)).saldoFinal).toBe(daLinha("Fluxo diário", "Total", "Saldo final"));
  });

  it("fluxo de caixa mensal: previsto e realizado de março, por categoria", async () => {
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const m = (await fluxoMensalDaEmpresa("e1", { ano: "2027" }, agora)).meses[2];
    const par = (rotulo: string, sinal = 1) => ({ previsto: daLinha("Fluxo mensal", rotulo, "Previsto") * sinal, realizado: daLinha("Fluxo mensal", rotulo, "Realizado") * sinal });
    expect(m.saldoAnterior).toEqual(par("Saldo do mês anterior"));
    expect(m.recebimentos).toEqual(par("Total de recebimentos"));
    expect(m.pagamentos).toEqual(par("Total de pagamentos", -1));
    expect(m.recebimentosPorCategoria).toEqual({ "Manutenção": par("Manutenção"), "Instalação": par("Instalação") });
    expect(m.pagamentosPorCategoria).toEqual({ Material: par("Material", -1), Aluguel: par("Aluguel", -1), "Escritório": par("Escritório", -1) });
    expect(m.saldoInicial).toBe(daLinha("Fluxo mensal", "Saldo inicial", "Realizado"));
    expect([m.transferenciasEntrada, -m.transferenciasSaida]).toEqual([daLinha("Fluxo mensal", "Transferências de entrada", "Realizado"), daLinha("Fluxo mensal", "Transferências de saída", "Realizado")]);
    expect(m.saldoFinal).toEqual(par("Saldo final do mês"));
    // O arquivo do fluxo mensal: a linha final de março
    const arq = await csv("financeiro/fluxo-caixa/exportar", "visao=mensal&ano=2027&ver=ambos");
    const i = arq[0].indexOf("mar/2027 Previsto");
    expect(arq.find((l) => l[0] === "Saldo final do mês")!.slice(i, i + 2).map(num)).toEqual([par("Saldo final do mês").previsto, par("Saldo final do mês").realizado]);
  });

  /* ───────── competência ───────── */

  it("competência, linha a linha: as contas de março com o valor de cada uma, e os totais", async () => {
    const arq = await csv("financeiro/competencia/exportar", "mes=2027-03");
    const [t] = arq;
    const todas = arq.slice(1).map((l) => [l[t.indexOf("Descrição")], num(l[t.indexOf("Valor")])] as const);
    // O encargo da baixa é uma linha à parte: "Juros recebidos: R3 …" (aba Encargos)
    const encargo = (d: string) => /^(Juros|Multas|Descontos financeiros) \S+: /.test(d);
    const doFrivo = Object.fromEntries(todas.filter(([d]) => !encargo(d)).map(([d, v]) => [codigo(d), v]));
    expect(doFrivo).toEqual(porCodigo("Competência", "Valor na competência de março"));
    const chaves = (xs: [string, number][]) => xs.sort(([a], [b]) => a.localeCompare(b));
    expect(chaves(todas.filter(([d]) => encargo(d)).map(([d, v]) => [`${d.split(": ")[0]} ${codigo(d.split(": ")[1])}`, v])))
      .toEqual(chaves(linhas("Encargos").map((l) => [`${l.Encargo} ${l["Código"]}`, valor(l["Valor na competência de março"])])));
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const c = await competenciaDaEmpresa("e1", { mes: "2027-03" }, agora);
    expect([c.totais.receitas.v, c.totais.despesas.v, c.totais.total.v]).toEqual(["Receitas", "Despesas", "Total"].map((k) => daLinha("Competência", k, "Valor na competência de março")));
  });

  /* ───────── contas por vencimento ───────── */

  it("contas por vencimento (relação de contas), linha a linha: em aberto, a vencer, hoje, vencido, baixado e perda", async () => {
    const arq = await csv("financeiro/relatorios/relacao-contas", "formato=csv&mes=2027-03&filtro=vencimento&lados=pagar,receber");
    const [t, ...corpo] = arq;
    const colunas = ["Valor em aberto", "Valor a vencer", "Valor vencendo hoje", "Valor vencido", "Valor baixado (líquido)", "Valor da perda"];
    const idx = colunas.map((c) => t.indexOf(c));
    const plan = linhas("Por vencimento").filter((l) => valor(l["Vence em março"]) === 1);
    const doFrivo = Object.fromEntries(corpo.filter((l) => l[0] !== "Total geral").map((l) => [codigo(l[1]), idx.map((i) => num(l[i]))]));
    expect(doFrivo).toEqual(Object.fromEntries(plan.map((l) => [String(l["Código"]), colunas.map((c) => valor(l[c]))])));
    const total = linhas("Por vencimento").find((l) => l["Código"] === "Total geral")!;
    expect(idx.map((i) => num(corpo.at(-1)![i]))).toEqual(colunas.map((c) => valor(total[c])));
  });

  it("cards das listas de março: Vencidos, Vencem hoje, A vencer, Recebidos/Pagos, Perda e o Total", async () => {
    const receber = (await import("@/app/(dashboard)/financeiro/contas-receber/page")).default as any;
    const pagar = (await import("@/app/(dashboard)/financeiro/contas-pagar/page")).default as any;
    const cards = async (pagina: any) => Object.fromEntries(Object.entries((await pagina({ searchParams: Promise.resolve({ mes: "2027-03" }) })).props.resumo).map(([k, x]: any) => [k, x.v]));
    const R = "Contas a receber de março", P = "Contas a pagar de março";
    expect(await cards(receber)).toEqual({
      VENCIDO: cartao(R, "Vencidos"), VENCE_HOJE: cartao(R, "Vencem hoje"), A_VENCER: cartao(R, "A vencer"), RECEBIDO: cartao(R, "Recebidos"), PERDA: cartao(R, "Perda"), TOTAL: cartao(R, "Total do período"),
    });
    expect(await cards(pagar)).toEqual({
      VENCIDO: cartao(P, "Vencidos"), VENCE_HOJE: cartao(P, "Vencem hoje"), A_VENCER: cartao(P, "A vencer"), PAGO: cartao(P, "Pagos"), TOTAL: cartao(P, "Total do período"),
    });
  });

  it("recebimentos e pagamentos de março: parcela, juros, multa, desconto e o que entrou ou saiu", async () => {
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const total = async (lado: string) => ((await baixasDaEmpresa("e1", { mes: "2027-03", lado } as any, ["receber", "pagar"], agora as any)) as any).total;
    const R = "Recebimentos de março", P = "Pagamentos de março";
    expect(await total("receber")).toMatchObject({ principal: cartao(R, "Valor da parcela"), juros: cartao(R, "Juros"), multa: cartao(R, "Multa"), desconto: cartao(R, "Desconto"), liquido: cartao(R, "Recebido") });
    expect(await total("pagar")).toMatchObject({ principal: cartao(P, "Valor da parcela"), juros: cartao(P, "Juros"), multa: cartao(P, "Multa"), desconto: cartao(P, "Desconto"), liquido: cartao(P, "Pago") });
  });

  it("retenções, inadimplentes e posição por cliente", async () => {
    const { retencoesDoPeriodo } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const [r, ...resto] = await retencoesDoPeriodo("e1", { de: "2027-03-01", ate: "2027-03-31" }, agora);
    expect(resto).toEqual([]);
    expect(Object.fromEntries(r.linhas.map((l) => [l.chave, l.valor]))).toEqual({ iss: cartao("Retenções de março", "ISS retido"), ir: cartao("Retenções de março", "IR retido") });
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    expect((await inadimplentesDaEmpresa("e1", agora)).total).toBe(cartao("Inadimplentes hoje", "Total vencido a receber"));
    const arq = await csv("financeiro/relatorios/posicao-contas", "formato=csv&mes=2027-03");
    const [t] = arq;
    for (const cliente of ["Condomínio Fictício", "Clínica Fictícia"]) {
      const l = arq.find((x) => x[0] === cliente)!;
      expect(["Vencido", "A vencer", "Em aberto", "Recebido", "Perda"].map((c) => num(l[t.indexOf(c)])), cliente)
        .toEqual(["Vencido", "A vencer", "Em aberto", "Recebido", "Perda"].map((c) => cartao(`Posição de março: ${cliente}`, c)));
    }
  });
});

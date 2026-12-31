/**
 * A virada de 2026 para 2027 (docs/financeiro/conferencia-virada-2027.md): três meses de uma empresa fictícia
 * (helpers/empresa-virada-2027.ts) calculados à mão, e o mesmo número conferido em cada tela, relatório, arquivo e na
 * Frivo IA. "Hoje" é 20/01/2027. Novembro e dezembro estão fechados.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/conferencia-virada-2027-pg
 */
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({ ...(await orig<typeof import("@/lib/portal-server")>()), requirePortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), enviarMedicao: vi.fn(async () => ({ ok: true })), getEmailsCobranca: vi.fn(async () => []) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const E = "e1";
const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
const soma = (vs: readonly unknown[]) => r2(vs.reduce<number>((s, v) => s + Number(v ?? 0), 0));
const num = (t: string) => r2(Number(t.replace(/[^\d,-]/g, "").replace(",", ".")));
const LADOS = ["receber", "pagar"] as const;
const MESES = ["2026-11", "2026-12", "2027-01"] as const;

/** A conta à mão (a planilha está no documento) */
const MAO = {
  "2026-11": { recebido: 1283.35, pago: 2877.77, saldo: 19405.58, receitas: 3200.01, despesas: 14644.44, encargos: 0, perdas: 0, vendas: 3200.01, abertoReceber: 0, abertoPagar: 0, salarios: [4666.67, 1000], pagas: 3 },
  "2026-12": { recebido: 2083.43, pago: 14116.67, saldo: 7372.34, receitas: 5400, despesas: 14922.67, encargos: -50, perdas: 400, vendas: 5400, abertoReceber: 1099.9, abertoPagar: 50.01, salarios: [4366.66, 500], pagas: 10 },
  "2027-01": { recebido: 2101.1, pago: 9015, saldo: 458.44, receitas: 1500, despesas: 1800, encargos: -13.9, perdas: 0, vendas: 1500, abertoReceber: 0, abertoPagar: 0, salarios: [0, 0], pagas: 4 },
} as const;

const VENCIDO = { receber: 2599.9, pagar: 3250.01 } as const;

const banco = bancoDeTeste("teste_virada_2027");

describe.skipIf(!URL_PG)("a virada de 2026 para 2027 (PostgreSQL real)", () => {
  let prisma: any, agora: Date, d: any;
  const conferir = (mes: string, numero: string, certo: number, telas: Record<string, number>) => {
    for (const [tela, v] of Object.entries(telas)) expect.soft(r2(v), `${numero} de ${mes} em ${tela}`).toBe(certo);
  };
  const csv = async (rota: string, query: string): Promise<string[][]> => {
    const { GET } = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const res: Response = await GET(new NextRequest(`http://localhost/api/${rota}?${query}`), { params: Promise.resolve({}) });
    expect(res.status, `${rota}?${query}`).toBe(200);
    return (await res.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((l) => [...l.matchAll(/(?:^|;)(?:"((?:[^"]|"")*)"|([^;]*))/g)].map((m) => m[1] ?? m[2] ?? ""));
  };
  const lista = async (lado: string, sp: object) => ((await ((await (lado === "receber" ? import("@/app/(dashboard)/financeiro/contas-receber/page") : import("@/app/(dashboard)/financeiro/contas-pagar/page"))).default as any)({ searchParams: Promise.resolve(sp) })) as any).props;
  const ia = async (nome: string, entrada: object) => {
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const r: any = await executarFerramenta(nome, entrada, { empresaId: E, usuarioId: "uAdmin", permissoes: permissoesTotais(), role: "ADMIN", agora, desligados: new Set<string>() });
    expect(r.ok, `${nome} ${JSON.stringify(r)}`).toBe(true);
    return r.dados;
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    logarComo(sessao);
    vi.useFakeTimers({ toFake: ["Date"] });
    const h = await import("./helpers/empresa-virada-2027");
    d = await h.montarEmpresaVirada(prisma, E);
    agora = h.AGORA_VIRADA;
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  it("a folha: cada conta com o valor calculado à mão", () => {
    const v = (f: Record<string, { valor: number }>) => Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.valor]));
    expect(v(d.nov)).toEqual({ "SALARIO:ana": 2666.67, "SALARIO:bia": 2000, "SALARIO:caio": 5000, FGTS: 400, INSS: 1000, VA: 400, "VA:bia": 300 });
    expect(v(d.dez)).toEqual({ "SALARIO:ana": 2666.66, "SALARIO:bia": 1700, "SALARIO:caio": 5000, FGTS: 416, INSS: 1040, VA: 400, "VA:bia": 300 });
  });

  it("o caixa de cada mês: painel, extrato, fluxos, análise de baixas, categorias, relação, DRE pelo caixa, arquivos e IA", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { analiseCategoriasDaEmpresa } = await import("@/lib/financeiro/analise-categorias-server");
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const { relacaoContasDaEmpresa } = await import("@/lib/financeiro/relacao-contas-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const painel: any = await resumoFinanceiro(E);
    for (const mes of MESES) {
      const m = MAO[mes], i = Number(mes.slice(5)) - 1, ano = mes.slice(0, 4);
      const e = await extratoDaEmpresa(E, { mes }, agora);
      const mensal = (await fluxoMensalDaEmpresa(E, { ano }, agora)).meses[i];
      const diario = await fluxoDiarioDaEmpresa(E, { mes }, agora);
      const analise = await analiseCategoriasDaEmpresa(E, { mes }, agora);
      const caixa: any = (await dreDaEmpresa(E, "caixa", { ano }, agora)).linhas.find((l: any) => l.id === "RESULTADO_LIQUIDO");
      const doPainel = painel.meses.find((x: any) => x.ref === mes);
      const aberto = (t: string) => soma(e.linhas.filter((l) => l.situacao === "EM_ABERTO" && l.tipo === t).map((l) => l.valor));
      const ext = await csv("financeiro/extrato/exportar", `mes=${mes}`);
      const [iS, iV] = [ext[0].indexOf("Situação"), ext[0].indexOf("Valor")];
      const doArquivo = (s: string) => Math.abs(soma(ext.slice(1).filter((l) => l[iS] === s).map((l) => num(l[iV]))));
      for (const lado of LADOS) {
        const ent = lado === "receber", certo = ent ? m.recebido : m.pago;
        const rel: any = await relacaoContasDaEmpresa(E, { mes, filtro: "baixa", lados: [lado], ocultos: [] } as any, agora);
        conferir(mes, ent ? "Recebido" : "Pago", certo, {
          Extrato: ent ? e.totais.receitasRealizadas.v : e.totais.despesasRealizadas.v,
          "Extrato, arquivo": doArquivo(ent ? "Recebido" : "Pago"),
          "Fluxo diário": (ent ? diario.totais.recebimentos : diario.totais.pagamentos) - aberto(ent ? "ENTRADA" : "SAIDA"),
          "Fluxo mensal": mensal[ent ? "recebimentos" : "pagamentos"].realizado,
          "Análise por categorias": ent ? analise.totalReceitas : analise.totalDespesas,
          "Recebimentos e pagamentos": Number((await baixasDaEmpresa(E, { mes, lado } as any, LADOS, agora) as any).total.liquido),
          "Relação de contas": Math.abs(rel.total.baixado) / 100,
          "Painel financeiro": ent ? doPainel.entradas : doPainel.saidas,
          "Frivo IA, baixas": (await ia("baixas_periodo", { lado: ent ? "recebido" : "pago", de: `${mes}-01`, ate: `${mes}-${mes === "2026-11" ? 30 : 31}` })).total,
        });
      }
      conferir(mes, "Resultado de caixa", r2(m.recebido - m.pago), { "Visão de caixa": (caixa.secao ?? caixa).valores[i], "Frivo IA": (await ia("resultado_mes", { mes, base: "caixa" })).valorResultadoLiquido });
      if (mes < "2027") conferir(mes, "Saldo no fim do mês", m.saldo, {
        Extrato: e.saldoFinal, "Fluxo diário": diario.saldoFinal, "Fluxo mensal": mensal.saldoFinal.realizado, "Frivo IA": (await ia("fluxo_mes", { mes })).saldoFinal,
      });
      // Janeiro começa com o que dezembro deixou
      if (mes === "2027-01") conferir(mes, "Saldo no início do mês", MAO["2026-12"].saldo, { "Fluxo mensal": mensal.saldoAnterior.realizado, "Fluxo diário": diario.saldoAnterior, "Frivo IA": (await ia("fluxo_mes", { mes })).saldoInicial });
    }
    const { dadosSaldo } = await import("@/lib/dashboard/visao-geral-server");
    const { contasFinanceirasDaEmpresa } = await import("@/lib/financeiro/contas-financeiras-server");
    const cf = await contasFinanceirasDaEmpresa(E, agora);
    conferir("hoje", "Saldo", 458.44, { "Painel inicial": (await dadosSaldo(E, agora)).total, "Contas financeiras": cf.total, "Frivo IA": (await ia("saldo_bancos", {})).total });
    // Caixa: 1.000,00 + 500,00 da transferência + 333,33 do dia 31/12, 23h30
    expect(cf.contas.find((c) => c.id === "caixa")!.saldo).toBe(1833.33);
  });

  it("a competência de cada mês: Competência, DRE, centros, vendas, arquivos e IA; adiantamento e salário somam o salário", async () => {
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const { analiseCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const { relacaoVendasDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
    const graf = await dadosFaturamento(E, agora);
    for (const mes of MESES) {
      const m = MAO[mes], i = Number(mes.slice(5)) - 1, ano = mes.slice(0, 4);
      const c = await competenciaDaEmpresa(E, { mes }, agora);
      const linhas = c.visiveis.filter((l: any) => !l.encargo);
      const arq = await csv("financeiro/competencia/exportar", `mes=${mes}`);
      const iV = arq[0].indexOf("Valor");
      conferir(mes, "Receitas na competência", m.receitas, { Competência: soma(linhas.filter((l: any) => l.tipo === "ENTRADA").map((l: any) => l.valor)) });
      conferir(mes, "Despesas na competência", m.despesas, { Competência: soma(linhas.filter((l: any) => l.tipo === "SAIDA").map((l: any) => l.valor)) });
      const antes = r2(m.receitas - m.despesas + m.encargos), resultado = r2(antes - m.perdas);
      conferir(mes, "Resultado antes da perda", antes, { Competência: c.totais.total.v, "Competência, arquivo": soma(arq.slice(1).map((l) => num(l[iV] ?? "0"))) });
      const liquido = (ls: any[]) => { const l = ls.find((x) => x.id === "RESULTADO_LIQUIDO" || x.secao?.id === "RESULTADO_LIQUIDO"); return l.secao ?? l; };
      const dre: any = await dreDaEmpresa(E, "competencia", { ano }, agora);
      const centros: any = await dreCentrosDaEmpresa(E, { mes }, agora);
      conferir(mes, "Resultado", resultado, {
        DRE: liquido(dre.linhas).valores[i], "DRE por centro": liquido(centros.linhas).valores.at(-1), "Análise por centros": (await analiseCentrosDaEmpresa(E, { mes }, agora)).total.saldo,
        "Frivo IA": (await ia("resultado_mes", { mes })).valorResultadoLiquido,
      });
      conferir(mes, "Vendas", m.vendas, { "Relação de vendas": (await relacaoVendasDaEmpresa(E, { mes }, { exportar: true }, agora)).total.valor, ...(ano === "2027" && { "Gráfico do painel": graf.meses[i].valor }) });
      // Salário + adiantamento de cada mês
      const daCategoria = (nome: string) => Math.abs(soma(linhas.filter((l: any) => l.categoriaId === d.cat[nome]).map((l: any) => l.valor)));
      expect.soft([daCategoria("Salários"), daCategoria("Adiantamento Salarial")], `folha de ${mes}`).toEqual(m.salarios);
    }
  });

  it("o que está em aberto: listas, posição, relação, painéis, planilhas e IA", async () => {
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const { relacaoContasDaEmpresa } = await import("@/lib/financeiro/relacao-contas-server");
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { dadosReceberPagar } = await import("@/lib/dashboard/visao-geral-server");
    const painel: any = await resumoFinanceiro(E), inicio: any = await dadosReceberPagar(E, { receber: true }, agora);
    // Vencidos em 20/01: R8 499,90, R9 600,00, R4 250,00 e as mensalidades de dezembro; aluguel 1.800,00, D7 50,01, D3 e Bia
    for (const lado of LADOS) {
      for (const mes of MESES) {
        const l = await lista(`${lado}`, { mes });
        const aberto = l.resumo.VENCIDO.v + l.resumo.VENCE_HOJE.v + l.resumo.A_VENCER.v;
        const p: any = (await posicaoDaEmpresa(E, { mes, lado }, LADOS, agora)).total;
        const rel: any = await relacaoContasDaEmpresa(E, { mes, filtro: "vencimento", lados: [lado], ocultos: [] } as any, agora);
        const arq = await csv(`contas-${lado}/exportar`, `mes=${mes}`);
        const t = arq[0], total = soma(arq.slice(1).map((x) => num(x[t.indexOf("Valor")] || "0")));
        const certo = mes === "2027-01" ? r2(aberto) : MAO[mes][lado === "receber" ? "abertoReceber" : "abertoPagar"];
        conferir(mes, `Em aberto a ${lado}`, certo, { Lista: aberto, "Posição de contas": p.emAberto, "Relação de contas": Math.abs(rel.total.emAberto) / 100,
          "Frivo IA": (await ia(`contas_${lado}`, { situacao: "em_aberto", de: `${mes}-01`, ate: `${mes}-${mes === "2026-11" ? 30 : 31}` })).total ?? 0,
          ...(mes === "2027-01" && { "Painel financeiro": lado === "receber" ? painel.aReceberMes.contas : painel.aPagarMes.valor }) });
        expect.soft([arq.length - 1, total], `planilha de ${lado} ${mes}`).toEqual([l.total, r2(l.totalFiltrado)]);
      }
      const todos = await lista(lado, { periodo: "todos" });
      const vencido = r2(todos.resumo.VENCIDO.v);
      conferir("hoje", `Vencido a ${lado}`, VENCIDO[lado], { Lista: vencido, "Painel inicial": inicio[lado].vencidos.valor, "Painel financeiro": lado === "receber" ? painel.vencidoReceber.valor : painel.pagasVencidas.valor,
        "Posição de contas": ((await posicaoDaEmpresa(E, { lado, periodo: "todos" }, LADOS, agora)) as any).total.vencido, "Frivo IA": (await ia(`contas_${lado}`, { situacao: "vencidas" })).total });
    }
  });

  it("os arquivos da DRE, da DRE por centro e do Fluxo de caixa trazem o número da tela", async () => {
    const linhaDo = async (rota: string, query: string, rotulo: RegExp) => (await csv(rota, query)).find((l) => rotulo.test(l[0]))?.slice(1).map(num);
    const LIQUIDO = /Resultado líquido$/;
    expect(await linhaDo("financeiro/relatorios/dre", "formato=csv&ano=2026", LIQUIDO)).toEqual([-11444.43, -9972.67, -21417.1]);
    expect(await linhaDo("financeiro/relatorios/dre", "formato=csv&ano=2026&base=caixa", LIQUIDO)).toEqual([-1594.42, -12033.24, -13627.66]);
    expect(await linhaDo("financeiro/relatorios/dre", "formato=csv&ano=2027&base=caixa", LIQUIDO)).toEqual([-6913.9, -6913.9]);
    expect((await linhaDo("financeiro/relatorios/dre-centro-custo", "formato=csv&mes=2026-12", LIQUIDO))!.at(-1)).toBe(-9972.67);
    // Uma coluna por mês e o total no fim
    expect((await linhaDo("financeiro/fluxo-caixa/exportar", "visao=mensal&ano=2026&ver=realizado", /^Saldo final/))!.slice(-3)).toEqual([19405.58, 7372.34, 7372.34]);
  });

  it("Portal do cliente: só o que ele deve, com o que falta de cada fatura", async () => {
    const { default: Pagina } = await import("@/app/(portal)/portal/(protegido)/financeiro/page");
    const tela = async (clienteId: string) => {
      sessao.portal = { user: { id: `ct-${clienteId}`, name: "Contato", email: "c@ficticio.test", clienteId, clienteNome: "Cliente", empresaId: E, papelPortal: "ADMINISTRADOR",
        permissoes: { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true } } };
      return renderToStaticMarkup((await Pagina()) as any).replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");
    };
    // 600,00 + 499,90 + 250,00 vencidos, 333,33 de hoje e três mensais de 250,00
    expect(await tela("hotel")).toContain("Em aberto: R$ 2.433,23 · 3 vencidas");
    expect(await tela("clinica")).toContain("Em aberto: R$ 1.250,00 · 1 vencida");
  });

  it("Fechamento do mês: a baixa do dia 1º é do mês que começa, na conferência e nos comprovantes do pacote", async () => {
    const { arquivosDoFechamento, conferenciaDoMes } = await import("@/lib/contador/fechamento-server");
    const pdf = `data:application/pdf;base64,${Buffer.from("comprovante").toString("base64")}`;
    const nomes: string[] = [];
    // Um comprovante no pagamento de 01/01/2027 e outro no de 31/12/2026
    const dias = ["2026-12-31", "2027-01-01"];
    const ids: string[] = [];
    for (const dia of dias) ids.push((await prisma.pagamentoContaPagar.findFirstOrThrow({ where: { contaPagar: { empresaId: E }, estornadoEm: null, dataPagamento: new Date(`${dia}T00:00:00.000Z`) } })).id);
    for (const mes of MESES) expect.soft((await conferenciaDoMes(E, mes, agora)).pagasSemComprovante, `pagas em ${mes}`).toBe(MAO[mes].pagas);
    for (const id of ids) await prisma.pagamentoContaPagar.update({ where: { id }, data: { comprovante: pdf } });
    for (const mes of MESES) {
      const r = await arquivosDoFechamento(E, mes, agora, { empresa: { nome: "Clima Virada" }, geradoEm: "20/01/2027" } as any, false);
      nomes.push(`${mes}: ${r.arquivos.filter((a) => a.nome.startsWith("comprovantes/pagas/")).map((a) => a.nome.replace("comprovantes/pagas/", "").slice(0, 10)).join(", ")}`);
    }
    expect(nomes).toEqual(["2026-11: ", "2026-12: 2026-12-31", "2027-01: 2027-01-01"]);
  });

  it("mês fechado: excluir, com o motivo, uma despesa de dezembro é recusado e nada muda", async () => {
    const { chamarRota } = await import("../util/modulos-pg");
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const vivas = () => prisma.contaPagar.count({ where: { empresaId: E } });
    const antes = await vivas();
    const c = await prisma.contaPagar.findFirstOrThrow({ where: { empresaId: E, descricao: { startsWith: "D3" }, valorPago: 0 } });
    for (const busca of ["", "?lancamento=1"]) expect((await chamarRota("contas-pagar/[id]/exclusao", "DELETE", { motivo: "Lançado errado" }, { id: c.id }, busca)).status, busca).toBe(409);
    expect(await vivas()).toBe(antes);
    expect(r2((await competenciaDaEmpresa(E, { mes: "2026-12" }, agora)).totais.total.v)).toBe(-9572.67);
  });
});

/**
 * A PROVA DO MÊS na base de demonstração (docs/financeiro/diferencas-de-regra.md): a empresa de demonstração
 * (scripts/vendas/seed-demo.ts), completada com estorno, desconto, juros, multa, tarifa, perda, renegociação, rateio,
 * retenção, cartão, transferência, conta inativada, OS com material e comissão, obra, contrato com reajuste e folha.
 * De cada mês, cada número é calculado direto no banco, com SQL próprio, e comparado em todas as telas em que aparece.
 * "Hoje" é 22/12/2026. PROVA_SAIDA=arquivo.md grava a tabela.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/prova-do-mes-pg
 */
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
vi.setConfig({ testTimeout: 120_000 });

const RAIZ = path.resolve(__dirname, "../..");
const HOJE = "2026-12-22";
/** Meses com a demonstração (desde julho) e com a conferência (outubro a dezembro); janeiro é só o que vai vencer */
const MESES = ["2026-08", "2026-10", "2026-11", "2026-12", "2027-01"] as const;
const LADOS = ["receber", "pagar"] as const;
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const soma = (vs: readonly unknown[]) => r2(vs.reduce<number>((s, v) => s + Number(v ?? 0), 0));
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

const banco = bancoDeTeste("teste_prova_mes");

describe.skipIf(!URL_PG)("a prova do mês na base de demonstração (PostgreSQL real)", () => {
  let prisma: any, E = "", U = "", agora: Date, cliente = "";
  const tabela: [string, string, number, string[]][] = [];

  /** Compara o número do banco com o de cada tela e guarda a linha da tabela */
  const conferir = (mes: string, numero: string, certo: number, telas: Record<string, number>) => {
    for (const [tela, v] of Object.entries(telas)) expect.soft(r2(v), `${numero} de ${mes} em ${tela}`).toBe(certo);
    tabela.push([mes, numero, certo, Object.keys(telas)]);
  };
  const sql = async (texto: string, ...p: unknown[]) => r2(Number((await prisma.$queryRawUnsafe(texto, ...p))[0].v ?? 0));
  const pagina = async (nome: string, sp: object) => {
    const mod = nome === "contas-receber" ? await import("@/app/(dashboard)/financeiro/contas-receber/page") : await import("@/app/(dashboard)/financeiro/contas-pagar/page");
    return ((await (mod.default as any)({ searchParams: Promise.resolve(sp) })) as any).props;
  };
  const doMes = (coluna: string, mes: string) => `to_char(${coluna}, 'YYYY-MM') = '${mes}'`;

  beforeAll(async () => {
    prisma = await banco.subir();
    const { AGORA_CONFERENCIA, montarEmpresaConferencia, montarOperacaoConferencia } = await import("./helpers/empresa-conferencia");
    agora = AGORA_CONFERENCIA;
    execFileSync(path.join(RAIZ, "node_modules/.bin/vite-node"), ["--config", "vitest.config.ts", "scripts/vendas/seed-demo.ts"], {
      cwd: RAIZ, stdio: "pipe",
      env: { ...process.env, RELOGIO_FIXO: agora.toISOString(), NODE_OPTIONS: `--require ${path.join(RAIZ, "tests/util/relogio-fixo.cjs")}` },
    });
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(agora);
    E = (await prisma.empresa.findFirstOrThrow({ select: { id: true } })).id;
    U = (await prisma.usuario.findFirstOrThrow({ where: { empresaId: E, role: "ADMIN" }, select: { id: true } })).id;
    sessao.atual = { user: { id: U, name: "Gestora", email: "g@ficticio.test", empresaId: E, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    await montarEmpresaConferencia(prisma, { empresaId: E, usuarioId: U });
    await montarOperacaoConferencia(prisma, { empresaId: E, usuarioId: U, prefixo: "op" });

    // Conta inativada: recebeu 700,00 e pagou 200,00 em novembro, passou os 500,00 para o banco e foi encerrada
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    const { registrarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
    const { criarTransferencia } = await import("@/lib/financeiro/transferencias-server");
    const { bloqueioSaldoAoInativar } = await import("@/lib/financeiro/inativar-conta-server");
    cliente = `${E}-hotel`;
    await prisma.contaBancaria.create({ data: { id: "velha", empresaId: E, nome: "Conta encerrada", tipo: "CONTA_CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-10-01") } });
    const base = { empresaId: E, dataVencimento: dia("2026-11-18"), dataCompetencia: dia("2026-11-18"), contaBancariaId: "velha" };
    await prisma.contaReceber.create({ data: { ...base, id: "cr-velha", numero: "CR-VELHA", clienteId: cliente, descricao: "Recebida na conta encerrada", valor: 700, status: "A_RECEBER", categoriaId: `${E}-manutencao` } });
    await prisma.contaPagar.create({ data: { ...base, id: "cp-velha", numero: "CP-VELHA", fornecedor: "Fornecedor Fictício", descricao: "Paga na conta encerrada", valorTotal: 200, saldoRestante: 200, status: "PENDENTE", categoriaId: `${E}-escritorio` } });
    await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: E, contaId: "cr-velha", data: dia("2026-11-18"), origem: "MANUAL", usuarioId: U, contaBancariaId: "velha" }));
    await prisma.$transaction((tx: any) => registrarPagamentoPagar(tx, { empresaId: E, contaId: "cp-velha", pagamento: { valor: 200, dataPagamento: dia("2026-11-19"), contaBancariaId: "velha", usuarioId: U } }));
    expect(await bloqueioSaldoAoInativar(E, "velha", agora)).toContain("500,00");
    expect((await criarTransferencia(E, U, { contaOrigemId: "velha", contaDestinoId: `${E}-banco`, descricao: "Encerramento", observacao: null, data: "2026-11-20", valor: 500 } as any, agora, prisma)).ok).toBe(true);
    expect(await bloqueioSaldoAoInativar(E, "velha", agora)).toBeNull();
    await prisma.contaBancaria.update({ where: { id: "velha" }, data: { ativo: false } });

    // Data de previsão em outro mês: vence em dezembro, prevista para janeiro
    await prisma.contaReceber.create({ data: { empresaId: E, clienteId: cliente, numero: "CR-PREV", descricao: "Prometida para janeiro", valor: 1111.11, status: "A_RECEBER", dataVencimento: dia("2026-12-28"), previsaoRecebimento: dia("2027-01-08"), dataCompetencia: dia("2026-12-28") } });
    await prisma.contaPagar.create({ data: { empresaId: E, numero: "CP-PREV", fornecedor: "Fornecedor Fictício", descricao: "Combinada para janeiro", valorTotal: 222.22, saldoRestante: 222.22, status: "PENDENTE", dataVencimento: dia("2026-12-29"), previsaoPagamento: dia("2027-01-09"), dataCompetencia: dia("2026-12-29") } });

    // Novembro já foi para o contador: a cobrança de novembro renegociada agora fica na competência dela. A de outubro
    // (R9, mês aberto) vai para a data da renegociação
    await prisma.pacoteContadorEnvio.create({ data: { empresaId: E, competencia: "2026-11", situacao: "ENVIADO", criadoEm: new Date("2026-12-04T12:00:00Z") } });
    await prisma.contaReceber.create({ data: { id: "cr-fechada", empresaId: E, clienteId: cliente, numero: "CR-FECHADA", descricao: "Renegociada de mês fechado", valor: 310.1, status: "A_RECEBER", dataVencimento: dia("2026-11-25"), dataCompetencia: dia("2026-11-25"), contaBancariaId: `${E}-banco`, categoriaId: `${E}-manutencao` } });
    const { renegociar } = await import("@/lib/financeiro/renegociacao-server");
    const reneg = await prisma.$transaction((tx: any) => renegociar(tx, { empresaId: E, contaIds: ["cr-fechada"], plano: [{ vencimento: "2027-01-20", valor: 310.1 }], usuarioId: U }));
    expect(reneg.competencia.aviso).toBe("Mês 11/2026 já fechado: a competência original fica.");
  }, 300_000);

  afterAll(async () => {
    vi.useRealTimers();
    if (process.env.PROVA_SAIDA) {
      const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      writeFileSync(process.env.PROVA_SAIDA, ["| Mês | Número | Valor | Onde foi conferido |", "|---|---|---:|---|", ...tabela.map(([m, n, v, t]) => `| ${m} | ${n} | ${brl(v)} | ${t.join(", ")} |`)].join("\n") + "\n");
    }
    await banco.descer();
  });

  it("o que entrou e o que saiu, pela data da baixa", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { analiseCategoriasDaEmpresa } = await import("@/lib/financeiro/analise-categorias-server");
    const { categoriasMensalDaEmpresa } = await import("@/lib/financeiro/categorias-mensal-server");
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const { relacaoContasDaEmpresa } = await import("@/lib/financeiro/relacao-contas-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const painel: any = await resumoFinanceiro(E);
    const mensal = (await fluxoMensalDaEmpresa(E, { ano: "2026" }, agora)).meses;
    const caixa: any[] = (await dreDaEmpresa(E, "caixa", { ano: "2026" }, agora)).linhas;
    for (const mes of MESES.filter((m) => m < "2027")) {
      const i = Number(mes.slice(5)) - 1;
      const certo = {
        receber: await sql(`SELECT sum(r.valor + r.juros_multa - r.desconto - r.tarifa) v FROM conta_receber_recebimentos r WHERE r.empresa_id = $1 AND r.estornado_em IS NULL AND ${doMes("r.data", mes)}`, E),
        pagar: await sql(`SELECT sum(p.valor) v FROM pagamentos_conta_pagar p JOIN contas_pagar c ON c.id = p.conta_pagar_id WHERE c.empresa_id = $1 AND p.estornado_em IS NULL AND ${doMes("p.data_pagamento", mes)}`, E),
      };
      const e = await extratoDaEmpresa(E, { mes }, agora);
      const diario = await fluxoDiarioDaEmpresa(E, { mes }, agora);
      const aberto = (tipo: string) => soma(e.linhas.filter((l) => l.situacao === "EM_ABERTO" && l.tipo === tipo).map((l) => l.valor));
      const analise = await analiseCategoriasDaEmpresa(E, { mes }, agora);
      const grafico = async (tipo: string) => (await categoriasMensalDaEmpresa(E, { tipo, ano: "2026", de: "2026-01-01", ate: "2026-12-31" }, agora)).meses.find((m: any) => m.mes === mes)!.total;
      const doPainel = painel.meses.find((m: any) => m.ref === mes);
      for (const lado of LADOS) {
        const entrada = lado === "receber";
        const baixas = (await baixasDaEmpresa(E, { mes, lado } as any, LADOS, agora) as any).total.liquido;
        const rel: any = await relacaoContasDaEmpresa(E, { mes, filtro: "baixa", lados: [lado], ocultos: [], ordem: undefined } as any, agora);
        conferir(mes, entrada ? "Recebido no mês" : "Pago no mês", certo[lado], {
          Extrato: entrada ? e.totais.receitasRealizadas.v : e.totais.despesasRealizadas.v,
          "Fluxo diário": (entrada ? diario.totais.recebimentos : diario.totais.pagamentos) - aberto(entrada ? "ENTRADA" : "SAIDA"),
          "Fluxo mensal": mensal[i][entrada ? "recebimentos" : "pagamentos"].realizado,
          "Análise por categoria": soma((entrada ? analise.receitas : analise.despesas).map((c: any) => c.valor)),
          "Categorias por mês": await grafico(entrada ? "receitas" : "despesas"),
          "Análise de baixas": Number(baixas),
          "Relação de contas (baixa)": Math.abs(rel.total.baixado) / 100,
          ...(doPainel && { "Painel financeiro": entrada ? doPainel.entradas : doPainel.saidas }),
        });
      }
      conferir(mes, "Resultado de caixa", r2(certo.receber - certo.pagar), {
        "Visão de caixa": (caixa.find((l) => (l.secao?.id ?? l.id) === "RESULTADO_LIQUIDO").secao ?? caixa.find((l) => l.id === "RESULTADO_LIQUIDO")).valores[i],
      });
    }
  });

  it("o que vence no mês: em aberto, baixado e total", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { relacaoContasDaEmpresa } = await import("@/lib/financeiro/relacao-contas-server");
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { dadosReceberPagar } = await import("@/lib/dashboard/visao-geral-server");
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const abertoSql = {
      receber: (onde: string) => sql(`SELECT sum(valor - valor_recebido) v FROM contas_receber WHERE empresa_id = $1 AND excluida_em IS NULL AND status IN ('PREVISTO','A_RECEBER','ATRASADO') AND ${onde}`, E),
      pagar: (onde: string) => sql(`SELECT sum(saldo_restante) v FROM contas_pagar WHERE empresa_id = $1 AND status IN ('PENDENTE','PAGO_PARCIAL','VENCIDO') AND ${onde}`, E),
    };
    const painel: any = await resumoFinanceiro(E);
    const inicio: any = await dadosReceberPagar(E, { receber: true }, agora);
    for (const mes of MESES) for (const lado of LADOS) {
      const certo = await abertoSql[lado](doMes("data_vencimento", mes));
      // O Extrato projeta pela data de previsão; as listas e a Posição, pelo vencimento
      const projetado = await abertoSql[lado](doMes(`coalesce(previsao_${lado === "receber" ? "recebimento" : "pagamento"}, data_vencimento)`, mes));
      const rotulo = lado === "receber" ? "A receber em aberto" : "A pagar em aberto";
      const lista = await pagina(`contas-${lado}`, { mes });
      const e = await extratoDaEmpresa(E, { mes, tipo: lado === "receber" ? "RECEITA" : "DESPESA" }, agora);
      const p: any = (await posicaoDaEmpresa(E, { mes, lado }, LADOS, agora)).total;
      const rel: any = await relacaoContasDaEmpresa(E, { mes, filtro: "vencimento", lados: [lado], ocultos: [] } as any, agora);
      const noExtrato = soma(e.visiveis.filter((l) => !l.realizada && l.contaId).map((l) => l.valor));
      conferir(mes, rotulo, certo, {
        [`Contas a ${lado}`]: lista.resumo.VENCIDO.v + lista.resumo.VENCE_HOJE.v + lista.resumo.A_VENCER.v,
        "Posição de contas": p.emAberto, "Relação de contas": Math.abs(rel.total.emAberto) / 100,
        ...(mes === HOJE.slice(0, 7) && { "Painel financeiro": lado === "receber" ? painel.aReceberMes.contas : painel.aPagarMes.valor }),
      });
      const diario = (await fluxoDiarioDaEmpresa(E, { mes }, agora)).totais;
      const realizado = (await extratoDaEmpresa(E, { mes }, agora)).totais;
      const vencidas = soma(e.linhas.filter((l) => !l.movimentaSaldo && l.contaId && !l.realizada && l.tipo === (lado === "receber" ? "ENTRADA" : "SAIDA")).map((l) => l.valor));
      conferir(mes, lado === "receber" ? "A receber pela previsão" : "A pagar pela previsão", projetado, {
        Extrato: noExtrato,
        "Fluxo diário": (lado === "receber" ? diario.recebimentos - realizado.receitasRealizadas.v : diario.pagamentos - realizado.despesasRealizadas.v) + vencidas,
      });
    }
    for (const lado of LADOS) {
      const vencido = await abertoSql[lado](`${lado === "receber" ? "status <> 'PREVISTO' AND " : ""}data_vencimento::date < '${HOJE}'`);
      const p: any = (await posicaoDaEmpresa(E, { lado }, LADOS, agora)).total;
      const lista = await pagina(`contas-${lado}`, { periodo: "todos" });
      conferir("hoje", lado === "receber" ? "Vencido a receber" : "Vencido a pagar", vencido, {
        [`Contas a ${lado}`]: lista.resumo.VENCIDO.v, "Posição de contas": p.vencido, "Painel inicial": inicio[lado].vencidos.valor,
        "Painel financeiro": lado === "receber" ? painel.vencidoReceber.valor : painel.pagasVencidas.valor,
        ...(lado === "receber" && { Inadimplentes: (await inadimplentesDaEmpresa(E, agora)).total }),
      });
    }
  });

  it("o previsto, pela data de previsão (sem ela, a de vencimento), pelo valor da conta", async () => {
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    for (const mes of MESES) {
      const m = (await fluxoMensalDaEmpresa(E, { ano: mes.slice(0, 4) }, agora)).meses[Number(mes.slice(5)) - 1];
      const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0)).toISOString().slice(0, 10);
      const faixa = { periodo: "todos", prevDe: `${mes}-01`, prevAte: ultimo };
      const [cr, cp] = [await pagina("contas-receber", faixa), await pagina("contas-pagar", faixa)];
      // A lista mostra também a conta dada como perda, que não é mais dinheiro esperado
      const perdidas = (await pagina("contas-receber", { ...faixa, card: "PERDA" })).totalFiltrado;
      const receber = await sql(`SELECT sum(valor) v FROM contas_receber WHERE empresa_id = $1 AND excluida_em IS NULL AND status IN ('PREVISTO','A_RECEBER','ATRASADO','RECEBIDO') AND ${doMes("coalesce(previsao_recebimento, data_vencimento)", mes)}`, E);
      const pagar = await sql(`SELECT sum(valor_total) v FROM contas_pagar WHERE empresa_id = $1 AND status <> 'CANCELADO' AND ${doMes("coalesce(previsao_pagamento, data_vencimento)", mes)}`, E);
      conferir(mes, "Recebimentos previstos", receber, { "Fluxo mensal": m.recebimentos.previsto, "Contas a receber (previsão)": cr.totalFiltrado - perdidas });
      conferir(mes, "Pagamentos previstos", pagar, { "Fluxo mensal": m.pagamentos.previsto, "Contas a pagar (previsão)": cp.totalFiltrado });
    }
  });

  it("em aberto, vencido e baixado: a Análise por categorias e por centros iguais à Relação de contas, nas três datas, no centavo", async () => {
    const { analiseCategoriasDaEmpresa } = await import("@/lib/financeiro/analise-categorias-server");
    const { analiseCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const { categoriasMensalDaEmpresa } = await import("@/lib/financeiro/categorias-mensal-server");
    const { lancamentosCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const { parcelasDaRelacao } = await import("@/lib/financeiro/relacao-contas-server");
    const { situacaoTotal, hrefDaCategoria } = await import("@/lib/financeiro/analise-categorias");
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { relatorioMontado } = await import("@/lib/relatorios/montado-server");
    const { modeloPorId } = await import("@/lib/relatorios/modelos");
    const { SITUACOES } = await import("@/lib/financeiro/analise-base");
    const hoje = agora.toISOString().slice(0, 10);
    for (const mes of MESES) for (const base of ["vencimento", "competencia", "baixa"] as const) {
      const onde = `${mes} ${base}`;
      const daRelacao = async (lado: "receber" | "pagar") => {
        const ps = await parcelasDaRelacao(E, { mes, filtro: base, lados: [lado] }, agora);
        const t = (f: (p: (typeof ps)[number]) => number) => ps.reduce((s, p) => s + f(p), 0) / 100;
        return { aberto: t((p) => p.aberto), vencido: t((p) => (p.vencimento && p.vencimento < hoje && !p.previsto ? p.aberto : 0)), baixado: t((p) => p.baixado), perda: t((p) => p.perda) };
      };
      const [cr, cp, cat, cen, lan] = await Promise.all([
        daRelacao("receber"), daRelacao("pagar"), analiseCategoriasDaEmpresa(E, { mes, base }, agora), analiseCentrosDaEmpresa(E, { mes, base }, agora), lancamentosCentrosDaEmpresa(E, { mes, base }, { exportar: true }, agora),
      ]);
      expect(situacaoTotal(cat.receitas), onde).toEqual(cr);
      expect(situacaoTotal(cat.despesas), onde).toEqual(cp);
      const liquido = (k: (typeof SITUACOES)[number]) => r2(cr[k] - cp[k]);
      for (const k of SITUACOES) {
        expect(cen.situacao[k], `${onde} ${k}`).toBe(liquido(k));
        expect(soma(cen.linhas.map((l) => l.situacao[k])), `${onde} ${k}`).toBe(liquido(k));
      }
      // O mesmo total por categoria, por centro, nos lançamentos e no gráfico; as aberturas fecham no de cima
      expect([cen.total.receitas, cen.total.despesas, cen.total.saldo], onde).toEqual([cat.totalReceitas, cat.totalDespesas, cat.resultado]);
      expect([lan.total.receitas, lan.total.despesas], onde).toEqual([cat.totalReceitas, cat.totalDespesas]);
      for (const c of [...cat.receitas, ...cat.despesas]) expect(soma(c.centros.map((x) => x.valor)), `${onde} ${c.nome}`).toBe(c.valor);
      for (const l of cen.linhas) expect(soma(l.categorias.map((c) => c.saldo)), `${onde} ${l.nome}`).toBe(l.saldo);
      for (const [tipo, total] of [["receitas", cat.totalReceitas], ["despesas", cat.totalDespesas]] as const)
        expect((await categoriasMensalDaEmpresa(E, { mes, base, tipo }, agora)).total, `${onde} ${tipo}`).toBe(total);
      // O link de cada categoria abre a lista com o mesmo valor
      for (const [tipo, itens] of [["ENTRADA", cat.receitas], ["SAIDA", cat.despesas]] as const) for (const c of itens) {
        const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0)).toISOString().slice(0, 10);
        const href = hrefDaCategoria(c, tipo, { de: `${mes}-01`, ate: ultimo, base, conta: null });
        if (!href || !c.valor) continue;
        const [caminho, q] = href.split("?"), sp = Object.fromEntries(new URLSearchParams(q));
        if (caminho.endsWith("/extrato")) {
          const e = await extratoDaEmpresa(E, sp, agora);
          expect(tipo === "ENTRADA" ? e.totais.receitasRealizadas.v : e.totais.despesasRealizadas.v, `${onde} ${href}`).toBe(c.valor);
        } else {
          const r = await relatorioMontado(E, modeloPorId(sp.modelo)!, { ...sp, linhas: "lado", colunas: "aberto,vencido,baixado,perda,total" }, { role: "ADMIN", permissoes: permissoesTotais() } as any, agora);
          // O relatório mostra o que é a pagar com o sinal de menos
          const [aberto, vencido, baixado, perda, total] = (r.quadro.total as number[]).map((v) => (tipo === "SAIDA" ? 0 - v : v));
          expect({ aberto, vencido, baixado, perda }, `${onde} ${href}`).toEqual(c.situacao);
          expect(total, `${onde} ${href}`).toBe(c.valor);
        }
      }
      if (base === "vencimento") expect([cat.totalReceitas, cat.totalDespesas], onde).toEqual([cr, cp].map((x) => r2(x.aberto + x.baixado + x.perda)));
    }
  });

  it("a competência: vendas, encargos na data da baixa, perda na data da marcação e o resultado da DRE", async () => {
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const { analiseCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
    const linhas: any[] = (await dreDaEmpresa(E, "competencia", { ano: "2026" }, agora)).linhas;
    const dre = (id: string, i: number) => (linhas.find((l) => (l.secao?.id ?? l.id) === id).secao ?? linhas.find((l) => l.id === id)).valores[i];
    const vendas = await dadosFaturamento(E, agora);
    const { relacaoVendasDaEmpresa, vendasClientesDaEmpresa, vendasVendedoresDaEmpresa, itensVendidosDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const { retencoesDoPeriodo } = await import("@/lib/financeiro/relatorio-retencoes-server");
    for (const mes of MESES.filter((m) => m < "2027")) {
      const i = Number(mes.slice(5)) - 1;
      // O lançamento parcelado conta uma vez, no mês dele, pela soma das parcelas que valem; a renegociação não é venda
      const quando = "coalesce(c.data_competencia, CASE WHEN c.ref_ano IS NOT NULL AND c.ref_mes IS NOT NULL THEN make_date(c.ref_ano, c.ref_mes, 1) END, c.data_vencimento, c.criado_em)";
      const vendido = await sql(`SELECT sum(c.valor - coalesce((SELECT sum(x.valor) FROM contas_receber x WHERE x.lancamento_id = c.id AND x.status = 'CANCELADO'), 0)) v
        FROM contas_receber c WHERE c.empresa_id = $1 AND c.excluida_em IS NULL AND c.status <> 'CANCELADO' AND c.lancamento_id IS NULL AND ${doMes(quando, mes)}
          AND NOT EXISTS (SELECT 1 FROM contas_receber o WHERE o.renegociada_em_id = c.id)`, E);
      // A cobrança renegociada: na competência, o saldo sai do mês da venda e entra no da renegociação
      const saiu = await sql(`SELECT sum(o.valor - o.valor_recebido) v FROM contas_receber o JOIN contas_receber c ON c.id = coalesce(o.lancamento_id, o.id)
        WHERE o.empresa_id = $1 AND o.competencia_renegociacao IS NOT NULL AND ${doMes(quando, mes)}`, E);
      const entrou = await sql(`SELECT sum(valor - valor_recebido) v FROM contas_receber WHERE empresa_id = $1 AND competencia_renegociacao IS NOT NULL AND ${doMes("competencia_renegociacao", mes)}`, E);
      const receitas = r2(vendido - saiu + entrou);
      if (mes === "2026-10") expect(saiu).toBe(800);
      if (mes === "2026-11") expect([saiu, entrou]).toEqual([0, 0]); // mês fechado
      if (mes === "2026-12") expect(entrou).toBe(800);
      // O juros e o desconto do pagamento já mudaram o total da conta: voltam para o valor do lançamento
      const despesas = await sql(`SELECT sum(c.valor_total - coalesce((SELECT sum(coalesce(p.juros_multa, 0) - p.desconto) FROM pagamentos_conta_pagar p WHERE p.conta_pagar_id = c.id AND p.estornado_em IS NULL), 0)) v
        FROM contas_pagar c LEFT JOIN contas_pagar l ON l.id = c.lancamento_id
        WHERE c.empresa_id = $1 AND c.status <> 'CANCELADO' AND ${doMes("coalesce(l.data_competencia, c.data_competencia, c.data_vencimento)", mes)}`, E);
      const encargos = await sql(`SELECT coalesce((SELECT sum(r.juros_multa - r.desconto - r.tarifa) FROM conta_receber_recebimentos r WHERE r.empresa_id = $1 AND r.estornado_em IS NULL AND ${doMes("r.data", mes)}), 0)
        - coalesce((SELECT sum(coalesce(p.juros_multa, 0) - p.desconto) FROM pagamentos_conta_pagar p JOIN contas_pagar c ON c.id = p.conta_pagar_id WHERE c.empresa_id = $1 AND p.estornado_em IS NULL AND ${doMes("p.data_pagamento", mes)}), 0) v`, E);
      const perda = await sql(`SELECT sum(valor_perda) v FROM contas_receber WHERE empresa_id = $1 AND excluida_em IS NULL AND status = 'PERDA' AND ${doMes("(perda_em AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')", mes)}`, E);
      // A renegociação da R9 (dezembro): 40,00 de juros e 16,00 de multa
      const renegociacao = mes === "2026-12" ? 56 : 0;
      const c = await competenciaDaEmpresa(E, { mes }, agora);
      const lancado = (tipo: string) => soma(c.visiveis.filter((l) => !l.encargo && l.tipo === tipo).map((l) => l.valor));
      // O gráfico e os relatórios de vendas mostram o bruto da nota: o imposto retido na fonte volta para o valor da venda
      const retido = soma((await retencoesDoPeriodo(E, { de: `${mes}-01`, ate: `${mes}-${new Date(Date.UTC(2026, i + 1, 0)).getUTCDate()}` }, agora)).map((x) => x.total));
      if (mes === "2026-11") expect(retido).toBe(650);
      if (mes === "2026-12") expect(vendido).toBe(43487.02); // sem os 300,00 da parcela cancelada
      const relacao = await relacaoVendasDaEmpresa(E, { mes }, { exportar: true }, agora);
      const porItem = await itensVendidosDaEmpresa(E, { mes, tipo: "servico" }, agora);
      conferir(mes, "Vendas do mês, com o imposto retido", r2(vendido + retido), {
        "Gráfico de vendas do painel": vendas.meses[i].valor,
        "Relação de vendas": relacao.total.valor, "Relação de vendas, linha a linha": soma(relacao.linhas.map((l) => l.valor)),
        "Vendas por cliente": (await vendasClientesDaEmpresa(E, { mes }, agora)).maiores!.total.valor,
        "Vendas por vendedor": (await vendasVendedoresDaEmpresa(E, { mes }, agora)).total.valor, "Serviços prestados": porItem.vendido,
      });
      conferir(mes, "Receitas na competência", receitas, { Competência: lancado("ENTRADA") });
      conferir(mes, "Perdas do mês", perda, { "DRE (Outras despesas)": -soma((linhas.find((l) => l.secao?.id === "OUTRAS_DESPESAS")?.secao.grupos ?? []).filter((g: any) => g.id.endsWith("perdas-receber")).map((g: any) => g.valores[i])) });
      conferir(mes, "Despesas do mês", despesas, { Competência: lancado("SAIDA") });
      const resultado = r2(receitas - despesas + encargos + renegociacao);
      conferir(mes, "Resultado antes das perdas", resultado, { Competência: c.totais.receitas.v + c.totais.despesas.v });
      const ano = await analiseCentrosDaEmpresa(E, { mes }, agora);
      const centros: any = await dreCentrosDaEmpresa(E, { mes }, agora);
      const doCentro = centros.linhas.find((l: any) => (l.secao?.id ?? l.id) === "RESULTADO_LIQUIDO");
      conferir(mes, "Resultado do mês", r2(resultado - perda), {
        DRE: dre("RESULTADO_LIQUIDO", i), "Análise de centros de custo": ano.total.saldo, "DRE por centro de custo": (doCentro.secao ?? doCentro).valores.at(-1),
      });
    }
  });

  it("o saldo de hoje e o do fim de cada mês", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { dadosSaldo } = await import("@/lib/dashboard/visao-geral-server");
    // O que não tem conta financeira conta desde a data de saldo inicial mais antiga (01/10): antes, já está nos saldos
    const ate = async (fim: string) => sql(`SELECT
        coalesce((SELECT sum(saldo_inicial) FROM contas_bancarias WHERE empresa_id = $1 AND tipo <> 'CARTAO_CREDITO' AND (saldo_inicial_em IS NULL OR saldo_inicial_em::date <= '${fim}')), 0)
        + coalesce((SELECT sum(r.valor + r.juros_multa - r.desconto - r.tarifa) FROM conta_receber_recebimentos r WHERE r.empresa_id = $1 AND r.estornado_em IS NULL AND r.data::date <= '${fim}'), 0)
        - coalesce((SELECT sum(p.valor) FROM pagamentos_conta_pagar p JOIN contas_pagar c ON c.id = p.conta_pagar_id WHERE c.empresa_id = $1 AND p.estornado_em IS NULL AND p.data_pagamento::date <= '${fim}'
          AND (p.conta_bancaria_id IS NOT NULL OR p.data_pagamento >= '2026-10-01')), 0) v`, E);
    const mensal = (await fluxoMensalDaEmpresa(E, { ano: "2026" }, agora)).meses;
    for (const [mes, fim] of [["2026-10", "2026-10-31"], ["2026-11", "2026-11-30"]] as const)
      conferir(mes, "Saldo no fim do mês", await ate(fim), {
        "Fluxo mensal": mensal[Number(mes.slice(5)) - 1].saldoFinal.realizado, Extrato: (await extratoDaEmpresa(E, { mes }, agora)).saldoFinal, "Fluxo diário": (await fluxoDiarioDaEmpresa(E, { mes }, agora)).saldoFinal,
      });
    conferir("hoje", "Saldo das contas", await ate(HOJE), { "Painel inicial": (await dadosSaldo(E, agora)).total, "Fluxo mensal": mensal[11].saldoFinal.realizado });
  });

  it("margem da OS, da obra e do contrato, comissão, folha e estoque", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    const { sincronizarComissoes, relatorioDeComissoes, movimentosAbertos } = await import("@/lib/comissoes/servidor");
    const { fecharMes, folhaAtual, evolucao } = await import("@/lib/folha/server");
    const { conferirSaldos, listarEstoque } = await import("@/lib/estoque/servidor");
    const { movimentacoesDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    // OS 1: 999,99 de venda; gás 4 × 50 + 2 × 54,5455 (o custo médio depois da compra a 60) = 309,09; 2h30 a 20,00; 85,40 de campo
    const linha = async (visao: string, comeca: string) => (await margemDaEmpresa(E, { mes: "2026-11", visao }, agora)).linhas.find((l) => l.rotulo.startsWith(comeca))!;
    const os = await linha("os", "OS-0001"), obra = await linha("obra", "OBR-001");
    const real: any = (await custoRealDasObras(E, ["op-obra"], false)).get("op-obra");
    conferir("2026-11", "Lucro da OS e da obra", 555.5, { "Margem da OS": os.lucro, "Margem da obra": obra.lucro, "Ficha da obra": 999.99 - real.total });
    // Contrato, de novembro a janeiro: 1.234,56 e, reajustado, 1.302,46
    for (const [mes, v] of [["2026-11", 1234.56], ["2026-12", 1302.46]] as const) conferir(mes, "Receita do contrato reajustado", v, {
      "Margem do contrato": (await margemDaEmpresa(E, { mes, visao: "contrato" }, agora)).linhas.find((l) => l.rotulo.startsWith("CT-0001"))!.receita,
      Competência: soma((await (await import("@/lib/financeiro/competencia-server")).competenciaDaEmpresa(E, { mes }, agora)).visiveis.filter((l) => l.numero?.startsWith("CR-CT-")).map((l) => l.valor)),
    });
    // 5% de 999,99 = 50,00, conforme o cliente paga: 333,33 em novembro e o resto em dezembro
    await sincronizarComissoes(E, {}, agora);
    for (const [mes, v, aberto] of [["2026-11", 16.67, 16.67], ["2026-12", 33.33, 50]] as const) conferir(mes, "Comissão liberada", v, {
      "Relatório de comissões": (await relatorioDeComissoes(E, mes, "RECEBIMENTO")).total,
      "Fechamento do mês": soma((await movimentosAbertos(E, mes)).map((m) => m.valor)) - r2(aberto - v),
    });
    // Folha do PJ de 4.400,00; os colaboradores da demonstração, pelo cadastro
    const folha = soma((await folhaAtual(E, "2026-12")).linhas.map((l) => l.custo.total));
    expect((await folhaAtual(E, "2026-12")).linhas.find((l) => l.id === "op-tecnico")!.custo.total).toBe(4400);
    const fechado = await fecharMes(E, "2026-12", "Gestora");
    conferir("2026-12", "Custo da folha", folha, {
      "Mês fechado": fechado.total, "Evolução da folha": Number((await evolucao(E, "2026-12", 1))[0].total),
      Colaboradores: await sql(`SELECT sum(custo_total) v FROM folha_snapshots WHERE empresa_id = $1 AND competencia = '2026-12'`, E),
    });
    // Estoque: o saldo é o razão; o gás tem 10 a 50 e, depois de sair 4, 5 a 60: (6 × 50 + 5 × 60) ÷ 11 = 54,5455
    expect(await conferirSaldos(E)).toEqual([]);
    const lista = await listarEstoque(E, { busca: "R410A", porPagina: "100" }, { comCusto: true });
    expect(lista.itens.find((i) => i.id === "op-gas")).toMatchObject({ saldo: 8, custoMedio: 54.5455 });
    const mov: any = await movimentacoesDaEmpresa(E, { mes: "2026-11" }, { comCusto: true, exportar: true }, agora);
    // 4 + 2 + 1 un, pelo custo médio da hora: 4 × 50 + 2 × 54,5455 + 1 × 54,5455, igual na margem e nas movimentações
    const saida = mov.linhas.filter((l: any) => l.produtoId === "op-gas" && l.tipo === "SAIDA").map((l: any) => Math.abs(l.quantidade));
    expect(soma(saida)).toBe(7);
    conferir("2026-11", "Material das OS", 363.64, {
      "Margem da OS": os.material + (await linha("os", "OS-0002")).material,
      "Movimentações": soma(mov.linhas.filter((l: any) => l.produtoId === "op-gas" && l.tipo === "SAIDA").map((l: any) => l.valor)),
    });
  });

  /** A planilha (CSV com ";"): as linhas e a soma de uma coluna */
  const planilha = async (r: Response) => {
    const [cab, ...corpo] = (await r.text()).replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean)
      .map((l) => [...l.matchAll(/(?:^|;)(?:"((?:[^"]|"")*)"|([^;]*))/g)].map((m) => (m[1] ?? m[2] ?? "").replace(/""/g, '"')));
    const coluna = (n: string) => { const i = cab.indexOf(n); expect(i, `coluna ${n}`).toBeGreaterThanOrEqual(0); return corpo.map((l) => l[i]); };
    return { linhas: corpo.length, coluna, soma: (n: string) => soma(coluna(n).map((v) => Number(v.replace(/\./g, "").replace(",", ".")))) };
  };

  it("lista, total do filtro e planilha: o mesmo valor em cada filtro de Contas a receber, Contas a pagar e Orçamentos", async () => {
    const { NextRequest } = await import("next/server");
    const rotas = { receber: await import("@/app/api/contas-receber/exportar/route"), pagar: await import("@/app/api/contas-pagar/exportar/route") };
    const renegociadas = await prisma.contaReceber.findMany({ where: { empresaId: E, status: "RENEGOCIADO" }, select: { numero: true } });
    expect(renegociadas.length).toBeGreaterThan(0);
    let comDinheiro = 0;
    for (const lado of LADOS) {
      const busca = lado === "receber" ? "q" : "fornecedor";
      const filtros: Record<string, string>[] = [
        ...MESES.map((mes) => ({ mes })), { mes: "2026-10", cancelados: "1" }, { ordem: "situacao" }, { valorMin: "100", valorMax: "900" },
        ...["VENCIDO", "VENCE_HOJE", "A_VENCER", lado === "receber" ? "RECEBIDO" : "PAGO", "TOTAL"].map((card) => ({ card })),
        // A conta com rateio entra só com a parte filtrada
        ...["manutencao", "escritorio"].map((c) => ({ categoria: `${E}-${c}` })), ...["campo", "sede"].map((c) => ({ centro: `${E}-${c}` })),
        { [busca]: "FICTICIO" }, // a pesquisa sem acento
      ].map((f) => ("mes" in f ? f : { periodo: "todos", ...f }) as Record<string, string>);
      for (const f of filtros) {
        const quando = `Contas a ${lado} com ${JSON.stringify(f)}`;
        const tela = await pagina(`contas-${lado}`, f);
        const p = await planilha(await rotas[lado].GET(new NextRequest(`http://x/api?${new URLSearchParams(f)}`)));
        // Da renegociada, o total conta só o que já tinha entrado: o resto está nas contas novas
        const numeros = p.coluna("Número"), valores = p.coluna("Valor"), baixados = p.coluna(lado === "receber" ? "Recebido" : "Pago");
        const n = (v: string) => Number(v.replace(/\./g, "").replace(",", "."));
        const total = soma(numeros.map((x, i) => n(lado === "receber" && renegociadas.some((r: any) => r.numero === x) ? baixados[i] : valores[i])));
        expect.soft([p.linhas, total], quando).toEqual([tela.total, r2(tela.totalFiltrado)]);
        if (lado === "receber") expect.soft(p.soma("Em aberto"), `em aberto, ${quando}`).toBe(r2(tela.abertoFiltrado));
        if (total) comDinheiro++;
      }
    }
    expect(comDinheiro).toBeGreaterThan(20);
    // Orçamentos: os quadros são os da planilha de cada um
    const { situacaoOrcamentosDaEmpresa } = await import("@/lib/financeiro/situacao-orcamentos-server");
    const rota = await import("@/app/api/orcamentos/exportar/route");
    const quadro = async (f: Record<string, string>) => (await planilha(await rota.GET(new NextRequest(`http://x/api?${new URLSearchParams({ periodo: "todos", ...f })}`)))).soma("Total");
    const orcado = await sql(`SELECT sum(total_geral) v FROM orcamentos WHERE empresa_id = $1`, E);
    const partes = [await quadro({ card: "PREVISTO" }), await quadro({ card: "APROVADO" }), await quadro({ card: "CANCELADO" })];
    expect(partes.every((v) => v > 0)).toBe(true);
    conferir("todos", "Orçamentos", orcado, { "Planilha de orçamentos": await quadro({}), "Quadros da lista": soma(partes), "Situação dos orçamentos": (await situacaoOrcamentosDaEmpresa(E, sessao.atual.user, { periodo: "todos" }, agora)).total.valor });
  });

  it("estoque: o total é o das linhas, e a planilha tem o saldo da lista", async () => {
    const { listarEstoque } = await import("@/lib/estoque/servidor");
    const { carregarExportacao } = await import("@/lib/importacao/servidor");
    const lista = await listarEstoque(E, {}, { comCusto: true });
    const todos = (await listarEstoque(E, {}, { comCusto: true, todos: true })).itens;
    expect(lista.total).toBe(todos.length);
    const saldo = await sql(`SELECT sum(saldo) v FROM produtos WHERE empresa_id = $1 AND ativo AND controla_estoque`, E);
    const arquivo: any[] = await carregarExportacao("estoque", E, { verCusto: true });
    conferir("hoje", "Quantidade em estoque", saldo, { "Total da lista": lista.totais.disponivel, "Linhas da lista": soma(todos.map((i) => i.saldo)), Planilha: soma(arquivo.map((p) => p.saldo)) });
    conferir("hoje", "Custo do estoque", soma(todos.map((i) => i.custoTotal)), { "Total da lista": lista.totais.custo! });
  });

  it("portal do cliente: o em aberto é o da Posição de contas", async () => {
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const linhas = (await posicaoDaEmpresa(E, { lado: "receber" }, LADOS, agora)).linhas;
    const { default: Pagina } = await import("@/app/(portal)/portal/(protegido)/financeiro/page");
    for (const id of [cliente, `${E}-mercado`]) {
      sessao.portal = { user: { id: "ct", name: "Contato", email: "c@ficticio.test", clienteId: id, clienteNome: "Cliente", empresaId: E, papelPortal: "ADMINISTRADOR",
        permissoes: { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true } } };
      const html = renderToStaticMarkup(await Pagina());
      const total = Number(/data-total-aberto[^>]*>R\$\s*([\d.,]+)/.exec(html)![1].replace(/\./g, "").replace(",", "."));
      const nome = (await prisma.cliente.findUnique({ where: { id }, select: { nome: true } })).nome;
      const certo = await sql(`SELECT sum(valor - valor_recebido) v FROM contas_receber WHERE empresa_id = $1 AND cliente_id = '${id}' AND excluida_em IS NULL AND status IN ('A_RECEBER','ATRASADO')`, E);
      conferir("hoje", `Em aberto de ${nome}`, certo, { "Portal do cliente": total, "Posição de contas": linhas.find((l) => l.chave === id)!.emAberto });
    }
  });

  // Por último: gera a fatura de verdade
  it("Faturar o mês: o total marcado é o da fatura, da conta e da venda, e não cobra de novo", async () => {
    const { aFaturarDoMes, gerarFaturasDoMes } = await import("@/lib/faturamento/faturar-mes-server");
    const { chavesValidas, marcacaoInicial, totaisDeTudo, totaisGerais } = await import("@/lib/faturamento/faturar-mes");
    const { vendasNoPeriodo } = await import("@/lib/financeiro/vendas-periodo-server");
    const { lerPeriodo } = await import("@/lib/periodo");
    const comp = { ano: 2026, mes: 12 };
    // O contrato da demonstração já estava no Frivo em dezembro (o cadastro sai do relógio de verdade)
    await prisma.contrato.updateMany({ where: { empresaId: E }, data: { criadoEm: new Date("2026-01-01T12:00:00Z") } });
    const antes = await vendasNoPeriodo(E, lerPeriodo({ mes: "2026-12" }, agora));
    const d = await aFaturarDoMes(E, comp), marcadas = marcacaoInicial(d);
    const r = await gerarFaturasDoMes({ empresaId: E, usuarioId: U, competencia: comp, selecao: d.clientes.map((c) => ({ clienteId: c.id, chaves: chavesValidas(c, marcadas) })), podeEmitirNota: false });
    const ids = r.faturas.map((f) => `'${f.id}'`).join(",");
    expect(r.fora).toEqual([]);
    // O contrato com o reajuste do aniversário: 1.234,56 + 5,5%
    conferir("2026-12", "Faturar o mês", 1302.46, {
      "Total da tela": totaisDeTudo(d).liquido, "Total marcado": totaisGerais(d, marcadas).liquido, "Resumo da geração": r.total,
      Fatura: await sql(`SELECT sum(valor_liquido) v FROM medicoes WHERE id IN (${ids})`), "Conta a receber": await sql(`SELECT sum(valor) v FROM contas_receber WHERE medicao_id IN (${ids})`),
    });
    // A mensalidade já era venda de dezembro: a fatura usa a conta dela, sem somar outra
    expect(await vendasNoPeriodo(E, lerPeriodo({ mes: "2026-12" }, agora))).toBe(antes);
    expect(totaisDeTudo(await aFaturarDoMes(E, comp))).toMatchObject({ itens: 0, liquido: 0 });
  });
});

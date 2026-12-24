/**
 * Vendas por cliente e por vendedor no servidor (regras em vendas-relatorios.ts). As vendas são as contas a receber da
 * empresa pela competência, com o mesmo filtro da Visão de competência (competencia-server.ts) e as retenções na fonte
 * somadas de volta (retencoesDoPeriodo, como a Margem). O vendedor: o da fatura, o do orçamento, o do contrato.
 * Sem período na URL, o ano de hoje. Permissão do Contas a receber.
 */
import { precosDoOrcamento } from "@/lib/financeiro/desconto-itens";
import { precosDasFaturas } from "@/lib/financeiro/desconto-itens-server";
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import { ondeCompetenciaDaReceita, type Db } from "@/lib/financeiro/movimentos-server";
import { retencoesDoPeriodo } from "@/lib/financeiro/relatorio-retencoes-server";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { recebidoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { rotuloNumero } from "@/lib/financeiro/margem";
import { chaveDiaCivil } from "@/lib/fuso";
import {
  itensVendidos, relacaoVendas, repartir, situacaoDaUrl, tipoItemDaUrl, type ItemBruto, type ValoresSituacao,
} from "@/lib/financeiro/vendas-detalhe";
import { detalhesDasVendas } from "@/lib/financeiro/vendas-notas-server";
import { lerPaginacao, paginaValida } from "@/lib/listagem";
import {
  clientesSemComprar, faixaSemComprarDaUrl, vendasPorCliente, vendasPorVendedor, visaoClientesDaUrl, type Venda,
} from "@/lib/financeiro/vendas-relatorios";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { totalDaConta } from "@/lib/arredondar";

type Sp = Record<string, string | undefined>;
const nomeCliente = nomeDoCliente;
const cent = (v: number) => Math.round(v * 100);
/** Todo o histórico, para a última compra de cada cliente */
const DESDE_SEMPRE = "2000-01-01";

/** Sem nada na URL, o ano de hoje (como a Margem) */
function periodoDoAno(sp: Sp, agora: Date) {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  return lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
}

const SITUACAO_DA_CONTA = {
  id: true, valor: true, valorRecebido: true, valorPerda: true, status: true, dataVencimento: true, renegociadaEmId: true,
  recebimentos: { where: { estornadoEm: null }, select: { valor: true, jurosMulta: true, desconto: true, tarifa: true } },
} as const;
type ContaSituacao = {
  id: string; valor: unknown; valorRecebido: unknown; valorPerda: unknown; status: string; dataVencimento: Date | null; renegociadaEmId: string | null;
  recebimentos: { valor: unknown; jurosMulta: unknown; desconto: unknown; tarifa: unknown }[];
};

/** O recebido, o em aberto, o vencido e a perda de uma conta (centavos; as mesmas regras da Relação de contas) */
function situacaoDaConta(c: ContaSituacao, hoje: string) {
  const recebido = c.recebimentos.length ? c.recebimentos.reduce((s, r) => s + cent(dinheiroDoRecebimento(r)), 0) : cent(recebidoDaConta(c));
  const aberto = cent(saldoDaConta(c));
  const venc = c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null;
  const atrasada = !!venc && venc < hoje && aberto > 0;
  return {
    recebido, aberto, vencido: atrasada ? aberto : 0, perda: c.status === "PERDA" ? cent(Number(c.valorPerda ?? 0)) : 0,
    // A previsão de contrato ainda não é cobrança: não entra na média de dias em atraso
    diasAtraso: atrasada && c.status !== "PREVISTO" ? diasEntre(venc, hoje) : 0, parcelasAtraso: atrasada && c.status !== "PREVISTO" ? 1 : 0,
  };
}
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
type Situacao = ReturnType<typeof situacaoDaConta>;
const SITUACAO_CENTAVOS_ZERO: Situacao = { recebido: 0, aberto: 0, vencido: 0, perda: 0, diasAtraso: 0, parcelasAtraso: 0 };

/**
 * A situação de cada venda: a conta; a parcelada, as parcelas; a renegociada, a conta nova (e as parcelas dela). As
 * canceladas e excluídas não contam.
 */
async function situacoes(empresaId: string, contas: ContaSituacao[], hoje: string, db: Db): Promise<Map<string, ValoresSituacao>> {
  const VALENDO = { empresaId, excluidaEm: null, status: { not: "CANCELADO" as const } };
  const renegIds = contas.filter((c) => c.status === "RENEGOCIADO" && c.renegociadaEmId).map((c) => c.renegociadaEmId!);
  const novas = renegIds.length ? await db.contaReceber.findMany({ where: { ...VALENDO, id: { in: renegIds } }, select: SITUACAO_DA_CONTA }) : [];
  const novaPorId = new Map(novas.map((n) => [n.id, n]));
  const lancamentos = [...contas, ...novas].filter((c) => c.status === "PARCELADO").map((c) => c.id);
  const parcelas = lancamentos.length
    ? await db.contaReceber.findMany({ where: { ...VALENDO, lancamentoId: { in: lancamentos } }, select: { ...SITUACAO_DA_CONTA, lancamentoId: true } })
    : [];
  const porLancamento = new Map<string, ContaSituacao[]>();
  for (const p of parcelas) porLancamento.set(p.lancamentoId!, [...(porLancamento.get(p.lancamentoId!) ?? []), p]);
  const partes = (c: ContaSituacao): ContaSituacao[] => (c.status === "PARCELADO" ? porLancamento.get(c.id) ?? [] : [c]);

  const somaDe = (lista: ContaSituacao[]) => {
    const t = { ...SITUACAO_CENTAVOS_ZERO };
    for (const x of lista) { const v = situacaoDaConta(x, hoje); for (const k of Object.keys(t) as (keyof Situacao)[]) t[k] += v[k]; }
    return t;
  };
  // A conta nova de uma renegociação que juntou várias se reparte entre elas pelo valor de cada uma
  const antigas = new Map<string, ContaSituacao[]>();
  for (const c of contas) if (c.status === "RENEGOCIADO" && c.renegociadaEmId && novaPorId.has(c.renegociadaEmId)) antigas.set(c.renegociadaEmId, [...(antigas.get(c.renegociadaEmId) ?? []), c]);
  const parteDaNova = new Map<string, Situacao>();
  for (const [novaId, olds] of antigas) {
    const t = somaDe(partes(novaPorId.get(novaId)!));
    const pesos = olds.map((o) => cent(Number(o.valor)));
    const [r, a, ve, pe] = [t.recebido, t.aberto, t.vencido, t.perda].map((x) => repartir(x, pesos));
    // O atraso não se divide em dinheiro: fica na primeira, para a parcela contar uma vez na média
    olds.forEach((o, i) => parteDaNova.set(o.id, { recebido: r[i], aberto: a[i], vencido: ve[i], perda: pe[i], diasAtraso: i ? 0 : t.diasAtraso, parcelasAtraso: i ? 0 : t.parcelasAtraso }));
  }

  const saida = new Map<string, ValoresSituacao>();
  for (const c of contas) {
    // A renegociada: o que entrou nela antes da renegociação, mais a parte dela na conta nova
    const t = somaDe(partes(c));
    const n = parteDaNova.get(c.id);
    if (n) for (const k of Object.keys(t) as (keyof Situacao)[]) t[k] += n[k];
    saida.set(c.id, {
      recebido: t.recebido / 100, aberto: t.aberto / 100, vencido: t.vencido / 100, perda: t.perda / 100,
      ...(t.parcelasAtraso && { diasAtraso: t.diasAtraso, parcelasAtraso: t.parcelasAtraso }),
    });
  }
  return saida;
}

/** A origem da venda como a pessoa lê */
function origemDaVenda(c: { medicao: { numero: string } | null; orcamento: { codigo: string } | null; contrato: { numero: string } | null; projetoId: string | null }) {
  if (c.medicao) return rotuloNumero("Fatura", c.medicao.numero);
  if (c.orcamento) return rotuloNumero("Orçamento", c.orcamento.codigo);
  if (c.contrato) return rotuloNumero("Contrato", c.contrato.numero);
  if (c.projetoId) return "Obra";
  return "Lançamento";
}

/**
 * O valor do lançamento parcelado: a soma das parcelas que valem, como na Competência, na DRE e no Gráfico de vendas
 * (vendas-periodo-server). A parcela cancelada leva a parte dela da venda; o lançamento guarda o valor de origem.
 */
async function valorDosParcelados(empresaId: string, contas: readonly { id: string; status: string }[], db: Db): Promise<Map<string, number>> {
  const ids = contas.filter((c) => c.status === "PARCELADO").map((c) => c.id);
  if (!ids.length) return new Map();
  const somas = await db.contaReceber.groupBy({
    by: ["lancamentoId"], where: { empresaId, lancamentoId: { in: ids }, excluidaEm: null, status: { not: "CANCELADO" } }, _sum: { valor: true },
  });
  const porLancamento = new Map(somas.map((s) => [s.lancamentoId!, cent(Number(s._sum.valor ?? 0))]));
  return new Map(ids.map((id) => [id, porLancamento.get(id) ?? 0]));
}

/**
 * As vendas com competência entre `de` e `ate` (o filtro largo no banco; o dia exato, pela regra da competência).
 * `comSituacao`: com o recebido, o em aberto e o vencido de cada uma (a lista de "sem comprar" não precisa).
 */
export async function vendasDaEmpresa(
  empresaId: string, dias: { de: string; ate: string }, agora: Date = new Date(), db: Db = prisma, o: { comSituacao?: boolean } = { comSituacao: true },
): Promise<Venda[]> {
  const periodo = lerPeriodo(dias, agora);
  const [contas, retencoes] = await Promise.all([
    db.contaReceber.findMany({
      where: {
        empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
        AND: [NAO_E_RENEGOCIACAO, ondeCompetenciaDaReceita(periodo)],
      },
      select: {
        ...SITUACAO_DA_CONTA, dataCompetencia: true, criadoEm: true, refAno: true, refMes: true, clienteId: true, descricao: true, projetoId: true,
        cliente: { select: { nome: true, nomeFantasia: true } },
        medicao: { select: { numero: true, vendedor: { select: { id: true, nome: true } }, contrato: { select: { vendedor: { select: { id: true, nome: true } } } } } },
        orcamento: { select: { codigo: true, vendedor: { select: { id: true, nome: true } } } },
        contrato: { select: { numero: true, vendedor: { select: { id: true, nome: true } } } },
      },
    }),
    retencoesDoPeriodo(empresaId, dias, agora, db),
  ]);
  const retido = new Map<string, number>();
  for (const r of retencoes) retido.set(r.contaId, (retido.get(r.contaId) ?? 0) + cent(r.total));
  const doDia = contas.filter((c) => { const dia = diaDaReceita(c); return dia >= dias.de && dia <= dias.ate; });
  const parcelados = await valorDosParcelados(empresaId, doDia, db);
  // Com todas as parcelas canceladas, não sobra venda
  const noPeriodo = doDia.filter((c) => parcelados.get(c.id) !== 0);
  const sit = o.comSituacao ? await situacoes(empresaId, noPeriodo, hojeBR(agora), db) : null;
  return noPeriodo.map((c) => {
    const vendedor = c.medicao?.vendedor ?? c.orcamento?.vendedor ?? c.contrato?.vendedor ?? c.medicao?.contrato?.vendedor ?? null;
    return {
      contaId: c.id, clienteId: c.clienteId ?? "", cliente: nomeCliente(c.cliente), dia: diaDaReceita(c),
      valor: ((parcelados.get(c.id) ?? cent(Number(c.valor))) + (retido.get(c.id) ?? 0)) / 100,
      vendedorId: vendedor?.id ?? null, vendedor: vendedor?.nome ?? null,
      descricao: c.descricao, origem: origemDaVenda(c), href: hrefContaReceber(c.id),
      ...(sit ? { situacao: sit.get(c.id) } : {}),
    };
  });
}

/** Os dias do período para a busca (o "Todo o período" vai de sempre até o fim do ano que vem) */
export function diasDaBusca(dias: { de: string | null; ate: string | null } | null, agora: Date) {
  return { de: dias?.de ?? DESDE_SEMPRE, ate: dias?.ate ?? `${Number(hojeBR(agora).slice(0, 4)) + 1}-12-31` };
}

export async function vendasClientesDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const visao = visaoClientesDaUrl(sp.visao);
  const periodo = periodoDoAno(sp, agora);
  if (visao === "maiores") {
    const vendas = await vendasDaEmpresa(empresaId, diasDaBusca(periodo.dias, agora), agora, db);
    return { visao, periodo: periodoTela(periodo), maiores: vendasPorCliente(vendas, periodo.dias), semComprar: null, minimo: null };
  }
  const hoje = hojeBR(agora);
  const minimo = faixaSemComprarDaUrl(sp.sem);
  const [vendas, clientes] = await Promise.all([
    vendasDaEmpresa(empresaId, { de: DESDE_SEMPRE, ate: hoje }, agora, db, { comSituacao: false }),
    db.cliente.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, nomeFantasia: true } }),
  ]);
  const todas = clientesSemComprar(vendas, clientes.map((c) => ({ id: c.id, nome: nomeCliente(c) })), hoje);
  const semComprar = minimo ? todas.filter((l) => l.dias == null || l.dias > minimo) : todas;
  const resumo = {
    ativos: todas.length,
    nunca: todas.filter((l) => l.dias == null).length,
    mais90: todas.filter((l) => l.dias != null && l.dias > 90).length,
    ate30: todas.filter((l) => l.dias != null && l.dias <= 30).length,
  };
  return { visao, periodo: periodoTela(periodo), maiores: null, semComprar: { linhas: semComprar, resumo }, minimo };
}

export async function vendasVendedoresDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const periodo = periodoDoAno(sp, agora);
  const vendas = await vendasDaEmpresa(empresaId, diasDaBusca(periodo.dias, agora), agora, db);
  return { periodo: periodoTela(periodo), ...vendasPorVendedor(vendas, periodo.dias) };
}

/* ── Relação de vendas, Serviços prestados e Produtos vendidos (vendas-detalhe.ts) ── */

/** Os dias do período; no "Todo o período", da primeira à última venda */
function diasDoRelatorio(dias: { de: string | null; ate: string | null } | null, vendas: readonly Venda[], hoje: string) {
  const ordenados = vendas.map((v) => v.dia).sort();
  return { de: dias?.de ?? ordenados[0] ?? hoje, ate: dias?.ate ?? ordenados[ordenados.length - 1] ?? hoje };
}

export async function relacaoVendasDaEmpresa(empresaId: string, sp: Sp, o: { exportar?: boolean } = {}, agora: Date = new Date(), db: Db = prisma) {
  const periodo = periodoDoAno(sp, agora);
  const vendas = await vendasDaEmpresa(empresaId, diasDaBusca(periodo.dias, agora), agora, db);
  const dias = diasDoRelatorio(periodo.dias, vendas, hojeBR(agora));
  const vendedores = [...new Map(vendas.filter((v) => v.vendedorId && v.dia >= dias.de && v.dia <= dias.ate).map((v) => [v.vendedorId!, v.vendedor ?? "Vendedor"])).entries()]
    .map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const pedido = sp.vendedor ?? null;
  const vendedor = pedido === "sem" || vendedores.some((v) => v.id === pedido) ? pedido : null;
  const situacao = situacaoDaUrl(sp.situacao);
  const r = relacaoVendas(vendas, dias, { situacao, vendedor }, await detalhesDasVendas(empresaId, vendas.filter((v) => v.dia >= dias.de && v.dia <= dias.ate), db));
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = o.exportar ? 1 : paginaValida(pedida, porPagina, r.linhas.length);
  const linhas = o.exportar ? r.linhas : r.linhas.slice((pagina - 1) * porPagina, pagina * porPagina);
  return {
    periodo: periodoTela(periodo), dias, situacao, vendedor, vendedores,
    ...r, linhas, linhasTotal: r.linhas.length, pagina, porPagina,
    nomeVendedor: vendedor === "sem" ? "Sem vendedor" : vendedores.find((v) => v.id === vendedor)?.nome ?? null,
  };
}

const chaveDescricao = (d: string) => `d:${d.trim().toLowerCase().replace(/\s+/g, " ")}`;

/**
 * Os itens de cada venda: os da fatura; sem fatura, os do orçamento (serviços e produtos) ou do contrato (serviços).
 * O nome é o do cadastro (serviço ou produto); sem ele, a descrição do item.
 */
export async function itensDasVendas(empresaId: string, vendas: readonly Venda[], db: Db = prisma): Promise<Map<string, ItemBruto[]>> {
  if (!vendas.length) return new Map();
  const contas = await db.contaReceber.findMany({
    where: { empresaId, id: { in: vendas.map((v) => v.contaId) } },
    select: { id: true, medicaoId: true, orcamentoId: true, contratoId: true, orcamento: { select: { totalGeral: true } } },
  });
  // O orçamento cobrado em mais de uma conta (a entrada e o saldo): cada uma leva a parte dela da quantidade
  const valorDaVenda = new Map(vendas.map((v) => [v.contaId, v.valor]));
  const parteDaQuantidade = (contaId: string, total: number, quantidade: number) => {
    const parte = total > 0 ? (valorDaVenda.get(contaId) ?? total) / total : 1;
    return parte >= 0.995 ? quantidade : Math.round(quantidade * parte * 1000) / 1000;
  };
  const medicoes = [...new Set(contas.map((c) => c.medicaoId).filter((x): x is string => !!x))];
  const orcamentos = [...new Set(contas.filter((c) => !c.medicaoId).map((c) => c.orcamentoId).filter((x): x is string => !!x))];
  const contratos = [...new Set(contas.filter((c) => !c.medicaoId && !c.orcamentoId).map((c) => c.contratoId).filter((x): x is string => !!x))];
  const [itensMed, servOrc, prodOrc, itensCt, despOrc, descontosOrc, precosMed] = await Promise.all([
    medicoes.length ? db.medicaoItem.findMany({
      where: { medicaoId: { in: medicoes }, medicao: { empresaId } },
      select: { id: true, medicaoId: true, tipo: true, servicoId: true, produtoId: true, descricao: true, quantidade: true, valorTotal: true, servico: { select: { nome: true } }, produto: { select: { nome: true } } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    orcamentos.length ? db.orcamentoServico.findMany({
      where: { orcamentoId: { in: orcamentos }, orcamento: { empresaId } },
      select: { orcamentoId: true, servicoId: true, descricao: true, quantidade: true, valorTotal: true, servico: { select: { nome: true } } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    orcamentos.length ? db.orcamentoProduto.findMany({
      where: { orcamentoId: { in: orcamentos }, orcamento: { empresaId } },
      select: { orcamentoId: true, produtoId: true, descricao: true, quantidade: true, valorTotal: true, produto: { select: { nome: true } } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    contratos.length ? db.contratoItem.findMany({
      where: { contratoId: { in: contratos }, contrato: { empresaId } },
      select: { contratoId: true, servicoId: true, descricao: true, quantidade: true, valorUnitario: true, servico: { select: { nome: true } } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    // As despesas entram no total do orçamento: sem elas, o valor delas ia para os outros itens
    orcamentos.length ? db.orcamentoDespesa.findMany({
      where: { orcamentoId: { in: orcamentos }, orcamento: { empresaId } }, select: { orcamentoId: true, descricao: true, quantidade: true, valorTotal: true, frete: true },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    orcamentos.length ? db.orcamento.findMany({
      where: { empresaId, id: { in: orcamentos } },
      select: { id: true, descontoServicos: true, tipoDescontoServicos: true, descontoProdutos: true, tipoDescontoProdutos: true, issAliquota: true },
    }) : [],
    precosDasFaturas(db, empresaId, medicoes),
  ]);
  const agrupar = <T,>(lista: T[], chave: (x: T) => string) => {
    const m = new Map<string, T[]>();
    for (const x of lista) m.set(chave(x), [...(m.get(chave(x)) ?? []), x]);
    return m;
  };
  const porMedicao = agrupar(itensMed, (i) => i.medicaoId);
  const porOrcServ = agrupar(servOrc, (i) => i.orcamentoId);
  const porOrcProd = agrupar(prodOrc, (i) => i.orcamentoId);
  const porContrato = agrupar(itensCt, (i) => i.contratoId);
  const porOrcDesp = agrupar(despOrc, (i) => i.orcamentoId);
  const descontoDoOrc = new Map(descontosOrc.map((o) => [o.id, o]));
  const saida = new Map<string, ItemBruto[]>();
  for (const c of contas) {
    let itens: ItemBruto[] = [];
    if (c.medicaoId) {
      itens = (porMedicao.get(c.medicaoId) ?? []).map((i) => {
        const produto = i.tipo === "PRODUTO";
        const id = produto ? i.produtoId : i.servicoId;
        const nome = (produto ? i.produto?.nome : i.servico?.nome) ?? i.descricao;
        return { tipo: produto ? "produto" : "servico", chave: id ?? chaveDescricao(i.descricao), nome, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal), ...precosMed.get(i.id), ...(produto && id && { produtoId: id }) };
      });
    } else if (c.orcamentoId) {
      const total = Number(c.orcamento?.totalGeral ?? 0);
      const servicos = porOrcServ.get(c.orcamentoId) ?? [], produtos = porOrcProd.get(c.orcamentoId) ?? [];
      const precos = precosDoOrcamento({ ...descontoDoOrc.get(c.orcamentoId), servicos: servicos.map((i) => Number(i.valorTotal)), produtos: produtos.map((i) => Number(i.valorTotal)) });
      const doItem = (i: { quantidade: unknown; valorTotal: unknown }) => ({ quantidade: parteDaQuantidade(c.id, total, Number(i.quantidade)), valorTotal: Number(i.valorTotal) });
      itens = [
        ...servicos.map((i, k): ItemBruto => ({ tipo: "servico", chave: i.servicoId ?? chaveDescricao(i.descricao), nome: i.servico?.nome ?? i.descricao, ...doItem(i), ...precos.servicos[k] })),
        ...produtos.map((i, k): ItemBruto => ({ tipo: "produto", chave: i.produtoId ?? chaveDescricao(i.descricao), nome: i.produto?.nome ?? i.descricao, ...doItem(i), ...precos.produtos[k], ...(i.produtoId && { produtoId: i.produtoId }) })),
        // O mesmo nome da linha na fatura (lib/faturamento/fatura.ts)
        ...(porOrcDesp.get(c.orcamentoId) ?? []).map((i): ItemBruto => {
          const nome = i.frete ? i.descricao.trim() : `Despesa — ${i.descricao.trim()}`;
          return { tipo: "servico", chave: chaveDescricao(nome), nome, ...doItem(i) };
        }),
      ];
    } else if (c.contratoId) {
      itens = (porContrato.get(c.contratoId) ?? []).map((i): ItemBruto => ({
        tipo: "servico", chave: i.servicoId ?? chaveDescricao(i.descricao), nome: i.servico?.nome ?? i.descricao,
        quantidade: Number(i.quantidade), valorTotal: totalDaConta(Number(i.quantidade), Number(i.valorUnitario)),
      }));
    }
    saida.set(c.id, itens);
  }
  return saida;
}

export async function itensVendidosDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const tipo = tipoItemDaUrl(sp.tipo);
  const periodo = periodoDoAno(sp, agora);
  const vendas = await vendasDaEmpresa(empresaId, diasDaBusca(periodo.dias, agora), agora, db);
  const dias = diasDoRelatorio(periodo.dias, vendas, hojeBR(agora));
  const doPeriodo = vendas.filter((v) => v.dia >= dias.de && v.dia <= dias.ate);
  const itens = await itensDasVendas(empresaId, doPeriodo, db);
  return { tipo, periodo: periodoTela(periodo), ...itensVendidos(doPeriodo, itens, tipo, dias) };
}

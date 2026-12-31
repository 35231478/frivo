/**
 * Extrato de movimentações no servidor: busca só da empresa e passa pelas regras puras de lib/financeiro/extrato.
 * Uma função para a tela, o Exportar e o Imprimir (a mesma lista, os mesmos filtros, o mesmo saldo).
 */
import { emLotesDeIds } from "@/lib/lotes-ids";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { compararTexto } from "@/lib/ordem-texto";
import { diaMais, hojeBR, lerPeriodo, type Periodo } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { abrirContas, ehTransferencia, movimentosRealizados, type AberturaEmBranco } from "@/lib/financeiro/movimentos";
import { idsDe } from "@/lib/leitura-direta";
import { lerContasPagar, lerContasReceber } from "@/lib/financeiro/leitura-direta";
import { fontesDoRealizado, movimentosSomadosPorDia, type Db, type PeriodoDias } from "@/lib/financeiro/movimentos-server";
import { movimentosConciliados } from "@/lib/financeiro/conciliacao-server";
import { numerosDaRepeticao } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { posicaoDaLinha, posicoesNoRateio } from "@/lib/financeiro/rateio-posicao-server";
import { rateiosPorConta, type ContaDoValor } from "@/lib/financeiro/rateio-categorias-server";
import { classificacaoDoRateio } from "@/lib/financeiro/rateio-filtro";
import { parteFiltrada, temFiltroDeClassificacao } from "@/lib/financeiro/rateio-parte";
import { contaDaLinha } from "@/lib/financeiro/extrato-acoes";
import { chaveDaCategoria } from "@/lib/financeiro/categoria";
import { numeroNoConjunto } from "@/lib/financeiro/parcelas";
import { marcarDadosDoLancamento } from "@/lib/financeiro/extrato-lancamento-server";
import {
  contasEscolhidas, linhaPassa, linhasDeCompras, linhasDeFaturas, linhasEmAberto, montarExtrato, totaisDoFiltro, PAGAR_EM_ABERTO, PARAMS_FAIXA_EXTRATO, PARAMS_LANCAMENTO_EXTRATO, RECEBER_EM_ABERTO,
  type ContaDoExtrato, type Extrato, type FaturaPrevista, type FiltrosExtrato,
} from "@/lib/financeiro/extrato";
import { faturasDaConta } from "@/lib/financeiro/fatura-cartao-server";
import { rotuloMesFatura } from "@/lib/financeiro/fatura-cartao";
import { previsoesDeCompra } from "@/lib/compras/previsao-server";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { juntarFolhaDoCaixa, separarParteDaFolha } from "@/lib/financeiro/sigilo-folha";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

/** Os parâmetros da URL que filtram a lista (o período e a conta escolhem as linhas e o saldo) */
export const PARAMS_FILTRO_EXTRATO = ["q", "card", "categoria", "centro", "pessoa", "situacao", "tipo", "conciliacao", ...PARAMS_FAIXA_EXTRATO, ...PARAMS_LANCAMENTO_EXTRATO] as const;

/** Os filtros como a tela os recebe (o nome do parâmetro da URL; sem ele, "") */
export const filtrosDaTela = (sp: ParamsUrl) =>
  Object.fromEntries(PARAMS_FILTRO_EXTRATO.map((k) => [k, um(sp[k])])) as Record<(typeof PARAMS_FILTRO_EXTRATO)[number], string>;

export const filtrosDaUrl = (sp: ParamsUrl): FiltrosExtrato => ({
  busca: um(sp.q), card: um(sp.card), categoria: um(sp.categoria), centro: um(sp.centro), situacao: um(sp.situacao), tipo: um(sp.tipo), pessoa: um(sp.pessoa), conciliacao: um(sp.conciliacao),
  ...Object.fromEntries([...PARAMS_FAIXA_EXTRATO, ...PARAMS_LANCAMENTO_EXTRATO].map((k) => [k, um(sp[k])])),
});

export interface ExtratoDaEmpresa extends Extrato {
  periodo: Periodo;
  /** Todas as contas da empresa (a tela mostra as ativas no seletor) */
  contas: ContaDoExtrato[];
  escolhidas: Set<string>;
  /** As linhas que passam nos filtros da lista, na ordem pedida (o saldo de cada uma é o da conta) */
  visiveis: Extrato["linhas"];
  filtros: FiltrosExtrato;
  /** As linhas já vêm com parcela, conciliação, comprovante e rateio? Só falta com `marcasDepois` */
  marcadas: boolean;
  ordem: "asc" | "desc";
  /** Os clientes e fornecedores das linhas do período (o filtro Cliente/Fornecedor) */
  pessoas: string[];
}

/** Do começo do saldo ao fim do período ("AAAA-MM-DD" ou null = sem limite) */
function faixaDoSaldo(desde: string | undefined, ate: string | null, agora: Date): PeriodoDias {
  if (!desde && !ate) return { dias: null, gte: null, lt: null };
  return lerPeriodo({ de: desde, ate: ate ?? undefined }, agora);
}

/**
 * `contaTravada`: a aba Movimentações do detalhe da conta (Parte 6). Só essa conta, mesmo inativa (o histórico dela);
 * o parâmetro "contas" da URL não vale. `semFolha`: quem não tem a permissão Folha vê uma linha "Folha de pagamento" por dia,
 * juntada antes do saldo; quem só soma (fluxo, DRE, painel) não passa a opção
 */
export async function extratoDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma, opts: { contaTravada?: string; semFolha?: boolean; /** Só o Fluxo de caixa: as parcelas dos Pedidos de compra em aberto como previsão */ comPedidosDeCompra?: boolean; /** Quem chama não usa as marcas das linhas, ou marca só as que mostra (marcarLinhas) */ marcasDepois?: boolean } = {}): Promise<ExtratoDaEmpresa> {
  const periodo = lerPeriodo(sp, agora);
  const hoje = hojeBR(agora);
  const dias = periodo.dias ?? { de: null, ate: null };
  const contasDb = await db.contaBancaria.findMany({
    where: { empresaId },
    select: { id: true, nome: true, ativo: true, saldoInicial: true, saldoInicialEm: true },
    orderBy: [{ ativo: "desc" }, { padrao: "desc" }, { nome: "asc" }],
  });
  // O realizado até o fim do período; com o período no passado, a projeção não chega nele (em aberto entra de hoje em diante)
  const ateRealizado = dias.ate;
  // O que se mexeu antes da data do saldo inicial: a conta abre no primeiro movimento, com o saldo calculado (abrirContas)
  const ultimoInicio = contasDb.map((c) => (c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : "")).sort().at(-1);

  // Período com começo: o que veio antes só entra no saldo anterior, e vem somado por conta e dia do banco — a empresa
  // com anos de uso não carrega o histórico inteiro um a um. O detalhe é só do período
  const faixaDetalhe = faixaDoSaldo(dias.de ?? undefined, ateRealizado, agora);
  // O que veio antes do saldo inicial e o que veio antes do período saem da mesma soma por dia, lida uma vez até o maior
  // dos dois dias
  const ateSaldo = ultimoInicio ? diaMais(ultimoInicio, -1) : null, ateAnterior = dias.de ? diaMais(dias.de, -1) : null;
  const ateSomas = [ateSaldo, ateAnterior].filter((d): d is string => !!d).sort().at(-1);
  const [fontes, somas, receber, pagar, compras] = await Promise.all([
    fontesDoRealizado(empresaId, faixaDetalhe, db),
    ateSomas ? movimentosSomadosPorDia(empresaId, { de: null, ate: ateSomas }, db) : [],
    idsDe(db.contaReceber.findMany({
      // A cobrança em aberto: o lançamento parcelado fica fora (as parcelas entram); excluída também
      where: { empresaId, excluidaEm: null, status: { in: [...RECEBER_EM_ABERTO] }, dataVencimento: { not: null } },
      select: { id: true },
    })).then((ids) => lerContasReceber(empresaId, ids, db)),
    idsDe(db.contaPagar.findMany({
      where: { empresaId, status: { in: [...PAGAR_EM_ABERTO] }, saldoRestante: { gt: 0 }, dataVencimento: { not: null } },
      select: { id: true },
    })).then((ids) => lerContasPagar(empresaId, ids, db)),
    opts.comPedidosDeCompra ? previsoesDeCompra(empresaId, dias.ate, db) : [],
  ]);
  const somasAte = (dia: string | null) => (dia ? somas.filter((m) => m.dia <= dia) : []);
  const antesDoSaldo = somasAte(ateSaldo), anteriores = somasAte(ateAnterior);
  const { contas, emBranco: aberturaEmBranco }: { contas: ContaDoExtrato[]; emBranco: AberturaEmBranco | null } = abrirContas(contasDb, antesDoSaldo);
  const folha = await folhaOculta(empresaId, opts.semFolha, db);
  // Com filtro de categoria ou centro, a parte do rateio sai de cada conta de folha antes de juntar
  const doFiltro = { categoria: um(sp.categoria), centro: um(sp.centro) };
  const rateiosDaFolha = folha.size && temFiltroDeClassificacao(doFiltro)
    ? await rateiosPorConta(empresaId, [...folha].map((id) => ({ lista: "pagar" as const, id })), db) : new Map<string, never>();
  const posicoesDaFolha = await posicoesNoRateio(empresaId, [...rateiosDaFolha.keys()].map((k) => ({ lista: "pagar" as const, id: k.slice("pagar:".length) })), db);
  const juntar = <T extends Parameters<typeof juntarFolhaDoCaixa>[0][number]>(linhas: readonly T[]): T[] => juntarFolhaDoCaixa(
    separarParteDaFolha(linhas, (l) => (l.origem === "PAGAMENTO" || l.origem === "PAGAR") && folha.has(l.contaId), (l) => rateiosDaFolha.get(`pagar:${l.contaId}`), doFiltro,
      (l) => (l.origem === "PAGAMENTO" ? posicoesDaFolha.daBaixa(l.id) : posicoesDaFolha.doAberto({ lista: "pagar", id: l.contaId }))),
    folha, !!doFiltro.centro);
  // A folha junta por dia, conta e categoria somando os valores: o saldo anterior somado no banco continua o mesmo
  const realizados = juntar(movimentosRealizados(fontes, faixaDetalhe.dias));
  const abertos = [
    ...juntar(linhasEmAberto({
      receber: receber.map((c) => ({ ...c, nome: nomeDoCliente(c.cliente) })),
      // A conta de onde a despesa vai sair (a conta de pagamento, P0 do contas a pagar); sem ela, "(Em branco)"
      pagar: pagar.map((c) => ({ ...c, nome: fornecedorDaConta(c).nome })),
    }, hoje)),
    // Respostas do Edione: a fatura fechada do cartão entra no previsto como a transferência que vai pagá-la
    ...linhasDeFaturas(await faturasPrevistas(empresaId, agora, db), hoje),
    ...linhasDeCompras(compras, hoje),
  ];

  const escolhidas = opts.contaTravada ? new Set(contas.some((c) => c.id === opts.contaTravada) ? [opts.contaTravada] : [])
    : contasEscolhidas(um(sp.contas), contas);
  const extrato = montarExtrato({ contas, realizados, abertos, dias, escolhidas, anteriores, aberturaEmBranco });
  const filtros = filtrosDaUrl(sp);
  // Forma, origem, previsão, recorrência, agendamento e cadastro da conta: com um desses filtros, de todas as linhas.
  // Sem eles, a página marca só as linhas que mostra (as colunas); o Fluxo, que também usa o extrato, não precisa
  if (PARAMS_LANCAMENTO_EXTRATO.some((k) => !!filtros[k]?.trim())) await marcarDadosDoLancamento(empresaId, extrato.linhas, db);
  // As marcas de cada linha: de todas quando quem chama usa todas ou o filtro depende delas; a página marca só as que mostra
  const marcadas = !opts.marcasDepois || !!filtros.conciliacao;
  if (marcadas) await marcarLinhas(empresaId, extrato.linhas, filtros, db);
  // Categoria e centro dependem só do rateio: a numeração, a conciliação e o comprovante continuam só da página
  else if (temFiltroDeClassificacao(filtros)) await marcarRateios(empresaId, extrato.linhas, filtros, db);
  // A conta antiga guarda a categoria só no texto: o filtro a acha pela categoria do cadastro com o mesmo nome
  if (filtros.categoria && extrato.linhas.some((l) => !l.categoriaId && l.categoria)) {
    const categorias = await db.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } });
    for (const l of extrato.linhas) if (!l.categoriaId && l.categoria) l.chaveCategoria = chaveDaCategoria(l, categorias);
  }
  const ordem = um(sp.ordem) === "desc" ? "desc" : "asc";
  const visiveis = extrato.linhas.filter((l) => linhaPassa(l, filtros));
  if (ordem === "desc") visiveis.reverse();
  const pessoas = [...new Set(extrato.linhas.filter((l) => !ehTransferencia(l)).map((l) => l.nome).filter(Boolean))].sort(compararTexto);
  return { ...extrato, totais: totaisDoFiltro(extrato.linhas, filtros), periodo, contas: contasDb, escolhidas, visiveis, filtros, ordem, pessoas, marcadas };
}

/** O número da parcela, a conciliação, o comprovante e o rateio das linhas (com filtro de categoria ou centro, a parte filtrada) */
export async function marcarLinhas(empresaId: string, linhas: Extrato["linhas"], filtros: FiltrosExtrato, db: Db = prisma): Promise<void> {
  const idsPagamento = linhas.filter((l) => l.id.startsWith("p-")).map((l) => l.id.slice(2));
  const [, conciliados, comComprovante] = await Promise.all([
    // Número da parcela (18/12): o "2/3" da despesa (parcela, duplicata ou repetição), aberta ou paga, como na lista
    numerarDespesas(empresaId, linhas, db),
    // Parte 7: o ícone de conciliada e o filtro "Situação da conciliação"
    movimentosConciliados(empresaId, linhas.filter((l) => l.realizada).map((l) => l.id), db),
    // "Ver comprovante" (paridade, Parte 1): o pagamento com comprovante anexado. Só o id: o arquivo vem pela rota
    emLotesDeIds(idsPagamento, (lote) => db.pagamentoContaPagar.findMany({
      where: { id: { in: lote }, comprovante: { not: null }, contaPagar: { empresaId } }, select: { id: true },
    })),
    marcarRateios(empresaId, linhas, filtros, db),
  ]);
  const idsComComprovante = new Set(comComprovante.map((p) => `p-${p.id}`));
  for (const l of linhas) {
    const tipo = conciliados.get(l.id);
    if (tipo) { l.conciliada = true; l.conciliacao = tipo; }
    if (idsComComprovante.has(l.id)) l.comprovante = true;
  }
}

/** As categorias e os centros do rateio de cada linha: o filtro, a etiqueta e os arquivos */
async function marcarRateios(empresaId: string, linhas: Extrato["linhas"], filtros: FiltrosExtrato, db: Db): Promise<void> {
  const contasDasLinhas = linhas.map((l) => contaDaLinha(l));
  const rateios = await rateiosPorConta(empresaId, contasDasLinhas.filter((c) => !!c), db);
  // Com filtro de categoria ou centro, a conta com rateio mostra e soma só a parte filtrada (22/12)
  const comParte = temFiltroDeClassificacao(filtros);
  const posicoes = comParte ? await posicoesNoRateio(empresaId, contasDasLinhas.filter((c) => !!c && rateios.has(`${c.lista}:${c.id}`)) as ContaDoValor[], db) : null;
  linhas.forEach((l, i) => {
    const c = contasDasLinhas[i], r = c && rateios.get(`${c.lista}:${c.id}`);
    if (!r) return;
    l.rateio = classificacaoDoRateio(r);
    const parte = posicoes ? parteFiltrada(l.valor, r, filtros, false, posicaoDaLinha(posicoes, l, c)) : l.valor;
    if (parte !== l.valor) l.parte = parte;
  });
}

/**
 * As faturas fechadas (Fechada, Vencida ou Paga em parte) dos cartões ativos com os dias, com o que falta pagar: a
 * mesma conta da aba Faturas (lib/financeiro/fatura-cartao-server). A aberta fica fora: ainda recebe compras
 */
async function faturasPrevistas(empresaId: string, agora: Date, db: Db): Promise<FaturaPrevista[]> {
  const cartoes = await db.contaBancaria.findMany({
    where: { empresaId, ativo: true, tipo: "CARTAO_CREDITO", diaFechamento: { not: null }, diaVencimento: { not: null } },
    select: { id: true, nome: true, contaPagamentoId: true },
  });
  if (!cartoes.length) return [];
  const pagadoras = await db.contaBancaria.findMany({
    where: { empresaId, id: { in: cartoes.map((c) => c.contaPagamentoId).filter((id): id is string => !!id) } }, select: { id: true, nome: true },
  });
  const nomeDe = new Map(pagadoras.map((c) => [c.id, c.nome]));
  const lista: FaturaPrevista[] = [];
  for (const c of cartoes) {
    const r = await faturasDaConta(empresaId, c.id, agora, db).catch((err) => { console.error("[extrato] faturas do cartão", err); return null; });
    if (!r?.ok) continue;
    for (const f of r.faturas) {
      if (!["FECHADA", "VENCIDA", "PAGA_PARCIAL"].includes(f.situacao) || f.aPagar <= 0) continue;
      const contaPagamentoId = c.contaPagamentoId && nomeDe.has(c.contaPagamentoId) ? c.contaPagamentoId : null;
      lista.push({
        cartaoId: c.id, cartaoNome: c.nome, contaPagamentoId, contaPagamentoNome: contaPagamentoId ? nomeDe.get(contaPagamentoId)! : null,
        mes: f.mes, rotulo: rotuloMesFatura(f.mes), vencimento: f.vencimento, aPagar: f.aPagar,
      });
    }
  }
  return lista;
}

/** A despesa em aberto ou já paga */
const ehDespesa = (l: { origem: string }) => l.origem === "PAGAR" || l.origem === "PAGAMENTO";

/**
 * O "2/3" das linhas de despesa do extrato, em aberto ou paga: a parcela e a duplicata pelo número gravado; a ocorrência da
 * repetição pelo mesmo cálculo da lista do contas a pagar (numerosDaRepeticao: o número gravado ou, nas contas de antes do P4, a
 * posição pela competência). Uma leitura só, das contas que estão nas linhas.
 */
async function numerarDespesas(empresaId: string, linhas: { origem: string; contaId: string; parcela?: string | null }[], db: Db) {
  const ids = [...new Set(linhas.filter((l) => ehDespesa(l) && !l.parcela && l.contaId).map((l) => l.contaId))];
  if (!ids.length) return;
  const contas = await emLotesDeIds(ids, (lote) => db.contaPagar.findMany({
    where: { id: { in: lote }, empresaId }, select: { id: true, parcelaNumero: true, parcelaTotal: true, recorrenciaId: true },
  }));
  const repeticao = await numerosDaRepeticao(empresaId, contas, db);
  const porId = new Map(contas.map((c) => [c.id, numeroNoConjunto({
    parcelaNumero: c.parcelaNumero, parcelaTotal: c.parcelaTotal,
    recorrenciaNumero: repeticao.get(c.id)?.numero ?? null, recorrenciaTotal: repeticao.get(c.id)?.total ?? null,
  })]));
  for (const l of linhas) if (ehDespesa(l) && !l.parcela && porId.get(l.contaId)) l.parcela = porId.get(l.contaId);
}

/**
 * Extrato de movimentações (docs/fluxo-extrato/proposta.md, Parte 2): regras puras. O servidor (extrato-server)
 * busca só da empresa e passa por aqui; a tela, o Exportar, o Imprimir e os testes usam as MESMAS funções.
 *
 * Uma linha por movimento, na data dela:
 *  - REALIZADA: cada recebimento e pagamento (lib/financeiro/movimentos), na data do dinheiro;
 *  - EM ABERTO: o que falta de cada conta a receber e a pagar em aberto, na data do vencimento (a previsão, quando
 *    existir, entra no lugar dele). A conta paga em parte aparece duas vezes: o pagamento e o saldo;
 *  - SALDO INICIAL: o saldo inicial de uma conta, no dia dele, quando o dia cai no período (não é receita nem despesa);
 *  - TRANSFERÊNCIA (Parte 3): duas linhas, a saída na conta de origem e a entrada na de destino, com a situação
 *    "Transferido". Mexe no saldo de cada conta, mas não é receita nem despesa: fica fora dos totais.
 *
 * Saldo: corre na ordem das linhas a partir do saldo do dia anterior ao período (a regra de saldosNoDia, Parte 1).
 * A linha em aberto que ainda não venceu soma no saldo (projetado); a VENCIDA em aberto não entra no saldo, como no
 * Conta Azul (pergunta 1 do docs/fluxo-extrato/perguntas.md, conferida no print de 10/12): ela aparece na data dela
 * com o selo "Vencido". A regra fica num lugar só: `entraNoSaldo`.
 * Os filtros da lista (busca, categoria, situação…) só escondem linhas: o saldo de cada linha é sempre o da conta.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import { diaMais } from "@/lib/periodo";
import { compararDia, ehTransferencia, hrefContaPagar, inicioDoEmBranco, noPeriodo, saldosNoDia, somaSaldos, type AberturaEmBranco, type ContaParaSaldo, type Movimento, type OrigemMovimento } from "@/lib/financeiro/movimentos";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { passaClassificacao, type ClassificacaoRateio } from "@/lib/financeiro/rateio-filtro";
import { numeroNoConjunto } from "@/lib/financeiro/parcelas";
import { valorPesquisado } from "@/lib/financeiro/valor-pesquisado";
import { serieDaConta, type ContaDaSerie } from "@/lib/financeiro/serie";
import { ORIGENS_RECEBER, ROTULO_ORIGEM_FILTRO } from "@/lib/financeiro/lista-receber";
import { ORIGENS_PAGAR, ROTULO_ORIGEM_PAGAR } from "@/lib/financeiro/lista-pagar";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

/** "(Em branco)" no seletor de conta e na URL: os movimentos sem conta */
export const CONTA_EM_BRANCO = "branco";

/** Conta a receber em aberto: a cobrança (parcela, sem o lançamento parcelado) que ainda tem saldo */
export interface ReceberEmAberto extends ContaDaSerie {
  id: string; numero: string; descricao: string; nome: string;
  valor: unknown; valorRecebido: unknown; status: string;
  dataVencimento: Date | string | null; previsaoRecebimento?: Date | string | null; excluidaEm?: Date | string | null;
  contaBancariaId: string | null;
  categoriaId?: string | null; categoria?: string | null; centroCustoId?: string | null;
}
/** Conta a pagar em aberto, pelo que falta pagar */
export interface PagarEmAberto {
  id: string; numero: string; descricao: string; nome: string;
  valorTotal: unknown; saldoRestante: unknown; status: string;
  dataVencimento: Date | string | null; previsaoPagamento?: Date | string | null;
  /** A conta de onde vai sair (o P0 do contas a pagar cria; até lá, sem conta) */
  contaBancariaId?: string | null;
  categoriaId?: string | null; centroCustoId?: string | null;
}

/** Os status do receber que ainda esperam dinheiro (o mesmo "em aberto" do cliente e do fluxo) */
export const RECEBER_EM_ABERTO = ["PREVISTO", "A_RECEBER", "ATRASADO"] as const;
/** Os status do pagar que ainda esperam pagamento (fluxo-caixa, STATUS_PAGAR_EM_ABERTO) */
export const PAGAR_EM_ABERTO = ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] as const;

const saldoReceber = (c: ReceberEmAberto) => Math.max(0, cent(c.valor) - cent(c.valorRecebido));
export const receberEmAbertoValendo = (c: ReceberEmAberto) =>
  (RECEBER_EM_ABERTO as readonly string[]).includes(c.status) && !c.excluidaEm && !!c.dataVencimento && saldoReceber(c) > 0;
export const pagarEmAbertoValendo = (c: PagarEmAberto) =>
  (PAGAR_EM_ABERTO as readonly string[]).includes(c.status) && !!c.dataVencimento && cent(c.saldoRestante) > 0;

/** As situações do extrato, como no Conta Azul: Recebido, Pago, Em aberto, Transferido; e Vencido, a em aberto que já venceu */
export type SituacaoExtrato = "RECEBIDO" | "PAGO" | "EM_ABERTO" | "VENCIDO" | "TRANSFERIDO" | "SALDO_INICIAL";
export const ROTULO_SITUACAO_EXTRATO: Record<SituacaoExtrato, string> = {
  RECEBIDO: "Recebido", PAGO: "Pago", EM_ABERTO: "Em aberto", VENCIDO: "Vencido", TRANSFERIDO: "Transferido", SALDO_INICIAL: "Saldo inicial",
};

/** Fora dos totais de receitas e despesas: o saldo inicial e a transferência (mexem no saldo, mas não são nenhuma das duas) */
export const foraDosTotais = (l: Pick<LinhaExtrato, "origem">) => l.origem === "SALDO_INICIAL" || l.origem === "TRANSFERENCIA";
export type OrigemLinha = OrigemMovimento | "RECEBER" | "PAGAR" | "SALDO_INICIAL";

export interface LinhaExtrato extends Omit<Movimento, "origem"> {
  /** Todas as categorias e centros do rateio da conta */
  rateio?: ClassificacaoRateio;
  /** A categoria que a tela mostra, no valor do filtro (a receita antiga só tem o texto); o servidor marca quando há filtro */
  chaveCategoria?: string;
  /** Com filtro de categoria ou centro: a parte do valor que é do filtro (a lista mostra e soma só ela; o saldo é o da conta) */
  parte?: number;
  origem: OrigemLinha;
  /** Já aconteceu (o dinheiro se mexeu); em aberto = projetado */
  realizada: boolean;
  situacao: SituacaoExtrato;
  /** O status gravado da conta em aberto (o selo da lista de cada uma) */
  status: string | null;
  /** Em aberto: o vencimento ("AAAA-MM-DD"), quando o dia da linha é a data de previsão e não ele */
  vencimento?: string;
  /** Em aberto, com a previsão já passada e o vencimento ainda por vir: não está vencida, mas não entra no saldo de um dia que já foi */
  previsaoPassada?: true;
  /** O saldo depois desta linha (só das contas escolhidas) */
  saldo: number;
  /** A linha mexeu no saldo (montarExtrato marca): a vencida em aberto e o movimento de antes do saldo inicial não */
  movimentaSaldo?: boolean;
  /** Conciliada com uma linha do extrato do banco (Parte 7; o servidor marca) */
  conciliada?: boolean;
  /** Se foi uma pessoa ou o Frivo, ao importar o extrato */
  conciliacao?: "MANUAL" | "AUTOMATICA";
  /** O pagamento tem comprovante anexado (o servidor marca; "Ver comprovante" nas Ações da linha) */
  comprovante?: boolean;
  /** O que vem da conta a receber ou a pagar da linha (o servidor preenche; a transferência e o saldo inicial não têm) */
  lancamento?: DadosDoLancamento;
}

/**
 * Da conta a receber ou a pagar de onde a linha veio: os Mais filtros e as colunas do Conta Azul que olham o
 * lançamento, não o movimento (Forma de pagamento, Origem, Previsão, Recorrência, Agendamento, Data de cadastro).
 */
export interface DadosDoLancamento {
  /** A forma gravada na conta (BOLETO, PIX…); null = sem forma */
  forma: string | null;
  /** Gerada por uma repetição (recorrência) */
  recorrente: boolean;
  /** A origem, numa das chaves de ORIGENS_EXTRATO */
  origem: OrigemLancamento;
  /** "AAAA-MM-DD": o dia em que a conta foi cadastrada (em Brasília) */
  cadastro: string;
  /** "AAAA-MM-DD": a previsão de recebimento ou de pagamento gravada; null = sem previsão */
  previsao: string | null;
  /** "AAAA-MM-DD": o vencimento de antes da primeira troca, ou o próprio vencimento (nunca mudou); null = sem vencimento */
  vencimentoOriginal: string | null;
  /** A despesa em aberto já agendada no banco (só a linha em aberto do pagar) */
  agendado: boolean;
}

/**
 * As origens do filtro "Origem do lançamento": as do Contas a receber e as do Contas a pagar, com as regras e os nomes
 * delas (origemFiltroDaConta e origemPagarDaConta). "Lançamento manual" e "Repetição" valem para os dois.
 */
export const ROTULO_ORIGEM_EXTRATO = { ...ROTULO_ORIGEM_FILTRO, ...ROTULO_ORIGEM_PAGAR } as const;
export type OrigemLancamento = keyof typeof ROTULO_ORIGEM_EXTRATO;
export const ORIGENS_EXTRATO = [...new Set<OrigemLancamento>([...ORIGENS_RECEBER, ...ORIGENS_PAGAR])];

/** Situação do agendamento (Mais filtros): o "Agendado" é o do Contas a pagar (Marcar como agendado) */
export const ROTULO_AGENDAMENTO_EXTRATO = { AGENDADO: "Agendado", NAO_AGENDADO: "Não agendado" } as const;
/** Recorrência (Mais filtros): a conta veio de uma repetição ou não */
export const ROTULO_RECORRENCIA_EXTRATO = { SIM: "Com recorrência", NAO: "Sem recorrência" } as const;

/**
 * O dia e a situação da conta em aberto (23/12/2026, como o Previsto do Fluxo mensal e o Conta Azul): a data de previsão;
 * sem ela, o vencimento. A vencida com previsão de hoje em diante volta à projeção, no dia previsto. A que ainda não
 * venceu nunca aparece como Vencido, mesmo com a previsão já passada.
 */
export function diaEmAberto(vencimento: Date | string, previsao: Date | string | null | undefined, hoje: string): Pick<LinhaExtrato, "dia" | "situacao" | "vencimento" | "previsaoPassada"> {
  const vence = chaveDiaCivil(vencimento), dia = previsao ? chaveDiaCivil(previsao) : vence;
  const passada = dia < hoje && vence >= hoje;
  return { dia, situacao: passada ? "EM_ABERTO" : situacaoEmAberto(dia, hoje), ...(dia !== vence && { vencimento: vence }), ...(passada && { previsaoPassada: true as const }) };
}

/** A situação de uma linha em aberto pelo dia: Vencido (antes de hoje) ou Em aberto */
export const situacaoEmAberto = (dia: string, hoje: string): SituacaoExtrato => (dia < hoje ? "VENCIDO" : "EM_ABERTO");

/**
 * A linha mexe no saldo? Realizada sim; em aberto só se não venceu (o Conta Azul não conta o que está em aberto de
 * parcela vencida). Se a regra mudar, muda aqui.
 */
export const entraNoSaldo = (l: Pick<LinhaExtrato, "realizada" | "situacao" | "previsaoPassada">) => l.realizada || (l.situacao !== "VENCIDO" && !l.previsaoPassada);

/** As linhas em aberto (sem saldo ainda), de todas as datas */
export function linhasEmAberto(e: { receber: ReceberEmAberto[]; pagar: PagarEmAberto[] }, hoje: string): LinhaExtrato[] {
  const lista: LinhaExtrato[] = [];
  for (const c of e.receber) {
    if (!receberEmAbertoValendo(c)) continue;
    lista.push({
      id: `ar-${c.id}`, origem: "RECEBER", tipo: "ENTRADA", ...diaEmAberto(c.dataVencimento!, c.previsaoRecebimento, hoje), valor: reais(saldoReceber(c)),
      contaBancariaId: c.contaBancariaId ?? null, parcial: cent(c.valorRecebido) > 0, realizada: false,
      status: c.status, parcela: parcelaDe(c),
      contaId: c.id, numero: c.numero, descricao: c.descricao, nome: c.nome, href: hrefContaReceber(c.id),
      categoriaId: c.categoriaId ?? null, categoria: c.categoria ?? null, centroCustoId: c.centroCustoId ?? null, saldo: 0,
    });
  }
  for (const c of e.pagar) {
    if (!pagarEmAbertoValendo(c)) continue;
    lista.push({
      id: `ap-${c.id}`, origem: "PAGAR", tipo: "SAIDA", ...diaEmAberto(c.dataVencimento!, c.previsaoPagamento, hoje), valor: reais(cent(c.saldoRestante)), parcela: null,
      contaBancariaId: c.contaBancariaId ?? null, parcial: cent(c.saldoRestante) < cent(c.valorTotal), realizada: false,
      status: c.status,
      contaId: c.id, numero: c.numero, descricao: c.descricao, nome: c.nome, href: hrefContaPagar(c.id),
      categoriaId: c.categoriaId ?? null, categoria: null, centroCustoId: c.centroCustoId ?? null, saldo: 0,
    });
  }
  return lista;
}

/** Uma fatura fechada do cartão, ainda com o que pagar (lib/financeiro/fatura-cartao) */
export interface FaturaPrevista {
  cartaoId: string; cartaoNome: string;
  /** A conta de pagamento do cadastro do cartão; null = "(Em branco)" */
  contaPagamentoId: string | null; contaPagamentoNome: string | null;
  /** "AAAA-MM", o rótulo ("fev/2027"), o vencimento ("AAAA-MM-DD") e o que falta pagar */
  mes: string; rotulo: string; vencimento: string; aPagar: number;
}

/**
 * Respostas do Edione (padrão Conta Azul): a fatura fechada entra no fluxo previsto, no vencimento, sem contar em dobro
 * os lançamentos dela. As compras já saíram do cartão (são movimentos realizados da conta do cartão); o que falta é o
 * dinheiro sair da conta de pagamento para o cartão. Por isso a fatura entra como a transferência prevista (o mesmo
 * que o "Pagar fatura" vai gravar): sai da conta de pagamento e entra no cartão, pelo que falta pagar. Com todas as
 * contas, o par se anula (as compras não contam de novo); só na conta de pagamento, a fatura aparece no vencimento.
 * Sem ações de linha (o prefixo "fs-"/"fe-" não é de transferência gravada): o toque abre a fatura.
 */
export function linhasDeFaturas(faturas: readonly FaturaPrevista[], hoje: string): LinhaExtrato[] {
  const lista: LinhaExtrato[] = [];
  for (const f of faturas) {
    if (cent(f.aPagar) <= 0) continue;
    const base = {
      origem: "TRANSFERENCIA" as const, dia: f.vencimento, valor: reais(cent(f.aPagar)), parcial: false, realizada: false,
      situacao: situacaoEmAberto(f.vencimento, hoje), status: "FATURA", parcela: null, contaId: f.cartaoId, numero: "",
      descricao: `Fatura ${f.rotulo} — ${f.cartaoNome}`.slice(0, 200), categoriaId: null, categoria: null, centroCustoId: null, saldo: 0,
      href: `/financeiro/contas-financeiras/${encodeURIComponent(f.cartaoId)}?aba=faturas&fatura=${f.mes}`,
    };
    lista.push(
      { ...base, id: `fs-${f.cartaoId}-${f.mes}`, tipo: "SAIDA", contaBancariaId: f.contaPagamentoId, nome: f.cartaoNome },
      { ...base, id: `fe-${f.cartaoId}-${f.mes}`, tipo: "ENTRADA", contaBancariaId: f.cartaoId, nome: f.contaPagamentoNome ?? "(Em branco)" },
    );
  }
  return lista;
}

/** Uma parcela prevista do Pedido de compra em aberto (lib/compras/compra-server › previsoesDeCompra) */
export interface CompraPrevista { pedidoId: string; numero: string; fornecedor: string; dia: string; valor: number; categoriaId: string | null; centroCustoId: string | null; contaBancariaId: string | null }

/**
 * Nova compra (padrão Conta Azul): o Pedido de compra entra no fluxo como previsão, no vencimento combinado, até a
 * mercadoria chegar e virar conta a pagar. Só no Fluxo de caixa: o Extrato, a DRE e o contador não têm conta ainda.
 * Sem ações de linha (o prefixo "pc-" não é de conta): o toque abre o pedido.
 */
export const linhasDeCompras = (previstas: readonly CompraPrevista[], hoje: string): LinhaExtrato[] => previstas.map((c, k) => ({
  id: `pc-${c.pedidoId}-${k}`, origem: "PAGAR", tipo: "SAIDA", dia: c.dia, valor: reais(cent(c.valor)), parcela: null, contaBancariaId: c.contaBancariaId, parcial: false,
  realizada: false, situacao: situacaoEmAberto(c.dia, hoje), status: "PEDIDO_COMPRA", contaId: "", numero: c.numero, descricao: `Pedido de compra ${c.numero}`,
  nome: c.fornecedor, href: `/compras/pedidos/${encodeURIComponent(c.pedidoId)}`, categoriaId: c.categoriaId, categoria: null, centroCustoId: c.centroCustoId, saldo: 0,
}));
/** A linha é a previsão de um Pedido de compra */
export const ehCompraPrevista = (l: Pick<LinhaExtrato, "id">) => l.id.startsWith("pc-");

/** "2/3" da conta na série: parcelado, repetição ou contrato (sem fim, só "7"); fora de série, null */
export const parcelaDe = (c: ContaDaSerie) => numeroNoConjunto(serieDaConta(c));

/** Um movimento realizado como linha do extrato */
export const linhaRealizada = (m: Movimento): LinhaExtrato => ({
  ...m, realizada: true, situacao: ehTransferencia(m) ? "TRANSFERIDO" : m.tipo === "ENTRADA" ? "RECEBIDO" : "PAGO", status: null, saldo: 0,
});

export interface ContaDoExtrato extends ContaParaSaldo {
  nome: string;
  ativo: boolean;
  /** O saldo inicial foi recuado para o primeiro movimento da conta (movimentos.ts › abrirContas) */
  abertura?: true;
}

export interface TotaisExtrato {
  receitasEmAberto: { v: number; q: number };
  receitasRealizadas: { v: number; q: number };
  despesasEmAberto: { v: number; q: number };
  despesasRealizadas: { v: number; q: number };
  /** Receitas menos despesas, em aberto e realizadas (saldo inicial e transferência ficam fora: não são receita nem despesa) */
  total: { v: number; q: number };
}

export interface Extrato {
  /** O saldo no fim do dia anterior ao período (contas escolhidas) */
  saldoAnterior: number;
  /** As linhas do período na ordem do saldo, cada uma com o saldo depois dela */
  linhas: LinhaExtrato[];
  /** O saldo depois da última linha (projetado, se houver linha em aberto) */
  saldoFinal: number;
  totais: TotaisExtrato;
}

const ORDEM_ORIGEM: Record<string, number> = { SALDO_INICIAL: 0 };
const ordemLinha = (a: LinhaExtrato, b: LinhaExtrato) =>
  compararDia(a.dia, b.dia)
  || (ORDEM_ORIGEM[a.origem] ?? 1) - (ORDEM_ORIGEM[b.origem] ?? 1)
  || Number(b.realizada) - Number(a.realizada)
  || (a.tipo === b.tipo ? 0 : a.tipo === "ENTRADA" ? -1 : 1)
  || a.numero.localeCompare(b.numero)
  || a.id.localeCompare(b.id);

/**
 * O extrato do período para as contas escolhidas (ids e/ou CONTA_EM_BRANCO).
 * - `contas`: TODAS as contas da empresa (a data do "(Em branco)" sai de todas, como no saldo da Parte 1);
 * - `realizados`: os movimentos realizados até o fim do período (desde o começo do saldo);
 * - `anteriores`: o realizado de antes do período já somado por dia (movimentosSomadosPorDia), só para o saldo anterior;
 * - `abertos`: as linhas em aberto (linhasEmAberto), de todas as datas.
 * O saldo final bate com saldosNoDia no último dia do período (o teste confere).
 */
export function montarExtrato(p: {
  contas: ContaDoExtrato[]; realizados: Movimento[]; abertos: LinhaExtrato[];
  dias: { de: string | null; ate: string | null }; escolhidas: ReadonlySet<string>;
  /**
   * Os realizados de ANTES do período já somados por conta e dia (lib/financeiro/movimentos-server ›
   * movimentosSomadosPorDia): só entram no saldo anterior, então não precisam vir um a um
   */
  anteriores?: readonly Pick<Movimento, "tipo" | "valor" | "dia" | "contaBancariaId">[];
  /** O saldo do "(Em branco)" antes do primeiro movimento dele (lib/financeiro/movimentos › abrirContas) */
  aberturaEmBranco?: AberturaEmBranco | null;
}): Extrato {
  const { contas, dias, escolhidas } = p;
  const escolhida = (contaBancariaId: string | null) => escolhidas.has(contaBancariaId ?? CONTA_EM_BRANCO);
  const todas = [...p.realizados.map(linhaRealizada), ...p.abertos];
  const doSaldo = [
    ...(p.anteriores ?? []),
    ...todas.filter(entraNoSaldo).map((l) => ({ tipo: l.tipo, valor: l.valor, dia: l.dia, contaBancariaId: l.contaBancariaId })),
  ];
  const somaEscolhidas = (dia: string) => {
    const s = saldosNoDia(contas, doSaldo, dia, p.aberturaEmBranco);
    return somaSaldos([...contas.filter((c) => escolhidas.has(c.id)).map((c) => s.porConta.get(c.id) ?? 0), escolhidas.has(CONTA_EM_BRANCO) ? s.emBranco : 0]);
  };
  // Sem começo (intervalo "até"): antes de tudo, só o saldo inicial das contas sem data (ele vale desde sempre)
  const saldoAnterior = somaEscolhidas(dias.de ? diaMais(dias.de, -1) : "");

  const inicio = new Map(contas.map((c) => [c.id, c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null]));
  const inicioEmBranco = p.aberturaEmBranco?.dia ?? inicioDoEmBranco(contas);
  // A linha mexe no saldo? A mesma regra de saldosNoDia: movimento de antes da data do saldo inicial já está nele
  const contaNoSaldo = (l: LinhaExtrato) => {
    if (l.origem === "SALDO_INICIAL") return true;
    if (!entraNoSaldo(l)) return false;
    if (!l.contaBancariaId) return !inicioEmBranco || l.dia >= inicioEmBranco;
    if (!inicio.has(l.contaBancariaId)) return false;
    const de = inicio.get(l.contaBancariaId);
    return !de || l.dia >= de;
  };

  const linhas = todas.filter((l) => escolhida(l.contaBancariaId) && noPeriodo(l.dia, dias));
  const abrir = (id: string | null, de: string | null | undefined, valor: unknown, descricao: string) => {
    const v = cent(valor);
    if (!de || !escolhida(id) || !noPeriodo(de, dias) || v === 0) return;
    linhas.push({
      id: `si-${id ?? CONTA_EM_BRANCO}`, origem: "SALDO_INICIAL", tipo: v >= 0 ? "ENTRADA" : "SAIDA", dia: de, valor: reais(Math.abs(v)), parcela: null,
      contaBancariaId: id, parcial: false, realizada: true, situacao: "SALDO_INICIAL", status: null,
      contaId: id ?? "", numero: "", descricao, nome: "", href: "",
      categoriaId: null, categoria: null, centroCustoId: null, saldo: 0,
    });
  };
  // Conta com movimento de antes da data do saldo inicial: a abertura é calculada (abrirContas)
  for (const c of contas) abrir(c.id, inicio.get(c.id), c.saldoInicial, `Saldo inicial ${c.abertura ? "calculado " : ""}de ${c.nome}`);
  if (p.aberturaEmBranco) abrir(null, p.aberturaEmBranco.dia, p.aberturaEmBranco.saldo, "Saldo inicial calculado sem conta financeira");
  linhas.sort(ordemLinha);

  let corrido = cent(saldoAnterior);
  for (const l of linhas) {
    l.movimentaSaldo = contaNoSaldo(l);
    if (l.movimentaSaldo) corrido += l.tipo === "ENTRADA" ? cent(l.valor) : -cent(l.valor);
    l.saldo = reais(corrido);
  }
  return { saldoAnterior, linhas, saldoFinal: reais(corrido), totais: totaisDasLinhas(linhas) };
}

/** O que a linha mostra e soma na lista: o valor ou, no filtro de categoria ou centro, a parte dele (a conta com rateio) */
export const valorNaLista = (l: Pick<LinhaExtrato, "valor" | "parte">) => l.parte ?? l.valor;

/** Os cards do Extrato: receitas e despesas, em aberto e realizadas, das linhas dadas (saldo inicial e transferência fora) */
export function totaisDasLinhas(linhas: readonly Pick<LinhaExtrato, "origem" | "tipo" | "realizada" | "valor" | "parte" | "agrupadas">[]): TotaisExtrato {
  const soma = { ra: [0, 0], rr: [0, 0], da: [0, 0], dr: [0, 0] };
  for (const l of linhas) {
    if (foraDosTotais(l)) continue;
    const k = l.tipo === "ENTRADA" ? (l.realizada ? "rr" : "ra") : (l.realizada ? "dr" : "da");
    soma[k][0] += cent(valorNaLista(l));
    soma[k][1] += l.agrupadas ?? 1;
  }
  const t = (k: keyof typeof soma) => ({ v: reais(soma[k][0]), q: soma[k][1] });
  const q = soma.ra[1] + soma.rr[1] + soma.da[1] + soma.dr[1];
  return {
    receitasEmAberto: t("ra"), receitasRealizadas: t("rr"), despesasEmAberto: t("da"), despesasRealizadas: t("dr"),
    total: { v: reais(soma.ra[0] + soma.rr[0] - soma.da[0] - soma.dr[0]), q },
  };
}

/**
 * Os cards acompanham a busca e os filtros (como no CA), menos o próprio card: clicar num card filtra a lista, e os
 * outros continuam com os valores deles.
 */
export function totaisDoFiltro(linhas: readonly LinhaExtrato[], f: FiltrosExtrato): TotaisExtrato {
  const semCard = { ...f, card: undefined };
  return totaisDasLinhas(linhas.filter((l) => linhaPassa(l, semCard)));
}

// ── Filtros da lista ───────────────────────────────────────────────────────────────────────

/** Os totais clicáveis (filtram a lista, como os cards das listas) */
export const CARDS_EXTRATO = ["RECEITAS_ABERTO", "RECEITAS_REALIZADAS", "DESPESAS_ABERTO", "DESPESAS_REALIZADAS"] as const;
export type CardExtrato = (typeof CARDS_EXTRATO)[number];

export interface FiltrosExtrato {
  busca?: string;
  card?: string;
  categoria?: string;
  centro?: string;
  situacao?: string;
  /** RECEITA | DESPESA | TRANSFERENCIA */
  tipo?: string;
  /** Cliente ou fornecedor (o nome) */
  pessoa?: string;
  /** Situação da conciliação (Parte 7): CONCILIADO | NAO_CONCILIADO */
  conciliacao?: string;
  /** Baixa (Mais filtros do CA): o dia em que foi pago ou recebido, de / até ("AAAA-MM-DD"); só as linhas realizadas */
  baixaDe?: string;
  baixaAte?: string;
  /** Valor em aberto, de / até (reais): só as linhas em aberto, pelo que falta */
  abertoMin?: string;
  abertoMax?: string;
  /** Valor pago/recebido, de / até (reais): só as linhas realizadas, pelo que entrou ou saiu */
  pagoMin?: string;
  pagoMax?: string;
  /** Forma de pagamento/recebimento gravada na conta (BOLETO, PIX…) */
  forma?: string;
  /** Origem do lançamento (ORIGENS_EXTRATO) */
  origem?: string;
  /** Previsão de pagamento/recebimento, de / até ("AAAA-MM-DD"): só as contas com previsão gravada */
  prevDe?: string;
  prevAte?: string;
  /** Recorrência: SIM (veio de uma repetição) | NAO */
  recorrencia?: string;
  /** Situação do agendamento: AGENDADO | NAO_AGENDADO */
  agendamento?: string;
  /** Data de cadastro da conta, de / até ("AAAA-MM-DD") */
  cadDe?: string;
  cadAte?: string;
  /** Vencimento original, de / até ("AAAA-MM-DD"): o vencimento de antes da primeira troca (ou o próprio, se nunca mudou) */
  vencOrigDe?: string;
  vencOrigAte?: string;
}

/** Os filtros de data e valor do Extrato (Mais filtros), na ordem da URL */
export const PARAMS_FAIXA_EXTRATO = ["baixaDe", "baixaAte", "abertoMin", "abertoMax", "pagoMin", "pagoMax"] as const;
/** Os filtros que olham a conta de onde a linha veio (DadosDoLancamento): os mesmos nomes da URL das listas */
export const PARAMS_LANCAMENTO_EXTRATO = ["forma", "origem", "prevDe", "prevAte", "recorrencia", "agendamento", "cadDe", "cadAte", "vencOrigDe", "vencOrigAte"] as const;

/** O dia na faixa ("AAAA-MM-DD"; os limites incluídos; sem limite, passa) */
const noIntervalo = (dia: string, de: string | undefined, ate: string | undefined) => (!de || dia >= de) && (!ate || dia <= ate);

/** A linha passa nos filtros do lançamento? (sem dados do lançamento, como a transferência, não passa em nenhum) */
function lancamentoPassa(d: DadosDoLancamento | undefined, f: FiltrosExtrato): boolean {
  if (!d) return false;
  if (f.forma && d.forma !== f.forma) return false;
  if (f.origem && d.origem !== f.origem) return false;
  if ((f.prevDe || f.prevAte) && (!d.previsao || !noIntervalo(d.previsao, f.prevDe, f.prevAte))) return false;
  if (f.recorrencia === "SIM" && !d.recorrente) return false;
  if (f.recorrencia === "NAO" && d.recorrente) return false;
  if (f.agendamento === "AGENDADO" && !d.agendado) return false;
  if (f.agendamento === "NAO_AGENDADO" && d.agendado) return false;
  if ((f.cadDe || f.cadAte) && !noIntervalo(d.cadastro, f.cadDe, f.cadAte)) return false;
  if ((f.vencOrigDe || f.vencOrigAte) && (!d.vencimentoOriginal || !noIntervalo(d.vencimentoOriginal, f.vencOrigDe, f.vencOrigAte))) return false;
  return true;
}

/** Um número da URL ("1500", "1500.5" ou "1.500,50"); vazio ou inválido = sem limite */
export function numeroDoFiltro(v: string | undefined): number | null {
  const s = v?.trim();
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : null;
}

/** O valor está na faixa (os limites incluídos; sem limite, passa) */
const naFaixa = (v: number, min: string | undefined, max: string | undefined) => {
  const de = numeroDoFiltro(min), ate = numeroDoFiltro(max);
  return (de == null || v >= de) && (ate == null || v <= ate);
};

/** Sem acento e em minúsculas, para a busca */
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A linha passa nos filtros da lista? (o período e a conta já escolheram as linhas) */
/** O tipo da linha no filtro "Tipo": RECEITA, DESPESA ou TRANSFERENCIA */
export const tipoDaLinha = (l: Pick<LinhaExtrato, "origem" | "tipo">): keyof typeof ROTULO_TIPO_EXTRATO =>
  ehTransferencia(l) ? "TRANSFERENCIA" : l.tipo === "ENTRADA" ? "RECEITA" : "DESPESA";

export const ROTULO_TIPO_EXTRATO = { RECEITA: "Receita", DESPESA: "Despesa", TRANSFERENCIA: "Transferência" } as const;

/** A etiqueta da transferência no resumo, como no Conta Azul (null = não é transferência) */
export const etiquetaDaLinha = (l: Pick<LinhaExtrato, "origem" | "tipo">) =>
  ehTransferencia(l) ? (l.tipo === "SAIDA" ? "Transferência de Saída" : "Transferência de Entrada") : null;

/** O cliente ou fornecedor da linha (a transferência não tem: o nome dela é o da outra conta) */
export const pessoaDaLinha = (l: Pick<LinhaExtrato, "origem" | "nome">) => (ehTransferencia(l) ? "" : l.nome);

/** O card da linha (null = nenhum: a transferência e o saldo inicial não são receita nem despesa) */
export const cardDaLinha = (l: Pick<LinhaExtrato, "origem" | "tipo" | "realizada">): CardExtrato | null =>
  foraDosTotais(l) ? null
    : l.tipo === "ENTRADA" ? (l.realizada ? "RECEITAS_REALIZADAS" : "RECEITAS_ABERTO") : (l.realizada ? "DESPESAS_REALIZADAS" : "DESPESAS_ABERTO");

export function linhaPassa(l: LinhaExtrato, f: FiltrosExtrato): boolean {
  const faixa = PARAMS_FAIXA_EXTRATO.some((k) => !!f[k]?.trim());
  const doLancamento = PARAMS_LANCAMENTO_EXTRATO.some((k) => !!f[k]?.trim());
  const algum = !!(f.busca?.trim() || f.card || f.categoria || f.centro || f.situacao || f.tipo || f.pessoa || f.conciliacao) || faixa || doLancamento;
  // O saldo inicial não é receita nem despesa: aparece só sem filtro
  if (l.origem === "SALDO_INICIAL") return !algum;
  // Baixa e os valores são de lançamento (receita ou despesa): a transferência fica de fora, como no Cliente/Fornecedor
  if (faixa && ehTransferencia(l)) return false;
  if (doLancamento && (ehTransferencia(l) || !lancamentoPassa(l.lancamento, f))) return false;
  if ((f.baixaDe || f.baixaAte) && (!l.realizada || (f.baixaDe && l.dia < f.baixaDe) || (f.baixaAte && l.dia > f.baixaAte))) return false;
  if ((f.abertoMin?.trim() || f.abertoMax?.trim()) && (l.realizada || !naFaixa(l.valor, f.abertoMin, f.abertoMax))) return false;
  if ((f.pagoMin?.trim() || f.pagoMax?.trim()) && (!l.realizada || !naFaixa(l.valor, f.pagoMin, f.pagoMax))) return false;
  if (f.card && cardDaLinha(l) !== f.card) return false;
  if (f.tipo && tipoDaLinha(l) !== f.tipo) return false;
  if (f.situacao && l.situacao !== f.situacao) return false;
  // A categoria e o centro pedidos em linhas diferentes do rateio: nada da conta é dos dois
  if (!passaClassificacao(l, f) || l.parte === 0) return false;
  if (f.conciliacao && !!l.conciliada !== (f.conciliacao === "CONCILIADO")) return false;
  // Na transferência, o nome é o da outra conta, não um cliente ou fornecedor
  if (f.pessoa && (ehTransferencia(l) || l.nome !== f.pessoa)) return false;
  const q = normal(f.busca?.trim() ?? "");
  // O texto, ou o valor da linha ("1.234,56"), como no Conta Azul
  if (q && !normal(`${l.numero} ${l.descricao} ${l.nome}`).includes(q) && valorPesquisado(f.busca) !== Math.round(Math.abs(l.valor) * 100) / 100) return false;
  return true;
}

/**
 * As escolhidas da URL (`contas=id1,id2,branco`); sem o parâmetro, todas as contas e o "(Em branco)", também as
 * inativadas: o que passou pela conta encerrada continua no mês em que aconteceu, no Extrato, no Fluxo de caixa (diário,
 * mensal e por categoria) e na Visão de caixa, como no Conta Azul, que mantém a conta "(Encerrada)" nos lançamentos
 * baixados. A conta só se inativa com saldo zero (D-15), então o saldo final não muda. Caçada FI4-4: UMA
 * conta pedida sozinha vale mesmo inativa: é o Exportar e o Imprimir da aba Movimentações do detalhe da conta, que mostra
 * o histórico dela (a tela usa `contaTravada`; antes o arquivo saía vazio, com totais 0,00, e a tela com as linhas)
 */
export function contasEscolhidas(param: string | undefined, contas: Pick<ContaDoExtrato, "id" | "ativo">[]): Set<string> {
  const ativas = contas.filter((c) => c.ativo).map((c) => c.id);
  if (!param?.trim()) return new Set([...contas.map((c) => c.id), CONTA_EM_BRANCO]);
  const so = param.trim();
  if (contas.some((c) => c.id === so && !c.ativo)) return new Set([so]);
  const validas = new Set([...ativas, CONTA_EM_BRANCO]);
  return new Set(param.split(",").map((s) => s.trim()).filter((s) => validas.has(s)));
}

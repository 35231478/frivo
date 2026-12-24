/**
 * Movimentos de dinheiro: a lista única de onde saem o saldo das contas, o Realizado do fluxo de caixa e, depois,
 * o extrato (docs/fluxo-extrato/proposta.md, Parte 1). Regras puras (sem Prisma): o servidor
 * (movimentos-server) busca só da empresa e passa por aqui; os testes usam as MESMAS funções.
 *
 * O que é movimento (realizado):
 *  - RECEBIMENTO: cada recebimento de conta a receber, não estornado, de conta não cancelada e não excluída, pelo
 *    dinheiro que entrou (o servidor manda o valor com juros e multa, menos o desconto), na data dele;
 *  - RECEBIDA_ANTIGA: conta RECEBIDA de antes dos recebimentos (sem nenhum gravado), pelo valor, na data de
 *    recebimento. Não diz em que conta caiu: fica sem conta;
 *  - PAGAMENTO: cada pagamento de conta a pagar, não estornado, de conta não cancelada, na data dele;
 *  - TRANSFERENCIA: cada transferência entre contas não excluída vira dois movimentos na data dela: a saída na conta
 *    de origem e a entrada na de destino (Parte 3). Não é receita nem despesa: com as duas contas, se anulam.
 *
 * A conta bancária de cada movimento é a gravada nele; sem conta = "(Em branco)", como no Conta Azul (pergunta 2 do
 * docs/fluxo-extrato/perguntas.md). Nada é adivinhado nem gravado aqui.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { numeroNoConjunto } from "@/lib/financeiro/parcelas";
import { serieDaConta, type ContaDaSerie } from "@/lib/financeiro/serie";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

/** Dias civis inclusivos do período ("AAAA-MM-DD"); null = sem limite */
export type DiasPeriodo = { de: string | null; ate: string | null } | null;

export const noPeriodo = (dia: string, dias: DiasPeriodo) => !dias || ((!dias.de || dia >= dias.de) && (!dias.ate || dia <= dias.ate));

/** A ordem de dois dias "AAAA-MM-DD" (só números: a ordem do texto é a do calendário, sem o custo do localeCompare) */
export const compararDia = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const hrefContaPagar = (id: string) => `/financeiro/contas-pagar/${id}`;
/**
 * PR C: a lista com o painel "Detalhes da despesa" aberto (o `hrefContaPagar` continua valendo: a página da conta
 * leva para cá)
 */
export const hrefDetalhePagar = (id: string) => `/financeiro/contas-pagar?conta=${id}`;

/** Categoria (o id; nas contas a receber antigas, o nome em texto) e centro de custo da conta de onde o movimento veio */
export interface Classificacao extends ContaDaSerie {
  categoriaId?: string | null;
  categoria?: string | null;
  centroCustoId?: string | null;
}
const classificacao = (c: Classificacao) => ({
  categoriaId: c.categoriaId ?? null, categoria: c.categoria ?? null, centroCustoId: c.centroCustoId ?? null,
  // Número da parcela (18/12): parcelado, repetição ou contrato ("7/12"; sem fim, "7")
  parcela: numeroNoConjunto(serieDaConta(c)),
});

/** Um recebimento de conta a receber (ContaReceberRecebimento) */
export interface RecebimentoCaixa {
  id: string;
  /** O dinheiro que entrou (dinheiroDoRecebimento) */
  valor: unknown;
  /** A tarifa do banco já descontada do valor */
  tarifa?: number;
  /** Dia do recebimento (dia civil gravado à meia-noite UTC; com hora, vale o dia em Brasília) */
  data: Date | string;
  estornadoEm?: Date | string | null;
  /** A conta bancária em que o dinheiro caiu (null = sem conta) */
  contaBancariaId?: string | null;
  conta: { id: string; numero: string; descricao: string; valor: unknown; status: string; excluidaEm?: Date | string | null; nome: string } & Classificacao;
}
/** Conta RECEBIDA antiga (antes dos recebimentos: valorRecebido 0): o recebido é o valor, na data de recebimento */
export interface RecebidaAntigaCaixa {
  id: string; numero: string; descricao: string; valor: unknown; status: string; valorRecebido: unknown;
  dataRecebimento: Date | string | null; excluidaEm?: Date | string | null; nome: string;
  categoriaId?: string | null; categoria?: string | null; centroCustoId?: string | null;
  parcelaNumero?: number | null; parcelaTotal?: number | null;
}
/** Um pagamento de conta a pagar (PagamentoContaPagar) */
export interface PagamentoCaixa {
  id: string;
  valor: unknown;
  dataPagamento: Date | string;
  estornadoEm?: Date | string | null;
  /** A conta bancária de onde o dinheiro saiu (null = sem conta: os pagamentos de antes do P0 do pagar) */
  contaBancariaId?: string | null;
  conta: { id: string; numero: string; descricao: string; valorTotal: unknown; status: string; nome: string } & Classificacao;
}

/** Uma transferência entre contas da empresa (TransferenciaConta) */
export interface TransferenciaCaixa {
  id: string;
  valor: unknown;
  /** Dia da transferência (dia civil gravado à meia-noite UTC) */
  data: Date | string;
  descricao: string;
  excluidaEm?: Date | string | null;
  contaOrigemId: string;
  contaDestinoId: string;
  /** O nome das duas contas (o resumo da linha diz para onde foi e de onde veio) */
  origemNome: string;
  destinoNome: string;
}

/** O que o servidor busca: as fontes do dinheiro que se mexeu */
export interface FontesRealizado {
  recebimentos: RecebimentoCaixa[];
  antigas: RecebidaAntigaCaixa[];
  pagamentos: PagamentoCaixa[];
  /** As transferências entre contas (sem elas, nenhuma) */
  transferencias?: TransferenciaCaixa[];
}

/** O recebimento entra no caixa? Estornado não entrou; conta cancelada ou excluída fica fora */
export const recebimentoValendo = (r: Pick<RecebimentoCaixa, "estornadoEm" | "conta">) =>
  !r.estornadoEm && r.conta.status !== "CANCELADO" && !r.conta.excluidaEm;
/** A recebida antiga entra no caixa? Só RECEBIDO sem recebimento gravado, com data, não excluída */
export const recebidaAntigaValendo = (c: RecebidaAntigaCaixa) =>
  c.status === "RECEBIDO" && cent(c.valorRecebido) === 0 && !!c.dataRecebimento && !c.excluidaEm;
/** O pagamento sai do caixa? Estornado não saiu; conta cancelada fica fora */
export const pagamentoValendo = (p: Pick<PagamentoCaixa, "estornadoEm" | "conta">) => !p.estornadoEm && p.conta.status !== "CANCELADO";

/** A transferência entra nas somas? Excluída não */
export const transferenciaValendo = (t: Pick<TransferenciaCaixa, "excluidaEm">) => !t.excluidaEm;

export type OrigemMovimento = "RECEBIMENTO" | "RECEBIDA_ANTIGA" | "PAGAMENTO" | "TRANSFERENCIA";

/** O movimento é uma transferência entre contas (não é receita nem despesa) */
export const ehTransferencia = (m: { origem: string }) => m.origem === "TRANSFERENCIA";

export interface Movimento {
  /** "r-", "a-", "p-", "ts-" (saída) ou "te-" (entrada) e o id do registro */
  id: string;
  origem: OrigemMovimento;
  tipo: "ENTRADA" | "SAIDA";
  /** "AAAA-MM-DD": o dia em que o dinheiro se mexeu (em Brasília) */
  dia: string;
  /** Sempre positivo; o tipo diz se entrou ou saiu */
  valor: number;
  /** A conta bancária; null = "(Em branco)" */
  contaBancariaId: string | null;
  /** Pagou ou recebeu só parte da conta */
  parcial: boolean;
  /** A conta a receber ou a pagar de onde veio (na transferência, o id dela) */
  contaId: string;
  numero: string;
  descricao: string;
  /** Cliente (entrada) ou fornecedor (saída); na transferência, a outra conta */
  nome: string;
  href: string;
  /** Quantos lançamentos a linha "Folha de pagamento" junta (sigilo-folha) */
  agrupadas?: number;
  /** Da conta de onde veio (filtros do extrato) */
  categoriaId: string | null;
  categoria: string | null;
  centroCustoId: string | null;
  /** "2/3" da parcela (null = sem parcela) */
  parcela: string | null;
}

/**
 * Os movimentos realizados do período (null = todos), na ordem do dia; no mesmo dia, entradas antes das saídas.
 */
export function movimentosRealizados(e: FontesRealizado, dias: DiasPeriodo = null): Movimento[] {
  const lista: Movimento[] = [];
  for (const r of e.recebimentos) {
    if (!recebimentoValendo(r)) continue;
    const dia = chaveDiaCivil(r.data);
    if (!noPeriodo(dia, dias)) continue;
    lista.push({
      id: `r-${r.id}`, origem: "RECEBIMENTO", tipo: "ENTRADA", dia, valor: reais(cent(r.valor)), contaBancariaId: r.contaBancariaId ?? null,
      parcial: cent(r.valor) < cent(r.conta.valor),
      contaId: r.conta.id, numero: r.conta.numero, descricao: r.conta.descricao, nome: r.conta.nome, href: hrefContaReceber(r.conta.id),
      ...classificacao(r.conta),
    });
  }
  for (const c of e.antigas) {
    if (!recebidaAntigaValendo(c)) continue;
    const dia = chaveDiaCivil(c.dataRecebimento!);
    if (!noPeriodo(dia, dias)) continue;
    lista.push({
      id: `a-${c.id}`, origem: "RECEBIDA_ANTIGA", tipo: "ENTRADA", dia, valor: reais(cent(c.valor)), contaBancariaId: null, parcial: false,
      contaId: c.id, numero: c.numero, descricao: c.descricao, nome: c.nome, href: hrefContaReceber(c.id),
      ...classificacao(c),
    });
  }
  for (const p of e.pagamentos) {
    if (!pagamentoValendo(p)) continue;
    const dia = chaveDiaCivil(p.dataPagamento);
    if (!noPeriodo(dia, dias)) continue;
    lista.push({
      id: `p-${p.id}`, origem: "PAGAMENTO", tipo: "SAIDA", dia, valor: reais(cent(p.valor)), contaBancariaId: p.contaBancariaId ?? null,
      parcial: cent(p.valor) < cent(p.conta.valorTotal),
      contaId: p.conta.id, numero: p.conta.numero, descricao: p.conta.descricao, nome: p.conta.nome, href: hrefContaPagar(p.conta.id),
      ...classificacao(p.conta),
    });
  }
  for (const t of e.transferencias ?? []) {
    if (!transferenciaValendo(t)) continue;
    const dia = chaveDiaCivil(t.data);
    if (!noPeriodo(dia, dias)) continue;
    const comum = {
      origem: "TRANSFERENCIA" as const, dia, valor: reais(cent(t.valor)), parcial: false, contaId: t.id, numero: "", descricao: t.descricao, href: "",
      categoriaId: null, categoria: null, centroCustoId: null, parcela: null,
    };
    lista.push({ ...comum, id: `ts-${t.id}`, tipo: "SAIDA", contaBancariaId: t.contaOrigemId, nome: t.destinoNome });
    lista.push({ ...comum, id: `te-${t.id}`, tipo: "ENTRADA", contaBancariaId: t.contaDestinoId, nome: t.origemNome });
  }
  return lista.sort((a, b) => compararDia(a.dia, b.dia) || (a.tipo === b.tipo ? 0 : a.tipo === "ENTRADA" ? -1 : 1) || a.numero.localeCompare(b.numero));
}

/** Entradas, saídas e saldo de uma lista de movimentos (em centavos: a soma bate com a lista) */
export function totaisDosMovimentos(movimentos: Pick<Movimento, "tipo" | "valor">[]) {
  let ent = 0, sai = 0;
  for (const m of movimentos) {
    if (m.tipo === "ENTRADA") ent += cent(m.valor);
    else sai += cent(m.valor);
  }
  return { entradas: reais(ent), saidas: reais(sai), saldo: reais(ent - sai) };
}

// ── Saldo ──────────────────────────────────────────────────────────────────────────────────

/** Uma conta bancária para o saldo: o saldo inicial do cadastro e a data dele */
export interface ContaParaSaldo {
  id: string;
  saldoInicial: unknown;
  saldoInicialEm: Date | string | null;
}

export interface Saldos {
  /** O saldo de cada conta no dia */
  porConta: Map<string, number>;
  /** O saldo dos movimentos sem conta ("(Em branco)") no dia */
  emBranco: number;
  /** De quando o "(Em branco)" é contado (null = desde o primeiro movimento) */
  inicioEmBranco: string | null;
}

/**
 * De quando os movimentos sem conta entram no saldo: da data de saldo inicial mais antiga das contas da empresa, que
 * é quando a empresa começou a acompanhar o saldo no Frivo. Sem nenhuma data, desde o primeiro movimento. Antes
 * disso, o saldo inicial de cada conta já conta o que aconteceu. Regra num lugar só: se a resposta da pergunta 2 for
 * outra, muda aqui.
 */
export function inicioDoEmBranco(contas: Pick<ContaParaSaldo, "saldoInicialEm">[]): string | null {
  const datas = contas.map((c) => (c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null)).filter((d): d is string => !!d).sort();
  return datas[0] ?? null;
}

/** O saldo do "(Em branco)" antes do primeiro movimento sem conta, quando há movimento de antes de `inicioDoEmBranco` */
export interface AberturaEmBranco { dia: string; saldo: number }

/**
 * A abertura das contas que têm movimento de ANTES da data do saldo inicial (histórico importado, baixa com data
 * antiga). O saldo inicial informado vale na data dele e não muda; para trás, a conta abre no primeiro movimento com o
 * saldo inicial menos o que se mexeu até a data dele. Assim o que entrou e saiu conta no mês em que aconteceu, o saldo
 * de cada mês fecha (saldo anterior + recebimentos − pagamentos) e o saldo da data do saldo inicial em diante é o mesmo.
 * Sem movimento anterior, a conta volta como veio. `anteriores`: os movimentos (ou as somas por dia) até a véspera da
 * data de saldo inicial mais recente. O "(Em branco)" segue a mesma regra, a partir de `inicioDoEmBranco`.
 */
export function abrirContas<C extends ContaParaSaldo>(
  contas: readonly C[], anteriores: readonly Pick<Movimento, "tipo" | "valor" | "dia" | "contaBancariaId">[],
): { contas: (C & { abertura?: true })[]; emBranco: AberturaEmBranco | null } {
  const inicio = new Map(contas.map((c) => [c.id, c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null]));
  const inicioEmBranco = inicioDoEmBranco([...contas]);
  const antes = new Map<string | null, { dia: string; c: number }>();
  for (const m of anteriores) {
    const de = m.contaBancariaId ? inicio.get(m.contaBancariaId) : inicioEmBranco;
    if (!de || m.dia >= de) continue;
    const a = antes.get(m.contaBancariaId) ?? { dia: m.dia, c: 0 };
    antes.set(m.contaBancariaId, { dia: m.dia < a.dia ? m.dia : a.dia, c: a.c + (m.tipo === "ENTRADA" ? 1 : -1) * cent(m.valor) });
  }
  const branco = antes.get(null);
  return {
    contas: contas.map((c) => {
      const a = antes.get(c.id);
      return a ? { ...c, saldoInicial: reais(cent(c.saldoInicial) - a.c), saldoInicialEm: a.dia, abertura: true as const } : c;
    }),
    emBranco: branco ? { dia: branco.dia, saldo: reais(-branco.c) } : null,
  };
}

/**
 * O saldo de cada conta no fim do dia `dia` ("AAAA-MM-DD"): o saldo inicial do cadastro (quando a data dele já
 * chegou) mais os movimentos realizados da conta desde essa data até o dia. Sem data de saldo inicial, desde o
 * primeiro movimento. Os movimentos sem conta somam no "(Em branco)", desde `inicioDoEmBranco`. Movimento de uma
 * conta que não está na lista fica fora (o servidor só manda as contas da empresa).
 */
export function saldosNoDia(contas: ContaParaSaldo[], movimentos: Pick<Movimento, "tipo" | "valor" | "dia" | "contaBancariaId">[], dia: string, aberturaEmBranco: AberturaEmBranco | null = null): Saldos {
  const inicio = new Map(contas.map((c) => [c.id, c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null]));
  const soma = new Map(contas.map((c) => {
    const de = inicio.get(c.id);
    return [c.id, !de || de <= dia ? cent(c.saldoInicial) : 0];
  }));
  const inicioEmBranco = aberturaEmBranco?.dia ?? inicioDoEmBranco(contas);
  let branco = aberturaEmBranco && aberturaEmBranco.dia <= dia ? cent(aberturaEmBranco.saldo) : 0;
  for (const m of movimentos) {
    if (m.dia > dia) continue;
    const v = (m.tipo === "ENTRADA" ? 1 : -1) * cent(m.valor);
    if (!m.contaBancariaId) {
      if (!inicioEmBranco || m.dia >= inicioEmBranco) branco += v;
      continue;
    }
    if (!soma.has(m.contaBancariaId)) continue;
    const de = inicio.get(m.contaBancariaId);
    if (de && m.dia < de) continue;
    soma.set(m.contaBancariaId, soma.get(m.contaBancariaId)! + v);
  }
  return { porConta: new Map([...soma].map(([id, c]) => [id, reais(c)])), emBranco: reais(branco), inicioEmBranco };
}

/** Soma de saldos em centavos (o total bate com as parcelas mostradas) */
export const somaSaldos = (valores: number[]) => reais(valores.reduce((s, v) => s + cent(v), 0));

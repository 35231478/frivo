/**
 * Extrato de movimentações (docs/fluxo-extrato/proposta.md, Parte 2): regras puras. O servidor (extrato-server)
 * busca só da empresa e passa por aqui; a tela, o Exportar, o Imprimir e os testes usam as MESMAS funções.
 *
 * Uma linha por movimento:
 *  - REALIZADA: cada recebimento e pagamento (lib/financeiro/movimentos), na data do dinheiro;
 *  - EM ABERTO: o que falta de cada conta a receber e a pagar em aberto, na data do vencimento (a previsão, quando
 *    existir, entra no lugar dele). A conta paga em parte aparece duas vezes: o pagamento e o saldo;
 *  - SALDO INICIAL: o saldo inicial de uma conta, no dia dele, quando o dia cai no período (não é receita nem despesa).
 *
 * Saldo: corre na ordem das linhas a partir do saldo do dia anterior ao período (a regra de saldosNoDia, Parte 1).
 * A linha em aberto soma no saldo projetado. A vencida em aberto entra no dia de hoje (pergunta 1 do
 * docs/fluxo-extrato/perguntas.md): ela aparece no período de hoje, com a data do vencimento e o selo "Vencido".
 * Os filtros da lista (busca, categoria, situação…) só escondem linhas: o saldo de cada linha é sempre o da conta.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import { diaMais } from "@/lib/periodo";
import { hrefContaPagar, inicioDoEmBranco, noPeriodo, saldosNoDia, somaSaldos, type ContaParaSaldo, type Movimento, type OrigemMovimento } from "@/lib/financeiro/movimentos";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

/** "(Em branco)" no seletor de conta e na URL: os movimentos sem conta */
export const CONTA_EM_BRANCO = "branco";

/** Conta a receber em aberto: a cobrança (parcela, sem o lançamento parcelado) que ainda tem saldo */
export interface ReceberEmAberto {
  id: string; numero: string; descricao: string; nome: string;
  valor: unknown; valorRecebido: unknown; status: string;
  dataVencimento: Date | string | null; excluidaEm?: Date | string | null;
  contaBancariaId: string | null;
  categoriaId?: string | null; categoria?: string | null; centroCustoId?: string | null;
}
/** Conta a pagar em aberto, pelo que falta pagar */
export interface PagarEmAberto {
  id: string; numero: string; descricao: string; nome: string;
  valorTotal: unknown; saldoRestante: unknown; status: string;
  dataVencimento: Date | string | null;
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

export type SituacaoExtrato = "RECEBIDO" | "PAGO" | "PREVISTO" | "A_VENCER" | "VENCE_HOJE" | "VENCIDO" | "SALDO_INICIAL";
export const ROTULO_SITUACAO_EXTRATO: Record<SituacaoExtrato, string> = {
  RECEBIDO: "Recebido", PAGO: "Pago", A_VENCER: "A vencer", VENCE_HOJE: "Vence hoje", VENCIDO: "Vencido", PREVISTO: "Previsto",
  SALDO_INICIAL: "Saldo inicial",
};
export type OrigemLinha = OrigemMovimento | "RECEBER" | "PAGAR" | "SALDO_INICIAL";

export interface LinhaExtrato extends Omit<Movimento, "origem"> {
  origem: OrigemLinha;
  /** Já aconteceu (o dinheiro se mexeu); em aberto = projetado */
  realizada: boolean;
  /** Onde a linha entra no saldo e no período: o dia dela; a vencida em aberto, hoje */
  diaSaldo: string;
  situacao: SituacaoExtrato;
  /** O status gravado da conta em aberto (o selo da lista de cada uma) */
  status: string | null;
  /** O saldo depois desta linha (só das contas escolhidas) */
  saldo: number;
}

/** A situação de uma linha em aberto pelo dia (Vencido, Vence hoje, A vencer); previsão de contrato: Previsto */
export function situacaoEmAberto(dia: string, hoje: string, status?: string): SituacaoExtrato {
  if (status === "PREVISTO") return "PREVISTO";
  return dia < hoje ? "VENCIDO" : dia === hoje ? "VENCE_HOJE" : "A_VENCER";
}

/** As linhas em aberto (sem saldo ainda), de todas as datas */
export function linhasEmAberto(e: { receber: ReceberEmAberto[]; pagar: PagarEmAberto[] }, hoje: string): LinhaExtrato[] {
  const lista: LinhaExtrato[] = [];
  for (const c of e.receber) {
    if (!receberEmAbertoValendo(c)) continue;
    const dia = chaveDiaCivil(c.dataVencimento!);
    lista.push({
      id: `ar-${c.id}`, origem: "RECEBER", tipo: "ENTRADA", dia, diaSaldo: dia < hoje ? hoje : dia, valor: reais(saldoReceber(c)),
      contaBancariaId: c.contaBancariaId ?? null, parcial: cent(c.valorRecebido) > 0, realizada: false,
      situacao: situacaoEmAberto(dia, hoje, c.status), status: c.status,
      contaId: c.id, numero: c.numero, descricao: c.descricao, nome: c.nome, href: hrefContaReceber(c.id),
      categoriaId: c.categoriaId ?? null, categoria: c.categoria ?? null, centroCustoId: c.centroCustoId ?? null, saldo: 0,
    });
  }
  for (const c of e.pagar) {
    if (!pagarEmAbertoValendo(c)) continue;
    const dia = chaveDiaCivil(c.dataVencimento!);
    lista.push({
      id: `ap-${c.id}`, origem: "PAGAR", tipo: "SAIDA", dia, diaSaldo: dia < hoje ? hoje : dia, valor: reais(cent(c.saldoRestante)),
      contaBancariaId: c.contaBancariaId ?? null, parcial: cent(c.saldoRestante) < cent(c.valorTotal), realizada: false,
      situacao: situacaoEmAberto(dia, hoje), status: c.status,
      contaId: c.id, numero: c.numero, descricao: c.descricao, nome: c.nome, href: hrefContaPagar(c.id),
      categoriaId: c.categoriaId ?? null, categoria: null, centroCustoId: c.centroCustoId ?? null, saldo: 0,
    });
  }
  return lista;
}

/** Um movimento realizado como linha do extrato */
export const linhaRealizada = (m: Movimento): LinhaExtrato => ({
  ...m, realizada: true, diaSaldo: m.dia, situacao: m.tipo === "ENTRADA" ? "RECEBIDO" : "PAGO", status: null, saldo: 0,
});

export interface ContaDoExtrato extends ContaParaSaldo {
  nome: string;
  ativo: boolean;
}

export interface TotaisExtrato {
  receitasEmAberto: { v: number; q: number };
  receitasRealizadas: { v: number; q: number };
  despesasEmAberto: { v: number; q: number };
  despesasRealizadas: { v: number; q: number };
  /** Receitas menos despesas, em aberto e realizadas (saldo inicial fica fora: não é receita nem despesa) */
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
  a.diaSaldo.localeCompare(b.diaSaldo)
  || (ORDEM_ORIGEM[a.origem] ?? 1) - (ORDEM_ORIGEM[b.origem] ?? 1)
  || Number(b.realizada) - Number(a.realizada)
  || (a.tipo === b.tipo ? 0 : a.tipo === "ENTRADA" ? -1 : 1)
  || a.dia.localeCompare(b.dia)
  || a.numero.localeCompare(b.numero)
  || a.id.localeCompare(b.id);

/**
 * O extrato do período para as contas escolhidas (ids e/ou CONTA_EM_BRANCO).
 * - `contas`: TODAS as contas da empresa (a data do "(Em branco)" sai de todas, como no saldo da Parte 1);
 * - `realizados`: os movimentos realizados até o fim do período (desde o começo do saldo);
 * - `abertos`: as linhas em aberto (linhasEmAberto), de todas as datas.
 * O saldo final bate com saldosNoDia no último dia do período (o teste confere).
 */
export function montarExtrato(p: {
  contas: ContaDoExtrato[]; realizados: Movimento[]; abertos: LinhaExtrato[];
  dias: { de: string | null; ate: string | null }; escolhidas: ReadonlySet<string>;
}): Extrato {
  const { contas, dias, escolhidas } = p;
  const escolhida = (contaBancariaId: string | null) => escolhidas.has(contaBancariaId ?? CONTA_EM_BRANCO);
  const todas = [...p.realizados.map(linhaRealizada), ...p.abertos];
  const doSaldo = todas.map((l) => ({ tipo: l.tipo, valor: l.valor, dia: l.diaSaldo, contaBancariaId: l.contaBancariaId }));
  const somaEscolhidas = (dia: string) => {
    const s = saldosNoDia(contas, doSaldo, dia);
    return somaSaldos([...contas.filter((c) => escolhidas.has(c.id)).map((c) => s.porConta.get(c.id) ?? 0), escolhidas.has(CONTA_EM_BRANCO) ? s.emBranco : 0]);
  };
  // Sem começo (intervalo "até"): antes de tudo, só o saldo inicial das contas sem data (ele vale desde sempre)
  const saldoAnterior = somaEscolhidas(dias.de ? diaMais(dias.de, -1) : "");

  const inicio = new Map(contas.map((c) => [c.id, c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null]));
  const inicioEmBranco = inicioDoEmBranco(contas);
  // A linha mexe no saldo? A mesma regra de saldosNoDia: movimento de antes da data do saldo inicial já está nele
  const contaNoSaldo = (l: LinhaExtrato) => {
    if (l.origem === "SALDO_INICIAL") return true;
    if (!l.contaBancariaId) return !inicioEmBranco || l.diaSaldo >= inicioEmBranco;
    if (!inicio.has(l.contaBancariaId)) return false;
    const de = inicio.get(l.contaBancariaId);
    return !de || l.diaSaldo >= de;
  };

  const linhas = todas.filter((l) => escolhida(l.contaBancariaId) && noPeriodo(l.diaSaldo, dias));
  for (const c of contas) {
    const de = inicio.get(c.id);
    if (!de || !escolhidas.has(c.id) || !noPeriodo(de, dias) || cent(c.saldoInicial) === 0) continue;
    const v = cent(c.saldoInicial);
    linhas.push({
      id: `si-${c.id}`, origem: "SALDO_INICIAL", tipo: v >= 0 ? "ENTRADA" : "SAIDA", dia: de, diaSaldo: de, valor: reais(Math.abs(v)),
      contaBancariaId: c.id, parcial: false, realizada: true, situacao: "SALDO_INICIAL", status: null,
      contaId: c.id, numero: "", descricao: `Saldo inicial de ${c.nome}`, nome: "", href: "",
      categoriaId: null, categoria: null, centroCustoId: null, saldo: 0,
    });
  }
  linhas.sort(ordemLinha);

  let corrido = cent(saldoAnterior);
  const soma = { ra: [0, 0], rr: [0, 0], da: [0, 0], dr: [0, 0] };
  for (const l of linhas) {
    const v = cent(l.valor);
    if (contaNoSaldo(l)) corrido += l.tipo === "ENTRADA" ? v : -v;
    l.saldo = reais(corrido);
    if (l.origem === "SALDO_INICIAL") continue;
    const k = l.tipo === "ENTRADA" ? (l.realizada ? "rr" : "ra") : (l.realizada ? "dr" : "da");
    soma[k][0] += v;
    soma[k][1] += 1;
  }
  const t = (k: keyof typeof soma) => ({ v: reais(soma[k][0]), q: soma[k][1] });
  const q = soma.ra[1] + soma.rr[1] + soma.da[1] + soma.dr[1];
  return {
    saldoAnterior, linhas, saldoFinal: reais(corrido),
    totais: {
      receitasEmAberto: t("ra"), receitasRealizadas: t("rr"), despesasEmAberto: t("da"), despesasRealizadas: t("dr"),
      total: { v: reais(soma.ra[0] + soma.rr[0] - soma.da[0] - soma.dr[0]), q },
    },
  };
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
  /** RECEITA | DESPESA */
  tipo?: string;
}

/** Sem acento e em minúsculas, para a busca */
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A linha passa nos filtros da lista? (o período e a conta já escolheram as linhas) */
export function linhaPassa(l: LinhaExtrato, f: FiltrosExtrato): boolean {
  const algum = !!(f.busca?.trim() || f.card || f.categoria || f.centro || f.situacao || f.tipo);
  // O saldo inicial não é receita nem despesa: aparece só sem filtro
  if (l.origem === "SALDO_INICIAL") return !algum;
  if (f.card) {
    const card = l.tipo === "ENTRADA" ? (l.realizada ? "RECEITAS_REALIZADAS" : "RECEITAS_ABERTO") : (l.realizada ? "DESPESAS_REALIZADAS" : "DESPESAS_ABERTO");
    if (card !== f.card) return false;
  }
  if (f.tipo && (f.tipo === "RECEITA") !== (l.tipo === "ENTRADA")) return false;
  if (f.situacao && l.situacao !== f.situacao) return false;
  if (f.categoria && l.categoriaId !== f.categoria) return false;
  if (f.centro && l.centroCustoId !== f.centro) return false;
  const q = normal(f.busca?.trim() ?? "");
  if (q && !normal(`${l.numero} ${l.descricao} ${l.nome}`).includes(q)) return false;
  return true;
}

/** As escolhidas da URL (`contas=id1,id2,branco`); sem o parâmetro, as contas ativas e o "(Em branco)" */
export function contasEscolhidas(param: string | undefined, contas: Pick<ContaDoExtrato, "id" | "ativo">[]): Set<string> {
  const ativas = contas.filter((c) => c.ativo).map((c) => c.id);
  if (!param?.trim()) return new Set([...ativas, CONTA_EM_BRANCO]);
  const validas = new Set([...ativas, CONTA_EM_BRANCO]);
  return new Set(param.split(",").map((s) => s.trim()).filter((s) => validas.has(s)));
}

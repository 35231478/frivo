/**
 * Visão de competência (docs/fluxo-extrato/proposta.md, Parte 5): regras puras (sem Prisma). Uma linha por lançamento,
 * na data a que a receita ou a despesa pertence, não na do dinheiro. O servidor (competencia-server) busca só da
 * empresa e passa por aqui; a tela, o Exportar, o Imprimir e os testes usam as MESMAS funções.
 *
 * Quais lançamentos:
 *  - RECEITA: a conta a receber avulsa ou o lançamento parcelado uma vez só ("3x", com a soma das parcelas
 *    não canceladas; as parcelas não entram). Ficam fora a cancelada, a excluída e a renegociação (vale a cobrança original, como no total do receber);
 *  - DESPESA: a conta a pagar não cancelada; a da repetição, cada ocorrência; a parcelada (P1 do pagar) uma vez só,
 *    pela 1ª parcela, que é o lançamento ("3x", com a soma das parcelas não canceladas, mesmo com a 1ª cancelada);
 *    a da compra (nota ou recebimento), também uma vez só: as parcelas dela viram uma linha (juntarParcelasDaCompra);
 *  - ENCARGO DA BAIXA (22/12, como no Conta Azul): o lançamento vale pelo valor dele; juros, multa, desconto e tarifa são
 *    linhas à parte, na data da baixa e na categoria padrão de cada um (lib/financeiro/encargos-baixa).
 *
 * A data (nada é gravado nas contas antigas):
 *  - receita: a data de competência; sem ela, o vencimento (a regra do receber); sem os dois, o dia em que foi criada;
 *  - despesa: a data de competência (P1 do pagar); sem ela, com o mês de referência (a repetição), o dia do
 *    vencimento dentro daquele mês; sem os dois, o vencimento.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { passaClassificacao, type ClassificacaoRateio } from "@/lib/financeiro/rateio-filtro";
import { compararTexto } from "@/lib/ordem-texto";
import { compararDia, hrefContaPagar, noPeriodo, type DiasPeriodo } from "@/lib/financeiro/movimentos";
import { ladoDoEncargo, rotuloEncargo, type OperacaoEncargo } from "@/lib/financeiro/encargos-baixa";
import type { MudancaDeCompetencia } from "@/lib/financeiro/renegociacao-competencia";
import { juntarFolhaDaCompetencia, separarParteDaFolha } from "@/lib/financeiro/sigilo-folha";
import type { LinhaRateio } from "@/lib/financeiro/rateio";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

/** A origem do lançamento com os nomes do Conta Azul */
export const ORIGENS_COMPETENCIA = ["VENDA", "COMPRA", "LANCAMENTO"] as const;
export type OrigemCompetencia = (typeof ORIGENS_COMPETENCIA)[number];
export const ROTULO_ORIGEM_COMPETENCIA: Record<OrigemCompetencia, string> = {
  VENDA: "Venda", COMPRA: "Compra", LANCAMENTO: "Lançamento financeiro",
};

/** A conta a receber como o servidor manda */
export interface ReceitaCompetencia {
  id: string; numero: string; descricao: string; valor: unknown; status: string;
  dataCompetencia?: Date | string | null; dataVencimento?: Date | string | null; criadoEm: Date | string;
  parcelaTotal?: number | null;
  /** O lançamento parcelado: a soma das parcelas não canceladas nem excluídas */
  valorLancamento?: unknown;
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null; projetoId?: string | null;
  refAno?: number | null; refMes?: number | null;
  categoriaId?: string | null; categoria?: string | null; centroCustoId?: string | null;
  rateio?: ClassificacaoRateio;
  /** O cliente */
  nome: string;
  /** A origem do Frivo, com link ("Medição MED-…") */
  origemFrivo?: { rotulo: string; href: string } | null;
}

/** Uma parcela que a linha "3x" soma */
export interface ParcelaDaLinha { id: string; numero: string }

/** A conta a pagar como o servidor manda */
export interface DespesaCompetencia {
  id: string; numero: string; descricao: string; valorTotal: unknown; status: string;
  dataCompetencia?: Date | string | null; dataVencimento?: Date | string | null; criadoEm: Date | string;
  /** Parcelado (P1 do pagar): todas as parcelas apontam para a 1ª (inclusive ela), que é o lançamento */
  lancamentoId?: string | null; parcelaNumero?: number | null; parcelaTotal?: number | null;
  /** A soma das parcelas não canceladas do lançamento (o servidor manda na 1ª parcela) */
  valorLancamento?: unknown;
  /** As parcelas da linha, para o Excluir valer para o lançamento inteiro */
  parcelas?: ParcelaDaLinha[];
  recorrenciaId?: string | null; refAno?: number | null; refMes?: number | null;
  notaCompraId?: string | null; pedidoCompraId?: string | null; recebimentoCompraId?: string | null;
  categoriaId?: string | null; centroCustoId?: string | null;
  rateio?: ClassificacaoRateio;
  /** O fornecedor ou o colaborador */
  nome: string;
}

/** Um encargo de uma baixa (juros, multa, desconto, tarifa), com a conta dele */
export interface EncargoCompetencia {
  /** O recebimento, o pagamento ou a renegociação de onde o encargo veio */
  baixaId: string;
  operacao: OperacaoEncargo;
  lista: "receber" | "pagar";
  contaId: string;
  /** A data da baixa ("AAAA-MM-DD") */
  dia: string;
  valor: number;
  numero: string; descricao: string; nome: string;
  categoriaId: string;
  centroCustoId: string | null;
  rateio?: ClassificacaoRateio;
}

export interface LinhaCompetencia {
  /** "cr-<id>" (receita) ou "cp-<id>" (despesa); no encargo da baixa, "cr-<id>~<operação>~<baixa>" */
  id: string;
  contaId: string;
  lista: "receber" | "pagar";
  tipo: "ENTRADA" | "SAIDA";
  /** A despesa parcelada: as parcelas que valem (o Excluir lançamento cancela todas) */
  parcelas?: ParcelaDaLinha[];
  /** A competência ("AAAA-MM-DD") */
  dia: string;
  /** Sempre positivo; a despesa sai com sinal na tela. Com filtro de categoria ou centro, a parte filtrada do rateio */
  valor: number;
  /** O valor inteiro do lançamento, quando `valor` é só a parte filtrada */
  valorCheio?: number;
  /** Juros, multa, desconto ou tarifa de uma baixa (a conta é a do lançamento) */
  encargo?: OperacaoEncargo;
  origem: OrigemCompetencia;
  numero: string; descricao: string; nome: string;
  /** "1x", "3x" (o lançamento parcelado) */
  condicao: string;
  /** Ocorrência de uma repetição (despesa recorrente, mensalidade de contrato) */
  repeticao: boolean;
  categoriaId: string | null; categoria: string | null; centroCustoId: string | null;
  /** Todas as categorias e centros do rateio da conta (o filtro acha por qualquer uma) */
  rateio?: ClassificacaoRateio;
  href: string;
  origemFrivo: { rotulo: string; href: string } | null;
  /** O saldo de uma cobrança renegociada, na data da renegociação (renegociacao-competencia.ts) */
  renegociada?: true;
  /** Quantos lançamentos a linha "Folha de pagamento" junta */
  agrupadas?: number;
}

const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const doisDigitos = (n: number) => String(n).padStart(2, "0");

type DatasDaCompetencia = {
  dataCompetencia?: Date | string | null; dataVencimento?: Date | string | null; criadoEm: Date | string;
  refAno?: number | null; refMes?: number | null;
};

/**
 * O dia da competência: a data de competência; sem ela, o mês de referência (refAno/refMes: a mensalidade do contrato,
 * a despesa recorrente) no dia do vencimento (limitado ao fim do mês); sem nenhum dos dois, o vencimento e a criação.
 */
function diaDaCompetencia(c: DatasDaCompetencia): string {
  if (c.dataCompetencia) return chaveDiaCivil(c.dataCompetencia);
  const venc = c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null;
  if (c.refAno && c.refMes && c.refMes >= 1 && c.refMes <= 12) {
    const dia = Math.min(venc ? Number(venc.slice(8, 10)) : 1, ultimoDia(c.refAno, c.refMes));
    return `${c.refAno}-${doisDigitos(c.refMes)}-${doisDigitos(dia)}`;
  }
  return venc ?? chaveDiaCivil(c.criadoEm);
}

/**
 * A receita pela competência. A cobrança do contrato vale pelo mês que ela cobra (refAno/refMes): a mensalidade de
 * janeiro faturada em 03/02 é receita de janeiro (antes caía em fevereiro, pelo vencimento da fatura, e a DRE de cada
 * mês trazia a mensalidade do mês anterior; o mês suspenso aparecia com receita e o seguinte sem).
 */
export function diaDaReceita(c: DatasDaCompetencia): string {
  return diaDaCompetencia(c);
}

export function diaDaDespesa(c: Pick<DespesaCompetencia, "dataCompetencia" | "dataVencimento" | "criadoEm" | "refAno" | "refMes">): string {
  return diaDaCompetencia(c);
}

/** Venda: a receita que veio de OS, orçamento, fatura, medição, contrato ou obra. O resto é lançamento financeiro */
export const origemDaReceita = (c: Pick<ReceitaCompetencia, "medicaoId" | "orcamentoId" | "contratoId" | "projetoId">): OrigemCompetencia =>
  c.medicaoId || c.orcamentoId || c.contratoId || c.projetoId ? "VENDA" : "LANCAMENTO";

/** Compra: a despesa que veio da nota de compra, do pedido de compra ou da compra recebida sem nota */
export const origemDaDespesa = (c: Pick<DespesaCompetencia, "notaCompraId" | "pedidoCompraId" | "recebimentoCompraId">): OrigemCompetencia =>
  c.notaCompraId || c.pedidoCompraId || c.recebimentoCompraId ? "COMPRA" : "LANCAMENTO";

export function linhaDaReceita(c: ReceitaCompetencia): LinhaCompetencia {
  return {
    id: `cr-${c.id}`, contaId: c.id, lista: "receber", tipo: "ENTRADA", dia: diaDaReceita(c), valor: reais(cent(c.valorLancamento ?? c.valor)),
    origem: origemDaReceita(c), numero: c.numero, descricao: c.descricao, nome: c.nome,
    condicao: c.status === "PARCELADO" && c.parcelaTotal ? `${c.parcelaTotal}x` : "1x",
    repeticao: !!(c.contratoId && c.refAno && c.refMes),
    categoriaId: c.categoriaId ?? null, categoria: c.categoria ?? null, centroCustoId: c.centroCustoId ?? null, ...(c.rateio && { rateio: c.rateio }),
    href: hrefContaReceber(c.id), origemFrivo: c.origemFrivo ?? null,
  };
}

/** A despesa parcelada: a 1ª parcela é o lançamento (aponta para ela mesma) */
export const ehLancamentoParcelado = (c: Pick<DespesaCompetencia, "id" | "lancamentoId" | "parcelaTotal">) =>
  !!c.lancamentoId && c.lancamentoId === c.id && (c.parcelaTotal ?? 0) > 1;
/** As outras parcelas não entram: o lançamento já leva o valor cheio */
export const ehParcelaDeOutroLancamento = (c: Pick<DespesaCompetencia, "id" | "lancamentoId">) => !!c.lancamentoId && c.lancamentoId !== c.id;

/** A compra de onde a parcela veio (a nota ou o recebimento); a despesa avulsa não tem */
const compraDaParcela = (c: DespesaCompetencia) =>
  (c.parcelaTotal ?? 0) > 1 && !c.lancamentoId ? c.notaCompraId ?? c.recebimentoCompraId ?? null : null;

/**
 * A compra parcelada numa linha só, como no Conta Azul: as parcelas da mesma compra viram uma despesa, pela primeira,
 * com a soma e o "3x". Só junta o que é igual: a parcela com outra competência, categoria ou centro (alguém editou), ou
 * com rateio, segue na linha dela, para a DRE e os filtros não mudarem.
 */
export function juntarParcelasDaCompra(despesas: readonly DespesaCompetencia[]): DespesaCompetencia[] {
  const grupos = new Map<string, DespesaCompetencia[]>();
  const saida: DespesaCompetencia[][] = [];
  for (const d of despesas) {
    const compra = compraDaParcela(d);
    if (!compra || d.rateio?.categorias.length || d.rateio?.centros.length) { saida.push([d]); continue; }
    const chave = [compra, diaDaDespesa(d), d.categoriaId ?? "", d.centroCustoId ?? ""].join("|");
    const grupo = grupos.get(chave);
    if (grupo) { grupo.push(d); continue; }
    const novo = [d];
    grupos.set(chave, novo); saida.push(novo);
  }
  return saida.map((g) => {
    if (g.length === 1) return g[0];
    const partes = [...g].sort((a, b) => (a.parcelaNumero ?? 0) - (b.parcelaNumero ?? 0) || compararNumero(a.numero, b.numero));
    return {
      ...partes[0], valorLancamento: reais(partes.reduce((s, x) => s + cent(x.valorTotal), 0)), parcelas: partes.map((x) => ({ id: x.id, numero: x.numero })),
    };
  });
}

export function linhaDaDespesa(c: DespesaCompetencia): LinhaCompetencia {
  const doLancamento = ehLancamentoParcelado(c), parcelado = doLancamento || (!!compraDaParcela(c) && (c.parcelas?.length ?? 0) > 1);
  return {
    id: `cp-${c.id}`, contaId: c.id, lista: "pagar", tipo: "SAIDA", dia: diaDaDespesa(c),
    valor: reais(cent(parcelado && c.valorLancamento != null ? c.valorLancamento : c.valorTotal)),
    origem: origemDaDespesa(c),
    // O número do lançamento, sem o "/1" da 1ª parcela
    numero: doLancamento ? c.numero.replace(/\/1$/, "") : c.numero,
    descricao: c.descricao, nome: c.nome, condicao: parcelado ? `${c.parcelaTotal}x` : "1x",
    repeticao: !!c.recorrenciaId, ...(parcelado && c.parcelas && { parcelas: c.parcelas }),
    categoriaId: c.categoriaId ?? null, categoria: null, centroCustoId: c.centroCustoId ?? null, ...(c.rateio && { rateio: c.rateio }),
    href: hrefContaPagar(c.id), origemFrivo: null,
  };
}

/** O encargo como linha: abre a mesma conta, na data da baixa e com a categoria dele (do rateio, só os centros) */
export function linhaDoEncargo(e: EncargoCompetencia): LinhaCompetencia {
  return {
    id: `${e.lista === "receber" ? "cr" : "cp"}-${e.contaId}~${e.operacao}~${e.baixaId}`, contaId: e.contaId, lista: e.lista, tipo: ladoDoEncargo(e.operacao),
    dia: e.dia, valor: reais(cent(e.valor)), encargo: e.operacao, origem: "LANCAMENTO", numero: e.numero,
    descricao: `${rotuloEncargo(e.operacao)}: ${e.descricao}`, nome: e.nome, condicao: "1x", repeticao: false,
    categoriaId: e.categoriaId, categoria: rotuloEncargo(e.operacao), centroCustoId: e.centroCustoId,
    ...(e.rateio?.centros.length && { rateio: { categorias: [], centros: e.rateio.centros } }),
    href: e.lista === "receber" ? hrefContaReceber(e.contaId) : hrefContaPagar(e.contaId), origemFrivo: null,
  };
}

/**
 * A receita renegociada em mais de uma linha: no dia original fica o que não mudou (o que já tinha entrado, a parcela que
 * não foi renegociada); o saldo renegociado vai para o dia da renegociação. As linhas somam o valor do lançamento.
 */
export function linhasDaReceita(c: ReceitaCompetencia, m: MudancaDeCompetencia | undefined): LinhaCompetencia[] {
  const l = linhaDaReceita(c);
  if (!m) return [l];
  const fica = reais(cent(l.valor) - cent(m.sai));
  return [
    ...(fica > 0 ? [{ ...l, valor: fica }] : []),
    ...m.partes.map((p) => ({ ...l, id: `${l.id}~RENEGOCIADA~${p.dia}`, dia: p.dia, valor: p.valor, descricao: `Renegociada: ${l.descricao}`, renegociada: true as const })),
  ];
}

export interface FiltrosCompetencia {
  busca?: string; categoria?: string; centro?: string; pessoa?: string; origem?: string;
  /** A parte da faixa de resumo escolhida (como no Conta Azul): só as receitas ou só as despesas. Não muda a faixa */
  card?: CardCompetencia;
}

export const CARDS_COMPETENCIA = ["RECEITAS", "DESPESAS"] as const;
export type CardCompetencia = (typeof CARDS_COMPETENCIA)[number];
export const cardCompetencia = (v: string | undefined): CardCompetencia | undefined =>
  (CARDS_COMPETENCIA as readonly string[]).includes(v ?? "") ? (v as CardCompetencia) : undefined;

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function linhaPassaCompetencia(l: LinhaCompetencia, f: FiltrosCompetencia): boolean {
  if (!passaClassificacao(l, f)) return false;
  if (f.pessoa && l.nome !== f.pessoa) return false;
  if (f.origem && l.origem !== f.origem) return false;
  if (f.busca) {
    const q = normalizar(f.busca.trim());
    if (q && ![l.descricao, l.numero, l.nome, l.origemFrivo?.rotulo ?? ""].some((t) => normalizar(t).includes(q))) return false;
  }
  return true;
}

/** As colunas que ordenam (Competência ↕, Origem do lançamento ↕, Valor ↕) */
export const ORDENS_COMPETENCIA = ["competencia", "origem", "valor"] as const;
export type OrdemCompetencia = (typeof ORDENS_COMPETENCIA)[number];
export const lerOrdem = (v: string | undefined): OrdemCompetencia => (ORDENS_COMPETENCIA as readonly string[]).includes(v ?? "") ? (v as OrdemCompetencia) : "competencia";

const valorComSinal = (l: Pick<LinhaCompetencia, "tipo" | "valor">) => (l.tipo === "SAIDA" ? -l.valor : l.valor);

/** O mesmo que localeCompare(…, "pt-BR", { numeric: true }), com o comparador criado uma vez (milhares de linhas no ano) */
const compararNumero = new Intl.Collator("pt-BR", { numeric: true }).compare;

export function ordenarCompetencia(linhas: LinhaCompetencia[], ordem: OrdemCompetencia, dir: "asc" | "desc"): LinhaCompetencia[] {
  const chave = (a: LinhaCompetencia, b: LinhaCompetencia) => {
    if (ordem === "origem") return ROTULO_ORIGEM_COMPETENCIA[a.origem].localeCompare(ROTULO_ORIGEM_COMPETENCIA[b.origem], "pt-BR");
    if (ordem === "valor") return valorComSinal(a) - valorComSinal(b);
    return compararDia(a.dia, b.dia);
  };
  // Empate: a data, depois a receita antes da despesa e o número (a ordem não muda de uma carga para outra)
  const desempate = (a: LinhaCompetencia, b: LinhaCompetencia) =>
    compararDia(a.dia, b.dia) || (a.tipo === b.tipo ? 0 : a.tipo === "ENTRADA" ? -1 : 1) || compararNumero(a.numero, b.numero);
  const s = dir === "desc" ? -1 : 1;
  return [...linhas].sort((a, b) => s * chave(a, b) || desempate(a, b));
}

export interface TotalCompetencia { v: number; q: number }
export interface TotaisCompetencia { receitas: TotalCompetencia; despesas: TotalCompetencia; total: TotalCompetencia }

/** Receitas, despesas (com sinal) e o total do período, das linhas que passam nos filtros */
export function totaisCompetencia(linhas: Pick<LinhaCompetencia, "tipo" | "valor" | "agrupadas">[]): TotaisCompetencia {
  let r = 0, d = 0, qr = 0, qd = 0;
  for (const l of linhas) {
    if (l.tipo === "ENTRADA") { r += cent(l.valor); qr++; } else { d += cent(l.valor); qd += l.agrupadas ?? 1; }
  }
  return { receitas: { v: reais(r), q: qr }, despesas: { v: reais(-d), q: qd }, total: { v: reais(r - d), q: qr + qd } };
}

/** Soma com sinal (os lançamentos selecionados) */
export const somaCompetencia = (linhas: Pick<LinhaCompetencia, "tipo" | "valor">[]) =>
  reais(linhas.reduce((s, l) => s + (l.tipo === "ENTRADA" ? 1 : -1) * cent(l.valor), 0));

export interface Competencia {
  /** As linhas do período, antes dos filtros (o filtro Cliente/Fornecedor sai delas) */
  todas: LinhaCompetencia[];
  /** As que passam nos filtros, na ordem pedida */
  visiveis: LinhaCompetencia[];
  totais: TotaisCompetencia;
  pessoas: string[];
}

export function montarCompetencia(p: {
  receitas: ReceitaCompetencia[]; mudancas?: ReadonlyMap<string, MudancaDeCompetencia>; despesas: DespesaCompetencia[]; encargos?: EncargoCompetencia[]; dias: DiasPeriodo;
  /** A parte da linha no filtro de categoria e centro (a conta com rateio); sem ela, o valor inteiro */
  parte?: (l: LinhaCompetencia) => number;
  /** O rateio da conta da linha (para a folha juntada trazer só a parte do filtro) */
  rateioDaLinha?: (l: LinhaCompetencia) => readonly LinhaRateio[] | undefined;
  filtros: FiltrosCompetencia; ordem?: OrdemCompetencia; dir?: "asc" | "desc";
  /** As contas de folha que a pessoa não pode ver: viram uma linha por categoria */
  folha?: ReadonlySet<string>;
}): Competencia {
  // A folha que a pessoa não pode ver: a parte do filtro sai de cada conta antes de juntar (depois, não há mais a conta)
  const folha = p.folha ?? new Set<string>();
  const todas = juntarFolhaDaCompetencia(separarParteDaFolha([
    ...p.receitas.flatMap((r) => linhasDaReceita(r, p.mudancas?.get(r.id))), ...juntarParcelasDaCompra(p.despesas.filter((d) => !ehParcelaDeOutroLancamento(d))).map(linhaDaDespesa),
    ...(p.encargos ?? []).map(linhaDoEncargo),
  ].filter((l) => noPeriodo(l.dia, p.dias)), (l) => l.lista === "pagar" && folha.has(l.contaId), (l) => p.rateioDaLinha?.(l), p.filtros), folha, !!p.filtros.centro);
  // A faixa soma o que passa nos filtros; a parte escolhida nela (card) só filtra a lista, como no Contas a receber
  const filtradas = todas.filter((l) => linhaPassaCompetencia(l, p.filtros)).flatMap((l) => {
    const valor = p.parte?.(l) ?? l.valor;
    // A categoria e o centro pedidos podem estar em linhas diferentes do rateio: aí nada da conta é dos dois
    return valor === l.valor ? [l] : valor > 0 ? [{ ...l, valor, valorCheio: l.valor }] : [];
  });
  const lado = p.filtros.card === "RECEITAS" ? "ENTRADA" : p.filtros.card === "DESPESAS" ? "SAIDA" : null;
  const visiveis = ordenarCompetencia(lado ? filtradas.filter((l) => l.tipo === lado) : filtradas, p.ordem ?? "competencia", p.dir ?? "asc");
  const pessoas = [...new Set(todas.map((l) => l.nome).filter(Boolean))].sort(compararTexto);
  return { todas, visiveis, totais: totaisCompetencia(filtradas), pessoas };
}

/** O id da conta e a lista dela, de um id de linha ("cr-…", "cp-…") */
export function contaDaLinhaCompetencia(id: string): { lista: "receber" | "pagar"; id: string } | null {
  const conta = id.slice(3).split("~")[0];
  if (id.startsWith("cr-")) return { lista: "receber", id: conta };
  if (id.startsWith("cp-")) return { lista: "pagar", id: conta };
  return null;
}

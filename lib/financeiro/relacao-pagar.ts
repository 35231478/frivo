/**
 * RELAÇÃO DE CONTAS A PAGAR (docs/contas-pagar/proposta.md, Parte 4; P8): as regras puras, sem Prisma e sem PDF. O
 * desenho e o agrupamento são os da Relação de contas a receber (lib/financeiro/relacao-receber e relacao-receber-pdf):
 * a lista filtrada agrupada por vencimento, subtotal por grupo, total geral e o filtro no cabeçalho. Aqui ficam o que é
 * do pagar: o filtro em texto (os filtros da tela de Contas a pagar) e a linha (fornecedor, situação com o Agendado,
 * pago e em aberto pelas mesmas funções da lista).
 */
import { categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { LABELS_STATUS_CONTA_PAGAR, situacaoPagar } from "@/lib/financeiro-status";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { type NoConjunto } from "@/lib/financeiro/parcelas";
import { rotuloCategorias } from "@/lib/financeiro/rateio";
import { ROTULO_ORIGEM_PAGAR, origemPagarDaUrl, valorAPagar } from "@/lib/financeiro/lista-pagar";
import { contasDoFiltro } from "@/lib/financeiro/lista-receber";
import {
  agruparPorVencimento, centavos, corteDaRelacao, faixaDatas, nomeDe, numeroComConjunto,
  type LinhaRelacao, type ModeloRelacao, type NomesDoFiltro,
} from "@/lib/financeiro/relacao-receber";
import { formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

export const TITULO_RELACAO_PAGAR = "Relação de contas a pagar";
export const COLUNAS_RELACAO_PAGAR = { pessoa: "Fornecedor", quitado: "Pago" } as const;

type SP = Record<string, string | undefined>;

/** Os cards da faixa (lib/listas/filtros: CARDS_PERIODO_PAGAR), como a tela escreve */
const ROTULO_CARD_PAGAR: Record<string, string> = {
  VENCIDO: "Vencidos", VENCE_HOJE: "Vencem hoje", A_VENCER: "A vencer", PAGO: "Pagos", TOTAL: "Total do período",
};
const SIM_NAO: Record<string, string> = { SIM: "Sim", NAO: "Não" };

export interface NomesDoFiltroPagar extends Omit<NomesDoFiltro, "clientes"> {
  fornecedores?: readonly { id: string; nome: string }[];
}

/**
 * O filtro aplicado, uma linha por filtro, na ordem da tela de Contas a pagar: período (vencimento), a parte da faixa,
 * a pesquisa, a Conta e os de "Mais filtros" na ordem do Conta Azul. Os nomes vêm do cadastro da empresa.
 */
export function textoDoFiltroPagar(sp: SP, periodoRotulo: string, nomes: NomesDoFiltroPagar = {}): string[] {
  const out = [`Vencimento: ${periodoRotulo}`];
  const card = ROTULO_CARD_PAGAR[sp.card ?? ""];
  if (card) out.push(`Resumo: ${card}`);
  const q = (sp.fornecedor ?? "").trim();
  if (q) out.push(`Pesquisa: "${q}"`);
  const contas = contasDoFiltro(sp.contas);
  if (contas) {
    out.push(`Conta: ${contas.length ? contas.map((id) => (id === CONTA_EM_BRANCO ? "(Em branco)" : nomeDe(nomes.contas, id, "(conta não encontrada)"))).join(", ") : "nenhuma"}`);
  }
  if (sp.fornecedorId) out.push(`Fornecedor: ${nomeDe(nomes.fornecedores, sp.fornecedorId, "(fornecedor não encontrado)")}`);
  if (sp.categoria) out.push(`Categoria: ${nomeDe(nomes.categorias, sp.categoria, "(categoria não encontrada)")}`);
  if (sp.centro) out.push(`Centro de custo: ${nomeDe(nomes.centros, sp.centro, "(centro não encontrado)")}`);
  const lanc = faixaDatas(sp.lancDe, sp.lancAte);
  if (lanc) out.push(`Data do lançamento: ${lanc}`);
  if (sp.forma) out.push(`Forma de pagamento: ${LABELS_FORMA_PAGAMENTO[sp.forma] ?? sp.forma}`);
  const origem = origemPagarDaUrl(sp.origem);
  if (origem) out.push(`Origem: ${ROTULO_ORIGEM_PAGAR[origem]}`);
  const prev = faixaDatas(sp.prevDe, sp.prevAte);
  if (prev) out.push(`Previsão de pagamento: ${prev}`);
  const pag = faixaDatas(sp.pagDe, sp.pagAte);
  if (pag) out.push(`Pagamento: ${pag}`);
  if (SIM_NAO[sp.recorrencia ?? ""]) out.push(`Recorrência: ${SIM_NAO[sp.recorrencia!]}`);
  if (sp.status && LABELS_STATUS_CONTA_PAGAR[sp.status]) out.push(`Situação: ${LABELS_STATUS_CONTA_PAGAR[sp.status]}`);
  if (sp.agendado === "SIM") out.push("Situação do agendamento: Agendadas");
  else if (sp.agendado === "NAO") out.push("Situação do agendamento: Não agendadas");
  if (SIM_NAO[sp.boleto ?? ""]) out.push(`Vinculado a boleto: ${SIM_NAO[sp.boleto!]}`);
  const valorMin = sp.valorMin ? Number(sp.valorMin) : NaN, valorMax = sp.valorMax ? Number(sp.valorMax) : NaN;
  if (!Number.isNaN(valorMin) || !Number.isNaN(valorMax)) {
    const moeda = (v: number) => formatarMoeda(v).replace(/\s/g, " ");
    out.push(`Valor: ${[!Number.isNaN(valorMin) && `de ${moeda(valorMin)}`, !Number.isNaN(valorMax) && `até ${moeda(valorMax)}`].filter(Boolean).join(" ")}`);
  }
  const cad = faixaDatas(sp.cadDe, sp.cadAte);
  if (cad) out.push(`Data de cadastro: ${cad}`);
  if (sp.cancelados === "1" && sp.status !== "CANCELADO") out.push("Com as canceladas");
  return out;
}

/** Uma conta a pagar como a relação precisa (a busca no banco monta; o teste monta à mão) */
export interface ContaPagarDaRelacao extends NoConjunto {
  numero: string;
  descricao: string;
  fornecedor: string;
  status: string;
  valorTotal: number;
  valorPago: number;
  saldoRestante: number;
  dataVencimento: Date | string | null;
  agendadoEm?: Date | string | null;
  categoriaId: string | null;
  /** Quantas categorias o rateio tem (2 ou mais: "2 categorias", como a lista) */
  categoriasRateio?: number;
}

/** A linha: situação (com o Agendado) e "A pagar" pelas funções da lista (situacaoPagar, valorAPagar) */
export function linhaDaContaPagar(c: ContaPagarDaRelacao, categorias: readonly CategoriaFinanceiraOpcao[], agora = new Date()): LinhaRelacao {
  const aPagar = valorAPagar(c);
  return {
    numero: numeroComConjunto(c),
    cliente: c.fornecedor,
    descricao: c.descricao,
    categoria: (c.categoriasRateio ?? 0) >= 2 ? rotuloCategorias(c.categoriasRateio!) : categoriaDaConta({ categoriaId: c.categoriaId, categoria: null }, categorias)?.nome ?? "—",
    situacao: situacaoPagar(c.status, c.dataVencimento, c.agendadoEm ?? null, agora).label,
    valor: centavos(c.valorTotal),
    recebido: centavos(c.valorPago),
    emAberto: aPagar === null ? null : centavos(aPagar),
  };
}

/**
 * A relação de contas a pagar, como a de receber: agrupada por vencimento na ordem da tela. As somas, como a lista: o
 * Valor soma todas as contas do filtro (a cancelada só aparece com "Mostrar canceladas"); o Em aberto, o que falta
 * pagar (a cancelada não soma); o Pago, o que saiu.
 */
export function montarRelacaoPagar(e: {
  contas: readonly ContaPagarDaRelacao[];
  categorias: readonly CategoriaFinanceiraOpcao[];
  empresa: string;
  filtro: string[];
  geradoEm: string;
  noFiltro?: number;
  agora?: Date;
}): ModeloRelacao {
  const agora = e.agora ?? new Date();
  const { grupos, total } = agruparPorVencimento(e.contas, {
    linha: (c) => linhaDaContaPagar(c, e.categorias, agora),
    soma: (_c, l) => ({ valor: l.valor, emAberto: l.emAberto ?? 0 }),
  });
  const { corte, avisos } = corteDaRelacao(e.contas.length, e.noFiltro);
  return {
    empresa: e.empresa, titulo: TITULO_RELACAO_PAGAR, filtro: e.filtro, geradoEm: e.geradoEm, grupos, total, corte, avisos,
    colunas: { ...COLUNAS_RELACAO_PAGAR },
  };
}

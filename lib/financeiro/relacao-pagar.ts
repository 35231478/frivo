/**
 * O filtro em texto do Contas a pagar (os filtros da tela, com os nomes do cadastro): vai na impressão da lista
 * (Imprimir). A antiga Relação de contas a pagar em PDF saiu: a Relação agora é a do CA, uma tela só das duas listas
 * (lib/financeiro/relacao-contas.ts).
 */
import { ROTULO_APROVACAO, situacaoDaUrl } from "@/lib/financeiro/aprovacao-pagamento";
import { LABELS_STATUS_CONTA_PAGAR } from "@/lib/financeiro-status";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { ROTULO_ORIGEM_PAGAR, origemPagarDaUrl } from "@/lib/financeiro/lista-pagar";
import { contasDoFiltro } from "@/lib/financeiro/lista-receber";
import { faixaDatas, nomeDe, type NomesDoFiltro } from "@/lib/financeiro/relacao-receber";
import { ROTULO_PREVISTO_DO_FLUXO } from "@/lib/financeiro/fluxo-mensal";
import { nomesDeCategorias, nomesDeCentros } from "@/lib/financeiro/categoria";
import { formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

type SP = Record<string, string | undefined>;

/** Os cards da faixa (lib/listas/filtros: CARDS_PERIODO_PAGAR), como a tela escreve */
const ROTULO_CARD_PAGAR: Record<string, string> = {
  VENCIDO: "Vencidos", VENCE_HOJE: "Vencem hoje", A_VENCER: "A vencer", PAGO: "Pagos", TOTAL: "Total do período",
  // O link do "A pagar este mês" do Painel financeiro: Vencidos, Vencem hoje e A vencer juntos
  EM_ABERTO: "Em aberto",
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
  if (sp.categoria) out.push(`Categoria: ${nomesDeCategorias(sp.categoria, nomes.categorias ?? []) ?? "(categoria não encontrada)"}`);
  if (sp.centro) out.push(`Centro de custo: ${nomesDeCentros(sp.centro, nomes.centros ?? []) ?? "(centro não encontrado)"}`);
  const lanc = faixaDatas(sp.lancDe, sp.lancAte);
  if (lanc) out.push(`Data do lançamento: ${lanc}`);
  if (sp.forma) out.push(`Forma de pagamento: ${LABELS_FORMA_PAGAMENTO[sp.forma] ?? sp.forma}`);
  const origem = origemPagarDaUrl(sp.origem);
  if (origem) out.push(`Origem: ${ROTULO_ORIGEM_PAGAR[origem]}`);
  if (sp.previsto === "1") out.push(ROTULO_PREVISTO_DO_FLUXO);
  const prev = faixaDatas(sp.prevDe, sp.prevAte);
  if (prev) out.push(`Previsão de pagamento: ${prev}`);
  const pag = faixaDatas(sp.pagDe, sp.pagAte);
  if (pag) out.push(`Pagamento: ${pag}`);
  if (SIM_NAO[sp.recorrencia ?? ""]) out.push(`Recorrência: ${SIM_NAO[sp.recorrencia!]}`);
  if (sp.status && LABELS_STATUS_CONTA_PAGAR[sp.status]) out.push(`Situação: ${LABELS_STATUS_CONTA_PAGAR[sp.status]}`);
  if (sp.agendado === "SIM") out.push("Situação do agendamento: Agendadas");
  else if (sp.agendado === "NAO") out.push("Situação do agendamento: Não agendadas");
  const aprovacao = situacaoDaUrl(sp.aprovacao);
  if (aprovacao) out.push(`Aprovação: ${ROTULO_APROVACAO[aprovacao]}`);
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

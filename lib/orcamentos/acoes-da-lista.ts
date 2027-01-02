/** Regras das ações da linha na lista de Orçamentos e vendas (puras: a tela mostra o motivo, o servidor confere de novo) */
import { editaReabrindo } from "@/lib/orcamentos/reabrir";
import type { EtapaCiclo } from "@/lib/orcamentos/ciclo";
import { travaDoDesconto, type SituacaoDesconto } from "@/lib/orcamentos/aprovacao-desconto";

export interface LinhaNegociacao {
  id: string; codigo: string; tokenPublico: string; status: string; etapa: EtapaCiclo;
  /** Registrada como venda (com a data da venda) */
  venda: boolean;
  /** Proposta de contrato: não vira venda avulsa */
  proposta: boolean;
  /** O desconto acima do limite: a situação e por que esta pessoa não decide (null = sem desconto a decidir) */
  desconto?: { situacao: SituacaoDesconto; naoDecide: string | null } | null;
  /** Enviado e sem resposta: o próximo retorno (sem data, `em` nulo); null = não cabe retorno */
  retorno?: { em: string | null; nota: string | null } | null;
}
/** Por que nada sai para o cliente (null = sai) */
export const travaDaLinha = (l: Pick<LinhaNegociacao, "desconto">) => travaDoDesconto({ descontoAprovacao: l.desconto?.situacao });
type Pode = { editar: boolean; aprovar: boolean };

const SEM_EDITAR = "Sem permissão para editar orçamentos. Fale com o administrador.";

/** Por que o Editar não abre (null = abre). A venda com nota ou recebimento abre e diz o motivo na própria tela */
export function motivoEditarNaLista(l: LinhaNegociacao, p: Pode): string | null {
  if (!p.editar) return SEM_EDITAR;
  if (l.etapa === "RASCUNHO" || editaReabrindo(l.etapa)) return null;
  if (l.etapa === "APROVADO") return !l.venda ? "Orçamento aprovado: use Criar venda ou Clonar." : p.aprovar ? null : "Editar a venda aprovada pede a permissão Orçamentos › Aprovar.";
  return l.etapa === "CONVERTIDO" ? "Convertido em contrato: a edição é no contrato." : "Orçamento cancelado: abra o registro e use Reabrir.";
}

/** Por que o orçamento ainda não vira venda (null = vira): o rascunho e o aprovado abrem na venda, já preenchidos */
export function motivoCriarVenda(l: LinhaNegociacao, p: Pode): string | null {
  if (!p.editar) return SEM_EDITAR;
  const trava = travaDaLinha(l);
  if (trava) return trava;
  if (l.proposta) return "Proposta de contrato: use Gerar contrato.";
  if (!p.aprovar) return "Registrar venda pede a permissão Orçamentos › Aprovar.";
  return l.etapa === "RASCUNHO" || l.etapa === "APROVADO" ? null : "Registre a aprovação do cliente antes de criar a venda.";
}

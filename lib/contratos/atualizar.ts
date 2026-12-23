/**
 * "Atualizar contratos" (pedido do Edione, 23/12, como no Conta Azul): o reajuste anual dos contratos escolhidos, numa
 * janela só. Regras puras: quais têm reajuste para aplicar e por que os outros ficam como estão.
 */
import { textoCompetencia, type SugestaoReajuste } from "@/lib/contratos/reajuste";

export interface ContratoEscolhido { id: string; numero: string; cliente: string }
export type ReajusteAberto = SugestaoReajuste & { contratoId: string; numero?: string; cliente?: string };
export interface LinhaAtualizar { contrato: ContratoEscolhido; reajuste: ReajusteAberto }
export interface LinhaSemReajuste { contrato: ContratoEscolhido; motivo: string }

export const MOTIVO_SEM_REAJUSTE = "Sem reajuste anual para aplicar";

/** O marcado em outra página da lista chega só com o id: o número vem do reajuste em aberto, quando há */
const DE_OUTRA_PAGINA = "Contrato de outra página";

/** Pendente ou adiado entra; o que ainda vai chegar e o sem reajuste em aberto ficam de fora, com o motivo */
export function separarParaAtualizar(escolhidos: readonly ContratoEscolhido[], abertos: readonly ReajusteAberto[]): { atualizar: LinhaAtualizar[]; fora: LinhaSemReajuste[] } {
  const porContrato = new Map(abertos.map((r) => [r.contratoId, r]));
  const atualizar: LinhaAtualizar[] = [], fora: LinhaSemReajuste[] = [];
  for (const escolhido of escolhidos) {
    const r = porContrato.get(escolhido.id);
    const contrato = { id: escolhido.id, numero: escolhido.numero || r?.numero || DE_OUTRA_PAGINA, cliente: escolhido.cliente || r?.cliente || "" };
    if (!r) fora.push({ contrato, motivo: MOTIVO_SEM_REAJUSTE });
    else if (r.situacao === "EM_BREVE") fora.push({ contrato, motivo: `O reajuste vale a partir de ${textoCompetencia(r.aniversario)}` });
    else atualizar.push({ contrato, reajuste: r });
  }
  return { atualizar, fora };
}

/** "3 contratos atualizados. 1 não mudou." */
export function textoResultadoAtualizar(feitos: number, falhas: number): string {
  const ok = feitos === 1 ? "1 contrato atualizado." : `${feitos} contratos atualizados.`;
  return falhas ? `${ok} ${falhas === 1 ? "1 não mudou." : `${falhas} não mudaram.`}` : ok;
}

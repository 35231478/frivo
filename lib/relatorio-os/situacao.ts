/**
 * R4 (teste de campo 05/12): a SITUAÇÃO de cada equipamento ao fim do atendimento e a CONTAGEM do resumo do relatório.
 * Puro: servidor, tela, PDF e testes.
 *
 * Gravada em atividade_equipamentos.situacao (texto, sem enum): o app do técnico grava, o escritório preenche ou corrige
 * na OS. Vazio = não informada (nunca é deduzida do checklist).
 */

export type SituacaoEquipamento = "FUNCIONANDO" | "COM_RESTRICAO" | "PARADO";
export const SITUACOES_EQUIPAMENTO: readonly SituacaoEquipamento[] = ["FUNCIONANDO", "COM_RESTRICAO", "PARADO"];

export const ROTULO_SITUACAO: Record<SituacaoEquipamento, string> = {
  FUNCIONANDO: "Funcionando",
  COM_RESTRICAO: "Com restrição",
  PARADO: "Parado",
};

/** O valor gravado → a situação; qualquer outra coisa (vazio, antigo, errado) = não informada */
export const situacaoValida = (v: unknown): SituacaoEquipamento | null =>
  typeof v === "string" && (SITUACOES_EQUIPAMENTO as readonly string[]).includes(v) ? (v as SituacaoEquipamento) : null;

/** Com defeito = com restrição ou parado */
export const comDefeito = (s: SituacaoEquipamento | null) => s === "COM_RESTRICAO" || s === "PARADO";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * A linha de contagem do resumo: "3 equipamentos atendidos · 1 com defeito · 1 parado". NUNCA mostra contagem
 * zerada: o que é zero não entra (sem nenhum atendido, a linha fica vazia).
 */
export function textoContagem(c: { atendidos: number; comDefeito: number; parados: number }): string {
  if (c.atendidos <= 0) return "";
  return [
    plural(c.atendidos, "equipamento atendido", "equipamentos atendidos"),
    c.comDefeito > 0 && `${c.comDefeito} com defeito`,
    c.parados > 0 && plural(c.parados, "parado", "parados"),
  ].filter(Boolean).join(" · ");
}

/** O escopo: "Atendidos 3 de 11 equipamentos da localização" (só quando o total faz sentido) */
export function textoEscopo(atendidos: number, totalDaLocalizacao: number | null): string | null {
  if (!totalDaLocalizacao || atendidos <= 0 || atendidos > totalDaLocalizacao) return null;
  return `Atendidos ${atendidos} de ${plural(totalDaLocalizacao, "equipamento", "equipamentos")} da localização`;
}

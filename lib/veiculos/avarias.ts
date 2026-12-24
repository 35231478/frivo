/**
 * AVARIA EM ABERTO: o item do checklist que veio com alerta continua valendo até um checklist mais novo do mesmo veículo
 * responder o item sem alerta. A situação não se grava: sai das respostas. Regra pura; a leitura fica em avarias-server.
 */
export interface Avaria {
  /** O item do checklist: "Pneus" */
  item: string; valor: string | null; veiculoId: string;
  /** O checklist com a resposta mais recente (o que se abre) e o dia dele */
  checklistId: string; em: string;
  /** O primeiro alerta desde a última resposta sem alerta */
  desde: string;
  colaborador: string | null; observacao: string | null; temFoto: boolean;
}

/** "Avaria: Pneus" ou "Avaria: 3 itens" */
export const rotuloAvarias = (itens: readonly string[]) => `Avaria: ${itens.length === 1 ? itens[0] : `${itens.length} itens`}`;

/** "hoje", "desde ontem", "há 7 dias" (dias civis AAAA-MM-DD) */
export function haQuantosDias(desde: string, hoje: string): string {
  const dias = Math.round((Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
  return dias <= 0 ? "hoje" : dias === 1 ? "desde ontem" : `há ${dias} dias`;
}

/** A manutenção registrada depois da avaria: já houve serviço, falta o checklist confirmar */
export const manutencaoDepois = <T extends { dataRealizacao: string }>(manutencoes: readonly T[], diaDaAvaria: string): T | null =>
  manutencoes.filter((m) => m.dataRealizacao.slice(0, 10) >= diaDaAvaria).sort((a, b) => b.dataRealizacao.localeCompare(a.dataRealizacao))[0] ?? null;

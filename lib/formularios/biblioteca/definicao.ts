import type { FonteId } from "./fontes";
import type { EquipamentoId, Etapa, P } from "./tipos";

/** O que cada equipamento traz: a rotina (as quatro preventivas saem dela) e os outros quatro serviços */
export interface DefinicaoEquipamento {
  id: EquipamentoId; nome: string;
  /** Versão do conteúdo deste equipamento: sobe quando alguma pergunta muda */ versao: number;
  rotina: readonly Etapa[]; fontesRotina: readonly FonteId[];
  higienizacao: readonly P[]; fontesHigienizacao: readonly FonteId[];
  corretiva: readonly P[]; fontesCorretiva: readonly FonteId[];
  instalacao: readonly P[]; fontesInstalacao: readonly FonteId[];
  vistoria: readonly P[]; fontesVistoria: readonly FonteId[];
}

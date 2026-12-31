/**
 * O modelo que exige responsável técnico (puro: telas, rotas e testes). O relatório só chega ao cliente depois que o
 * responsável técnico revisa e assina: link, PDF, portal, impressão e envio esperam (lib/relatorio-os/revisao-rt-server).
 */
import { formatarInstante } from "@/lib/utils";

export interface AssinaturaRt { nome: string; registro: string | null; art: string | null; em: Date; url: string }

export type RevisaoRt =
  | { situacao: "ASSINADO"; assinatura: AssinaturaRt }
  /** `rt` null: a empresa não tem responsável técnico definido. `semAcesso`: colaborador inativo ou sem usuário ativo. `mudou`: já foi assinado, e o serviço mudou depois */
  | { situacao: "PENDENTE"; rt: { id: string; nome: string; semAcesso: boolean } | null; osConcluida: boolean; mudou: boolean };

export const MSG_AGUARDA_RT = "O relatório aguarda a revisão e a assinatura do responsável técnico.";
export const MSG_SO_O_RT = "Só o responsável técnico assina este relatório.";
export const MSG_SEM_ASSINATURA_RT = "Cadastre a assinatura do responsável técnico na ficha do colaborador.";
export const MSG_RT_MUDOU = "O relatório mudou. Atualize a página e revise de novo.";
export const MSG_RT_OS_ABERTA = "O relatório é assinado depois que a OS é concluída.";

/** "Revisado e assinado por Ana Prado, CREA SP-506, em 31/12/2026 às 10:20." */
export const textoDaAssinatura = (a: Pick<AssinaturaRt, "nome" | "registro" | "em">) =>
  `Revisado e assinado por ${[a.nome, a.registro].filter(Boolean).join(", ")}, em ${formatarInstante(a.em, "dd/MM/yyyy 'às' HH:mm")}.`;
export const textoDaRevisao = (r: RevisaoRt) => (r.situacao === "ASSINADO" ? textoDaAssinatura(r.assinatura) : textoDaPendencia(r));

/** O que falta, em uma frase, para a OS e para o relatório aberto pela empresa */
export function textoDaPendencia(r: Extract<RevisaoRt, { situacao: "PENDENTE" }>): string {
  if (!r.rt) return "Este modelo exige responsável técnico. Defina o da empresa em Configurações.";
  if (r.rt.semAcesso) return `${r.rt.nome}, responsável técnico, está sem usuário ativo para assinar. Confira o cadastro do colaborador.`;
  if (r.mudou) return `O serviço mudou depois da assinatura. Aguarda nova revisão de ${r.rt.nome}, responsável técnico.`;
  if (!r.osConcluida) return `Depois da conclusão da OS, ${r.rt.nome}, responsável técnico, revisa e assina o relatório.`;
  return `Aguarda a revisão e a assinatura de ${r.rt.nome}, responsável técnico.`;
}

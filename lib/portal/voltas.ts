/**
 * O que o CLIENTE desfaz sozinho no portal (decisão do Edione, 22/12). Módulo puro: a tela e o servidor usam o mesmo.
 *  - cancela o chamado que ele abriu, enquanto ninguém saiu para atender;
 *  - corrige o próprio comentário em até 15 minutos (o texto de antes fica no histórico da OS);
 *  - retira o pedido de compra ainda em conferência.
 * A empresa é avisada das três.
 */
export const MINUTOS_CORRIGIR_COMENTARIO = 15;
export const MOTIVO_CANCELAR_MAX = 300;

export const MSG_CHAMADO_EM_ATENDIMENTO = "O atendimento já começou. Para cancelar, fale com a empresa.";
export const MSG_CHAMADO_ENCERRADO = "Este chamado já foi encerrado. Abra um novo chamado.";
export const MSG_CHAMADO_DE_OUTRO = "Só quem abriu o chamado pode cancelar pelo portal.";
export const MSG_PRAZO_COMENTARIO = `O prazo de ${MINUTOS_CORRIGIR_COMENTARIO} minutos para corrigir o comentário acabou. Envie outro comentário.`;
export const MSG_COMENTARIO_DE_OUTRO = "Só quem escreveu corrige o comentário.";
export const MSG_PEDIDO_JA_CONFERIDO = "Este pedido já foi conferido e não pode mais ser retirado. Fale com a empresa.";

export interface ChamadoParaCancelar {
  origem: string; status: string; contatoOrigemId: string | null;
  atividades: { status: string; iniciadaEm: Date | string | null; avisos: number }[];
}

/** Situações da OS em que ninguém começou o serviço */
export const STATUS_ANTES_DO_SERVICO = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"] as const;

/** Por que este contato não cancela o chamado (null = pode). "Saiu para atender" = "A caminho", "Cheguei" ou serviço iniciado */
export function bloqueioDoCancelamento(os: ChamadoParaCancelar, contatoId: string): string | null {
  if (os.origem !== "PORTAL_CLIENTE" || !os.contatoOrigemId || os.contatoOrigemId !== contatoId) return MSG_CHAMADO_DE_OUTRO;
  if (os.status === "CANCELADA" || os.status === "CONCLUIDA") return MSG_CHAMADO_ENCERRADO;
  if (!(STATUS_ANTES_DO_SERVICO as readonly string[]).includes(os.status)) return MSG_CHAMADO_EM_ATENDIMENTO;
  if (os.atividades.some((a) => a.avisos > 0 || !!a.iniciadaEm || a.status === "EM_ANDAMENTO" || a.status === "CONCLUIDA")) return MSG_CHAMADO_EM_ATENDIMENTO;
  return null;
}

export const dentroDoPrazoDoComentario = (criadoEm: Date | string, agora: Date = new Date()) =>
  agora.getTime() - new Date(criadoEm).getTime() < MINUTOS_CORRIGIR_COMENTARIO * 60_000;

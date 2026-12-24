/**
 * Assinatura do Frivo em atraso depois da carência, no app do colaborador. A empresa fica somente leitura, mas o técnico
 * nunca fica preso no meio da OS: a que já começou segue até a conclusão, com tudo (fotos, checklist, materiais,
 * assinatura do cliente), e o que está na fila do aparelho sobe. Só a OS que ainda não começou espera o pagamento.
 */
import type { AvisosTela } from "@/lib/tecnico/aviso-cliente";

/** Começou: saiu de "Agendada", ou o técnico já tocou "A caminho" ou "Cheguei" (em qualquer dia). */
export const osJaComecou = (status: string, avisos: AvisosTela | null | undefined) =>
  status !== "AGENDADA" || !!avisos?.A_CAMINHO || !!avisos?.CHEGOU;

/** O "A caminho" e o "Cheguei" desta OS ficam fora? */
export const inicioBloqueado = (assinaturaPendente: boolean | undefined, comecou: boolean) => assinaturaPendente === true && !comecou;

/** No rodapé da OS que ainda não começou, no lugar do "Cheguei" */
export const MSG_OS_NAO_INICIA = "Assinatura do Frivo pendente: a OS não pode ser iniciada. Fale com o escritório.";
/** No Meu dia, uma linha */
export const MSG_ASSINATURA_NO_CAMPO = "Assinatura do Frivo pendente. OS em andamento pode ser concluída; OS nova não pode ser iniciada.";

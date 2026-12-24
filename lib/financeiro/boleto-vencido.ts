/**
 * O boleto vencido para quem paga e para quem cobra. Fica fora de boleto-situacao.ts, que é da emissão do Inter e não muda.
 */
import { ehDiaUtil } from "@/lib/dias-uteis";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";

/**
 * O boleto em aberto está em atraso? Passou do vencimento e, se ele caiu em dia sem banco, também do primeiro dia útil
 * (até lá o banco recebe sem multa nem juros).
 */
export function boletoComAtraso(vencimento: Date | string | null | undefined, agora: Date = new Date()): boolean {
  if (!vencimento) return false;
  let limite = chaveDiaCivil(vencimento);
  while (!ehDiaUtil(limite)) limite = new Date(Date.parse(`${limite}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return chaveDiaBR(agora) > limite;
}

/** O que o cliente lê no boleto vencido. Sem número: a multa e os juros são os gravados no boleto, e quem calcula é o banco */
export const MSG_BOLETO_VENCIDO = "Boleto vencido. A multa e os juros previstos nele entram no pagamento, calculados pelo banco.";
/** Editar vencimento de um boleto vencido */
export const MSG_VENCIMENTO_TIRA_ENCARGOS = "Boleto vencido: com o vencimento novo, o banco deixa de cobrar a multa e os juros do atraso. Para cobrar os dois, usar Renegociar.";
export const MSG_VENCIMENTO_SEM_AVISO = "O cliente não recebe aviso da mudança. Depois de salvar, enviar o boleto pelo WhatsApp ou pelo e-mail.";

/**
 * VINCULAR QUALQUER ETIQUETA (24/12): a etiqueta lida que ainda não existe no sistema (de outro sistema, comprada em
 * rolo) pode ser vinculada a um equipamento. Antes de criar, a tela pergunta. Módulo PURO (aparelho, telas e servidor).
 *
 * O valor vira o token da etiqueta, único no sistema todo e parte do endereço público (/qr/<token>). Por isso a curta
 * demais não entra: "1234" seria de mais de um aparelho e qualquer pessoa acertaria o endereço.
 */
import { lerValorQr, MSG_QR_NAO_RECONHECIDO } from "@/lib/tecnico/qr-campo";
import { veiculoDoQr } from "@/lib/veiculos/qrcode";

export const MIN_ETIQUETA = 8;
/** Só números é sequência: precisa de mais casas */
export const MIN_ETIQUETA_NUMERICA = 12;

export type RecusaEtiqueta = "curta" | "veiculo" | "codigo";
export const MSG_ETIQUETA_RECUSADA: Record<RecusaEtiqueta, string> = {
  curta: "Etiqueta curta demais. Use outra etiqueta.",
  veiculo: "Este QR Code é de um veículo. Leia a etiqueta do equipamento.",
  // "QR-2277" digitado é o código de uma etiqueta gerada aqui: se não existe, não se cria uma com ele
  codigo: MSG_QR_NAO_RECONHECIDO,
};

/** O token da etiqueta nova, ou por que ela não serve */
export function etiquetaNova(valorLido: string): { token: string } | { recusa: RecusaEtiqueta } {
  if (veiculoDoQr(valorLido)) return { recusa: "veiculo" };
  const { token } = lerValorQr(valorLido);
  if (/^qr[\s-]*\d[\d\s-]*$/i.test(token)) return { recusa: "codigo" };
  if (token.length < (/^\d+$/.test(token) ? MIN_ETIQUETA_NUMERICA : MIN_ETIQUETA)) return { recusa: "curta" };
  return { token };
}

/** Etiqueta impressa pelo próprio sistema (o link …/qr/<token> ou o código "QR-2277")? */
export const etiquetaGeradaAqui = (valorLido: string) => /\/qr\/[^/?#\s]+/.test(valorLido) || /^\s*qr[\s-]*\d/i.test(valorLido);

/** A pergunta antes de criar (app e escritório). Sem sinal, o aparelho não sabe se a etiqueta já existe: o texto vale para os dois casos */
export const perguntaVincular = (equipamento?: string | null) => ({
  titulo: "Vincular esta etiqueta ao equipamento?",
  mensagem: `Ao vincular, a etiqueta passa a abrir ${equipamento ? `“${equipamento}”` : "este equipamento"}.`,
  confirmarTexto: "Vincular",
});

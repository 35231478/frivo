/**
 * EQP-01 (decisão do Edione em 09/12, proposta 5.3): o QR do equipamento tem uma porta só, o botão "QR Code" da
 * ficha. A aba QR Code da edição e o cartão QR da Ficha técnica saíram. Quem levava à aba (lista de equipamentos,
 * cadastro por foto, links antigos com ?aba=qrcode) agora abre a ficha com o botão já aberto.
 */
export const PARAM_ABRIR_QR = "qr";

/** A ficha do equipamento com o "QR Code" já aberto (imprimir a etiqueta, baixar, gerar, vincular) */
export const urlQrDoEquipamento = (id: string) => `/equipamentos/${encodeURIComponent(id)}?${PARAM_ABRIR_QR}=1`;

/** O ?qr=1 da ficha */
export const pediuQrAberto = (v: unknown) => v === "1";

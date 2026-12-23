/**
 * O que a edição do contrato não muda (23/12, como no Conta Azul): o cliente e a data de início. A tela mostra travado e o
 * PUT confere de novo. Regra pura.
 */
const OUTRA_DATA = "Para outra data, duplique o contrato e encerre este.";
const OUTRO_CLIENTE = "Para outro cliente, duplique o contrato e encerre este.";
export const DICA_INICIO_TRAVADO = `Não muda depois de criado. ${OUTRA_DATA}`;
export const DICA_CLIENTE_TRAVADO = `Não muda depois de criado. ${OUTRO_CLIENTE}`;

/** O campo travado que a edição tentou mudar (null = nenhum). As datas vêm como "AAAA-MM-DD" */
export function campoTravadoMudou(
  antes: { clienteId: string; dataInicio: string },
  depois: { clienteId: string | null | undefined; dataInicio: string },
): { campo: "clienteId" | "dataInicio"; erro: string } | null {
  if (depois.clienteId !== antes.clienteId) return { campo: "clienteId", erro: `O cliente do contrato não muda. ${OUTRO_CLIENTE}` };
  if (depois.dataInicio.slice(0, 10) !== antes.dataInicio) return { campo: "dataInicio", erro: `A data de início não muda. ${OUTRA_DATA}` };
  return null;
}

/** Erro de UMA linha da importação, com a mensagem que a pessoa vê (a importação inteira volta atrás). */
export class ErroLinha extends Error {}

export const MSG_NADA_GRAVADO = "Nada foi gravado.";
/** A recusa da planilha com linhas em erro: tudo ou nada */
export const textoComErros = (n: number) => `${n === 1 ? "1 linha está" : `${n} linhas estão`} com erro. ${MSG_NADA_GRAVADO} Corrija a planilha e envie de novo.`;

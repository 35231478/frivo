/** O link público que não abre mais: as mesmas palavras na página e na resposta do PDF. Sem imports: vale na tela e no servidor. */
export interface TextoDoLink { titulo: string; texto: string }

export const textoLinkVencido = (empresa?: string | null): TextoDoLink => ({
  titulo: "Link vencido",
  texto: empresa ? `Este link venceu. Para receber o documento de novo, fale com ${empresa}.` : "Este link venceu. Peça à empresa que o enviou um novo envio do documento.",
});
export const textoEmRevisao = (empresa?: string | null): TextoDoLink => ({
  titulo: "Orçamento em revisão",
  texto: empresa ? `Este orçamento está em revisão. Para saber quando fica pronto, fale com ${empresa}.` : "Este orçamento está em revisão. Para saber quando fica pronto, fale com a empresa.",
});
/** O modelo do relatório exige a revisão do responsável técnico, e ela ainda não saiu */
export const textoRelatorioEmRevisao = (empresa?: string | null): TextoDoLink => ({
  titulo: "Relatório em revisão",
  texto: empresa ? `Este relatório está em revisão. Para saber quando fica pronto, fale com ${empresa}.` : "Este relatório está em revisão. Para saber quando fica pronto, fale com a empresa.",
});
export const textoCancelado = (empresa?: string | null): TextoDoLink => ({
  titulo: "Documento cancelado",
  texto: empresa ? `Este documento foi cancelado por ${empresa}. Se precisar dele, fale com a empresa.` : "Este documento foi cancelado pela empresa que o enviou. Se precisar dele, fale com a empresa.",
});

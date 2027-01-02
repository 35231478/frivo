/** O link público que não abre mais: as mesmas palavras na página e na resposta do PDF. Sem imports: vale na tela e no servidor. */
export interface TextoDoLink { titulo: string; texto: string }

export const textoLinkVencido = (empresa?: string | null): TextoDoLink => ({
  titulo: "Link vencido",
  texto: empresa ? `Este link venceu. Para receber o documento de novo, fale com ${empresa}.` : "Este link venceu. Peça à empresa que o enviou um novo envio do documento.",
});
/** O documento em rascunho, ou com o desconto à espera de aprovação: ainda não é para o cliente */
const EM_REVISAO = {
  orcamento: { nome: "Orçamento", este: "Este orçamento", pronto: "pronto" }, fatura: { nome: "Fatura", este: "Esta fatura", pronto: "pronta" },
  medicao: { nome: "Medição", este: "Esta medição", pronto: "pronta" }, aditivo: { nome: "Aditivo", este: "Este aditivo", pronto: "pronto" },
} as const;
export type DocumentoDoLink = keyof typeof EM_REVISAO;
export const textoEmRevisao = (empresa?: string | null, tipo: DocumentoDoLink = "orcamento"): TextoDoLink => {
  const d = EM_REVISAO[tipo];
  return { titulo: `${d.nome} em revisão`, texto: `${d.este} está em revisão. Para saber quando fica ${d.pronto}, fale com ${empresa || "a empresa"}.` };
};
/** O modelo do relatório exige a revisão do responsável técnico, e ela ainda não saiu */
export const textoRelatorioEmRevisao = (empresa?: string | null): TextoDoLink => ({
  titulo: "Relatório em revisão",
  texto: empresa ? `Este relatório está em revisão. Para saber quando fica pronto, fale com ${empresa}.` : "Este relatório está em revisão. Para saber quando fica pronto, fale com a empresa.",
});
export const textoCancelado = (empresa?: string | null): TextoDoLink => ({
  titulo: "Documento cancelado",
  texto: empresa ? `Este documento foi cancelado por ${empresa}. Se precisar dele, fale com a empresa.` : "Este documento foi cancelado pela empresa que o enviou. Se precisar dele, fale com a empresa.",
});

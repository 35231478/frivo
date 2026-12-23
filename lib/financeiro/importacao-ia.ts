/**
 * IMPORTAR ▾ › COM AJUDA DA IA (prova de 22/12, linha 61), como a tela de Importações do Conta Azul: vários documentos de
 * uma vez (XML da nota, foto ou PDF), cada um lido pelo mesmo Ler documento da Nova receita ou da Nova despesa; a pessoa
 * confere cada um na Nova, preenchida, e o Salvar volta para a fila. Arquivo puro (endereços, limites e textos).
 */
export type TipoImportacaoIa = "receita" | "despesa";

/** Quantos arquivos por vez (cada foto ou PDF é uma leitura com IA, no limite por hora do assistente) */
export const MAX_ARQUIVOS_IMPORTACAO = 10;

/** A página Importar de cada lista, no modo da IA (o caminho é o mesmo da planilha: o topo diz "Importar") */
export const PARAM_MODO_IA = "ia";
export const URL_IMPORTAR_IA: Record<TipoImportacaoIa, string> = {
  receita: `/financeiro/contas-receber/importar?modo=${PARAM_MODO_IA}`,
  despesa: `/financeiro/contas-pagar/importar?modo=${PARAM_MODO_IA}`,
};

export const ROTA_LEITURA: Record<TipoImportacaoIa, string> = {
  receita: "/api/contas-receber/ler-documento",
  despesa: "/api/contas-pagar/ler-documento",
};

const NOVA: Record<TipoImportacaoIa, string> = {
  receita: "/financeiro/contas-receber/nova",
  despesa: "/financeiro/contas-pagar/nova",
};

/** A Nova receita (ou despesa) com o documento da fila: só o id na URL; a leitura fica na memória da aba */
export const hrefNovaDaImportacao = (tipo: TipoImportacaoIa, id: string) => `${NOVA[tipo]}?importacao=${encodeURIComponent(id)}`;

export const ROTULO_IMPORTAR_IA = "Com ajuda da IA";

export const TEXTO_IMPORTACAO: Record<TipoImportacaoIa, { titulo: string; dica: string; contraparte: string; vazio: string; lista: string }> = {
  receita: {
    titulo: "Importar receitas com ajuda da IA",
    dica: "XML da nota emitida (NF-e ou NFS-e), foto ou PDF de nota, contrato ou pedido. Cada documento abre na Nova receita preenchido; nada é gravado antes do Salvar.",
    contraparte: "Cliente",
    vazio: "Envie os documentos das receitas: XML da nota, foto ou PDF.",
    lista: "/financeiro/contas-receber",
  },
  despesa: {
    titulo: "Importar despesas com ajuda da IA",
    dica: "XML da NF-e de compra, foto ou PDF de nota, boleto ou recibo. Cada documento abre na Nova despesa preenchido; nada é gravado antes do Salvar.",
    contraparte: "Fornecedor",
    vazio: "Envie os documentos das despesas: XML da NF-e, foto ou PDF.",
    lista: "/financeiro/contas-pagar",
  },
};

export type EstadoItemImportacao = "lendo" | "lido" | "erro" | "lancado";

export const ROTULO_ESTADO: Record<EstadoItemImportacao, string> = {
  lendo: "Lendo", lido: "A conferir", erro: "Não lido", lancado: "Lançado",
};

/** "3 arquivos a mais ficaram de fora: até 10 por vez." */
export function avisoExcesso(enviados: number): string | null {
  const fora = enviados - MAX_ARQUIVOS_IMPORTACAO;
  if (fora <= 0) return null;
  return `${fora} ${fora === 1 ? "arquivo ficou" : "arquivos ficaram"} de fora: até ${MAX_ARQUIVOS_IMPORTACAO} por vez.`;
}

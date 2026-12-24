/**
 * "Etiqueta ilegível" (app do técnico): o aparelho velho sem etiqueta, ou com ela apagada. Um toque deixa a visita
 * seguir sem marca e modelo, sem ninguém inventar o que não dá para ler, e o escritório recebe o aviso em Equipamentos ›
 * Conferir cadastro (e nas Pendências, que contam a mesma lista). Módulo PURO (servidor, escritório, app e testes).
 *
 * O aviso é uma linha de equipamento_alteracoes_campo com origem própria: não muda dado do cadastro. Fecha sozinho
 * quando a marca e o modelo entram na ficha, por quem for.
 */
export const ORIGEM_ILEGIVEL = "ILEGIVEL";
/** O "campo" da linha: não é coluna do equipamento, por isso não aceita Voltar nem Aplicar */
export const CAMPO_ILEGIVEL = "etiqueta";
export const VALOR_ILEGIVEL = "Ilegível";

export const ROTULO_ETIQUETA_ILEGIVEL = "Etiqueta ilegível";
/** Na OS, no lugar de "Falta a marca e o modelo no cadastro" */
export const TEXTO_ILEGIVEL_AVISADA = "Etiqueta ilegível: aviso ao escritório";
export const MSG_ILEGIVEL_AVISADA = "Escritório avisado: etiqueta ilegível.";
export const MSG_ILEGIVEL_GUARDADA = "Aviso guardado no celular: sobe quando houver sinal.";
export const DICA_ETIQUETA_ILEGIVEL = "Para o aparelho sem etiqueta ou com ela apagada. A visita segue e o escritório recebe o aviso.";
export const ACAO_ETIQUETA_ILEGIVEL = "Etiqueta do equipamento ilegível em campo";

export const ehAvisoDeEtiqueta = (a: { origem?: string | null }) => a.origem === ORIGEM_ILEGIVEL;

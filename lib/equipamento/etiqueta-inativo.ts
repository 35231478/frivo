/**
 * O aviso "etiqueta de cadastro inativo": o técnico leu em campo a etiqueta QR de um equipamento inativo e não pode
 * trocar (ou não há ativo no local). Vai para Equipamentos › Conferir cadastro, que conta nas Pendências, como a
 * "Etiqueta ilegível": uma linha de equipamento_alteracoes_campo com origem própria, sem mudar dado do cadastro. Fecha
 * sozinho quando a etiqueta sai do equipamento ou o cadastro é reativado. Módulo PURO.
 */
export const ORIGEM_QR_INATIVO = "QR_INATIVO";
/** O "campo" da linha: não é coluna do equipamento, por isso não aceita Voltar nem Aplicar */
export const CAMPO_QR_INATIVO = "etiquetaQr";
export const ROTULO_QR_INATIVO = "Cadastro inativo";
export const ACAO_QR_INATIVO = "Etiqueta de cadastro inativo lida em campo";
export const textoQrInativo = (codigo: string | null) => `Etiqueta ${codigo ?? "QR"} lida em campo com o cadastro inativo.`;
export const ehAvisoDeQrInativo = (a: { origem?: string | null }) => a.origem === ORIGEM_QR_INATIVO;

/**
 * D15 (O8): opções do contrato que são gravadas mas ainda não têm rotina nenhuma por trás. Ficam fora da tela
 * (formulário e visualização) enquanto não fazem nada. A coluna e o dado gravado continuam como estão: o
 * formulário reenvia o valor salvo sem mostrar o campo.
 *
 * Ponto único para religar: quando a rotina existir, troque o `false` da opção por `true`.
 * - renovacao: renovação automática ao fim da vigência e aviso de renovação ao cliente
 * - alertas: alerta de vencimento (dias antes) e alerta por e-mail ao cliente
 * - rtArtNoPdf: "Exibir responsável técnico e ART no PDF/relatório da OS"
 */
export const CONTRATO_OPCOES_ATIVAS: Readonly<Record<"renovacao" | "alertas" | "rtArtNoPdf", boolean>> = {
  renovacao: false,
  alertas: false,
  rtArtNoPdf: false,
};

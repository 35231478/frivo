/**
 * D15 (O8): opções do contrato que são gravadas mas ainda não têm rotina nenhuma por trás. Ficam fora da tela
 * (formulário e visualização) enquanto não fazem nada.
 *
 * Ponto único para religar: quando a rotina existir, troque o `false` da opção por `true`.
 * - rtArtNoPdf: "Exibir responsável técnico e ART no PDF/relatório da OS"
 */
export const CONTRATO_OPCOES_ATIVAS: Readonly<Record<"rtArtNoPdf", boolean>> = {
  rtArtNoPdf: false,
};

/**
 * Proposta 5.4 (CT-08): a renovação automática e os alertas por contrato não existem. A renovação é sempre da pessoa
 * (o botão Renovar, lib/contratos/renovacao) e o aviso do fim da vigência é um só, o da empresa
 * (Configurações › contratoAvisoDias). Os campos saíram da tela e do estado do formulário; as colunas ficam no banco
 * como estão, e a gravação do contrato (criar e editar) deixa de mexer nelas.
 */
export const CAMPOS_SEM_ROTINA = [
  "alertaDias", "alertaEmailCliente", "renovacaoAutomatica", "renovacaoMeses", "notificarClienteRenovacao", "notificarClienteDias",
] as const;

/** Os dados do contrato sem os campos que não existem mais (o que vier deles é ignorado; o gravado fica como está) */
export function semCamposSemRotina<T extends object>(dados: T): Omit<T, (typeof CAMPOS_SEM_ROTINA)[number]> {
  const resto = { ...dados } as Record<string, unknown>;
  for (const k of CAMPOS_SEM_ROTINA) delete resto[k];
  return resto as Omit<T, (typeof CAMPOS_SEM_ROTINA)[number]>;
}

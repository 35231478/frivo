/** Os endereços e o rótulo do aviso da Folha do mês, sem a regra da folha junto (o sino está em toda página) */
export const hrefFolhaDoMes = (competencia?: string) => `/financeiro/folha-do-mes${competencia ? `?mes=${competencia}` : ""}`;
export const HREF_CONFIGURAR_FOLHA = "/financeiro/folha-do-mes/configurar";
export const ROTULO_PENDENCIA_FOLHA = "Folha do mês a gerar";

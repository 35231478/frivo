import lista from "@/lib/fiscal/cnae-lista.json";

/**
 * As atividades da CNAE (subclasses da versão 2.3, IBGE): 1.332, em 87 divisões. Dado de referência, igual para todas
 * as empresas; a lista mora no código (cnae-lista.json) e chega ao navegador por /api/cnaes, só quando o campo abre.
 */
export interface AtividadeCnae { codigo: string; descricao: string }

export const CNAES: readonly AtividadeCnae[] = (lista as [string, string][]).map(([codigo, descricao]) => ({ codigo, descricao }));

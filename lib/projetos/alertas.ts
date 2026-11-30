/**
 * PROJETOS / OBRAS (O-6, PR C) — os ALERTAS da obra num lugar só (regras puras): o que é cada alerta, o rótulo, a aba
 * da obra que resolve e a ordem. O servidor (lib/projetos/alertas-server.ts) junta as fontes que já existem.
 */
export const TIPOS_ALERTA = ["ATRASADA", "MEDICAO_EMITIR", "MEDICAO_AGUARDANDO", "MATERIAL", "CUSTO", "PENDENCIA", "GARANTIA"] as const;
export type TipoAlerta = (typeof TIPOS_ALERTA)[number];

export const LABEL_ALERTA: Record<TipoAlerta, string> = {
  ATRASADA: "Atrasada",
  MEDICAO_EMITIR: "Medição a emitir",
  MEDICAO_AGUARDANDO: "Aguardando aprovação",
  MATERIAL: "Material faltando",
  CUSTO: "Custo acima do orçado",
  PENDENCIA: "Pendência vencida",
  GARANTIA: "Garantia a vencer",
};
/** A aba da obra que resolve cada alerta */
export const ABA_ALERTA: Record<TipoAlerta, string> = {
  ATRASADA: "resumo", MEDICAO_EMITIR: "medicoes", MEDICAO_AGUARDANDO: "medicoes", MATERIAL: "materiais", CUSTO: "custo", PENDENCIA: "entrega", GARANTIA: "entrega",
};
/** O tom: o que já passou do prazo é vermelho; o resto, atenção */
export const TOM_ALERTA: Record<TipoAlerta, "atrasado" | "atencao"> = {
  ATRASADA: "atrasado", MEDICAO_EMITIR: "atencao", MEDICAO_AGUARDANDO: "atencao", MATERIAL: "atencao", CUSTO: "atrasado", PENDENCIA: "atrasado", GARANTIA: "atencao",
};
/** Dias de antecedência do aviso de garantia da obra */
export const DIAS_GARANTIA = 30;

export interface Alerta { tipo: TipoAlerta; detalhe: string | null }

/** Na ordem da lista (TIPOS_ALERTA), sem repetir o tipo */
export function ordenarAlertas(l: readonly Alerta[]): Alerta[] {
  const vistos = new Set<TipoAlerta>();
  return [...l].sort((a, b) => TIPOS_ALERTA.indexOf(a.tipo) - TIPOS_ALERTA.indexOf(b.tipo)).filter((a) => (vistos.has(a.tipo) ? false : (vistos.add(a.tipo), true)));
}

export const hrefAlerta = (projetoId: string, a: Pick<Alerta, "tipo">) => `/projetos/${projetoId}?aba=${ABA_ALERTA[a.tipo]}`;

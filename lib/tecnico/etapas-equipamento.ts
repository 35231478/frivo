/**
 * App do técnico — o equipamento em ETAPAS: Antes › Checklist e medições › Depois. Regras puras (a tela,
 * components/tecnico/equipamento.tsx, só desenha). As etapas guiam; nenhuma trava: o técnico pode ir e voltar.
 */
export type EtapaEquipamento = "antes" | "checklist" | "depois";
export const ETAPAS_EQUIPAMENTO: readonly { id: EtapaEquipamento; rotulo: string; curto: string }[] = [
  { id: "antes", rotulo: "Antes", curto: "fotos antes" },
  { id: "checklist", rotulo: "Checklist e medições", curto: "checklist" },
  { id: "depois", rotulo: "Depois", curto: "fotos depois" },
];

export interface QuadroEquipamento {
  fotosAntes: number;
  fotosDepois: number;
  /** Itens do checklist com resposta (inclui N/A) */
  respondidos: number;
  /** Sem nada faltando (respostas, fotos e observações pedidas, formulário obrigatório) */
  completo: boolean;
}

/**
 * Onde o equipamento abre: nada feito → "Antes"; começado com falta → "Checklist"; completo → "Depois"
 * (a última foto e a observação, antes de concluir).
 */
export function etapaInicial(q: QuadroEquipamento): EtapaEquipamento {
  if (q.completo) return "depois";
  if (!q.fotosAntes && !q.respondidos) return "antes";
  return "checklist";
}

/** O visto de cada etapa: Antes e Depois com foto; o Checklist quando nada falta. */
export function etapasFeitas(q: QuadroEquipamento): Record<EtapaEquipamento, boolean> {
  return { antes: q.fotosAntes > 0, checklist: q.completo, depois: q.fotosDepois > 0 };
}

/**
 * T2 (9, leva de campo 05/12): o checklist sem "cara de IA" — a linha do item é sóbria e o ESTADO vai numa etiqueta
 * discreta em texto (o tom da linha: OK = concluída, Atenção = andamento, N/A = a fazer), nunca no botão pintado.
 * Sem resposta: nenhuma etiqueta.
 */
export type TomEtiqueta = "concluida" | "andamento" | "a-fazer";
export function etiquetaDaResposta(status: string | null | undefined): { rotulo: string; tom: TomEtiqueta } | null {
  if (status === "OK") return { rotulo: "OK", tom: "concluida" };
  if (status === "ATENCAO") return { rotulo: "Atenção", tom: "andamento" };
  if (status === "NAO_SE_APLICA") return { rotulo: "Não se aplica", tom: "a-fazer" };
  return null;
}

/** A etapa seguinte (null na última) */
export function proximaEtapa(e: EtapaEquipamento): EtapaEquipamento | null {
  const i = ETAPAS_EQUIPAMENTO.findIndex((x) => x.id === e);
  return ETAPAS_EQUIPAMENTO[i + 1]?.id ?? null;
}

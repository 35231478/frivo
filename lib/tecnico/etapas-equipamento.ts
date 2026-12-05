/**
 * App do técnico — o equipamento em ETAPAS: Antes › Checklist e medições › Depois. Regras puras (a tela,
 * components/tecnico/equipamento.tsx, só desenha). As etapas guiam; nenhuma trava: o técnico pode ir e voltar.
 */
import type { EtapasTipoOs } from "@/lib/os/perfil-tipo-os";

export type EtapaEquipamento = "antes" | "checklist" | "depois" | "fotos";
export interface DefEtapa { id: EtapaEquipamento; rotulo: string; curto: string }
export const ETAPAS_EQUIPAMENTO: readonly DefEtapa[] = [
  { id: "antes", rotulo: "Antes", curto: "fotos antes" },
  { id: "checklist", rotulo: "Checklist e medições", curto: "checklist" },
  { id: "depois", rotulo: "Depois", curto: "fotos depois" },
];
/** T2 (13): vistoria — Fotos › Checklist e medições (sem antes e depois) */
export const ETAPAS_VISTORIA: readonly DefEtapa[] = [
  { id: "fotos", rotulo: "Fotos", curto: "fotos" },
  { id: "checklist", rotulo: "Checklist e medições", curto: "checklist" },
];

/** T2 (13): as etapas do equipamento vêm do tipo de OS (sem tipo ou tipo antigo: Antes › Checklist › Depois) */
export const etapasDoTipo = (etapas: EtapasTipoOs | null | undefined): readonly DefEtapa[] => (etapas === "FOTOS" ? ETAPAS_VISTORIA : ETAPAS_EQUIPAMENTO);

export interface QuadroEquipamento {
  fotosAntes: number;
  fotosDepois: number;
  /** Fotos gerais do equipamento (sem antes/depois nem item): a etapa "Fotos" da vistoria */
  fotosGerais?: number;
  /** Itens do checklist com resposta (inclui N/A) */
  respondidos: number;
  /** Sem nada faltando (respostas, fotos e observações pedidas, formulário obrigatório) */
  completo: boolean;
}

/**
 * Onde o equipamento abre: nada feito → a primeira etapa ("Antes", ou "Fotos" na vistoria); começado com falta →
 * "Checklist"; completo → a última ("Depois": a última foto e a observação, antes de concluir).
 */
export function etapaInicial(q: QuadroEquipamento, etapas: readonly DefEtapa[] = ETAPAS_EQUIPAMENTO): EtapaEquipamento {
  if (q.completo) return etapas[etapas.length - 1].id;
  if (!q.fotosAntes && !(q.fotosGerais ?? 0) && !q.respondidos) return etapas[0].id;
  return "checklist";
}

/** O visto de cada etapa: Antes, Depois e Fotos com foto; o Checklist quando nada falta. */
export function etapasFeitas(q: QuadroEquipamento): Record<EtapaEquipamento, boolean> {
  return { antes: q.fotosAntes > 0, checklist: q.completo, depois: q.fotosDepois > 0, fotos: (q.fotosGerais ?? 0) > 0 };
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
export function proximaEtapa(e: EtapaEquipamento, etapas: readonly DefEtapa[] = ETAPAS_EQUIPAMENTO): EtapaEquipamento | null {
  const i = etapas.findIndex((x) => x.id === e);
  return etapas[i + 1]?.id ?? null;
}

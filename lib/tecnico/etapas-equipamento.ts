/**
 * App do técnico — o equipamento em ETAPAS: Fotos (antes e depois automático) › Checklist e medições, ou, conforme o
 * tipo de OS, Antes › Checklist e medições › Depois (em abas) e a vistoria. Regras puras (a tela,
 * components/tecnico/equipamento.tsx, só desenha). As etapas guiam; nenhuma trava: o técnico pode ir e voltar.
 */
import type { EtapasTipoOs } from "@/lib/os/perfil-tipo-os";

export type EtapaEquipamento = "antes" | "checklist" | "depois" | "fotos" | "antesDepois";
export interface DefEtapa { id: EtapaEquipamento; rotulo: string; curto: string }
/** Antes e depois EM ABAS (ANTES_DEPOIS_ABAS): Antes › Checklist e medições › Depois, cada aba com a sua câmera */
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
/**
 * A1: antes e depois AUTOMÁTICO (o padrão de fábrica) — Fotos (os grupos Antes e Depois, uma câmera só) › Checklist e
 * medições. O grupo de cada foto vem do passo ("Iniciar limpeza"), não da aba: lib/tecnico/camera-antes-depois
 */
export const ETAPAS_ANTES_DEPOIS_AUTO: readonly DefEtapa[] = [
  { id: "antesDepois", rotulo: "Fotos", curto: "fotos" },
  { id: "checklist", rotulo: "Checklist e medições", curto: "checklist" },
];

/**
 * T2 (13): as etapas do equipamento vêm do tipo de OS. Sem tipo, tipo antigo ou o padrão (ANTES_DEPOIS): o antes e
 * depois automático (A1); "em abas": Antes › Checklist › Depois; vistoria: Fotos › Checklist.
 */
export const etapasDoTipo = (etapas: EtapasTipoOs | null | undefined): readonly DefEtapa[] =>
  (etapas === "FOTOS" ? ETAPAS_VISTORIA : etapas === "ANTES_DEPOIS_ABAS" ? ETAPAS_EQUIPAMENTO : ETAPAS_ANTES_DEPOIS_AUTO);

/**
 * A etapa do meio diz o que tem nela: com checklist, "Checklist e medições"; sem checklist e com formulário ligado,
 * "Formulário"; sem nenhum dos dois, "Situação" (só a observação e como o equipamento ficou).
 */
export function comRotuloDoConteudo(etapas: readonly DefEtapa[], tem: { checklist: boolean; formulario: boolean }): readonly DefEtapa[] {
  if (tem.checklist) return etapas;
  const nome = tem.formulario ? { rotulo: "Formulário", curto: "formulário" } : { rotulo: "Situação", curto: "situação" };
  return etapas.map((e) => (e.id === "checklist" ? { ...e, ...nome } : e));
}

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

/**
 * P-07: a etapa das fotos que faltam (o atalho do "Antes de concluir" abre o equipamento nela): no automático, "Fotos";
 * em abas, "Antes" se falta foto de antes, senão "Depois"; na vistoria, "Fotos". Null = o tipo não tem etapa de foto.
 */
export function etapaDasFotos(etapas: readonly DefEtapa[], faltaAntes: boolean): EtapaEquipamento | null {
  const tem = (id: EtapaEquipamento) => etapas.some((e) => e.id === id);
  if (tem("antesDepois")) return "antesDepois";
  if (tem("antes") && tem("depois")) return faltaAntes ? "antes" : "depois";
  return tem("fotos") ? "fotos" : null;
}

/** O visto de cada etapa: Antes, Depois e Fotos com foto; as Fotos do automático com antes E depois; o Checklist quando nada falta. */
export function etapasFeitas(q: QuadroEquipamento): Record<EtapaEquipamento, boolean> {
  return {
    antes: q.fotosAntes > 0, checklist: q.completo, depois: q.fotosDepois > 0, fotos: (q.fotosGerais ?? 0) > 0,
    antesDepois: q.fotosAntes > 0 && q.fotosDepois > 0,
  };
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

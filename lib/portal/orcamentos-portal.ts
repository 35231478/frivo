/**
 * PC2-14: a aba Orçamentos do portal, com o histórico. Antes o orçamento só aparecia em "Precisa de você" enquanto
 * estava enviado: aprovado ou recusado, sumia do portal. Agora fica numa lista, em três grupos:
 *  - Enviados: os que esperam resposta (com "Para responder") e os que venceram sem resposta ("Vencido");
 *  - Aprovados: os aprovados (e os que viraram contrato), com quem aprovou;
 *  - Recusados: com quem recusou e o motivo.
 * Rascunho e cancelado não aparecem: o cliente nunca os recebeu, ou a empresa os retirou.
 */
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { etapaCiclo, type EtapaCiclo } from "@/lib/orcamentos/ciclo";
import { chaveDiaCivil } from "@/lib/fuso";
import { tituloDoOrcamentoParaOCliente } from "@/lib/orcamentos/proposta";
import { linkDoOrcamentoNoPortal } from "@/lib/portal/paginas-publicas";
import type { TomStatus } from "@/components/ui/status-pill";

export type GrupoHistorico = "enviados" | "aprovados" | "recusados";
export const GRUPOS_HISTORICO: { id: GrupoHistorico; titulo: string }[] = [
  { id: "enviados", titulo: "Enviados" },
  { id: "aprovados", titulo: "Aprovados" },
  { id: "recusados", titulo: "Recusados" },
];

export interface OrcamentoDoHistorico {
  id: string;
  codigo: string;
  nome: string;
  tipo: string;
  status: string;
  totalGeral: unknown;
  /** a proposta de contrato sem itens vale pelo valor mensal */
  valorMensal?: unknown;
  validadeEm: Date | null;
  tokenPublico: string;
  enviadoEm: Date | null;
  visualizadoEm: Date | null;
  assinadoEm: Date | null;
  assinadoPor: string | null;
  recusadoEm: Date | null;
  recusadoPor: string | null;
  recusaMotivo: string | null;
  criadoEm: Date;
  unidade?: { nome: string } | null;
}

export interface LinhaDoHistorico {
  id: string;
  /** "Orçamento ORC-9004" ou "Proposta ORC-9004" */
  rotulo: string;
  nome: string;
  /** Quando e quem: "Enviado em 17/12/2026 · válido até 06/01/2027" */
  apoio: string;
  /** O motivo da recusa, quando houver */
  motivo: string | null;
  local: string | null;
  valor: number;
  situacao: { texto: string; tom: TomStatus };
  href: string;
  /** Para ordenar dentro do grupo (o mais recente primeiro) */
  em: number;
}

const dia = (d: Date | null | undefined) => (d ? chaveDiaCivil(d).split("-").reverse().join("/") : null);

const SITUACAO: Partial<Record<EtapaCiclo, { texto: string; tom: TomStatus }>> = {
  ENVIADO: { texto: "Para responder", tom: "atencao" },
  VISUALIZADO: { texto: "Para responder", tom: "atencao" },
  EXPIRADO: { texto: "Vencido", tom: "previsto" },
  APROVADO: { texto: "Aprovado", tom: "ok" },
  CONVERTIDO: { texto: "Aprovado", tom: "ok" },
  RECUSADO: { texto: "Recusado", tom: "atrasado" },
};

function grupoDa(etapa: EtapaCiclo): GrupoHistorico | null {
  switch (etapa) {
    case "ENVIADO": case "VISUALIZADO": case "EXPIRADO": return "enviados";
    case "APROVADO": case "CONVERTIDO": return "aprovados";
    case "RECUSADO": return "recusados";
    default: return null;
  }
}

/** Os orçamentos do histórico em grupos, cada um do mais recente para o mais antigo */
export function historicoDeOrcamentos(orcamentos: readonly OrcamentoDoHistorico[], agora: Date = new Date()): Record<GrupoHistorico, LinhaDoHistorico[]> {
  const grupos: Record<GrupoHistorico, LinhaDoHistorico[]> = { enviados: [], aprovados: [], recusados: [] };
  for (const o of orcamentos) {
    const etapa = etapaCiclo(o, agora);
    const grupo = grupoDa(etapa);
    if (!grupo) continue;
    const quando = grupo === "aprovados" ? o.assinadoEm : grupo === "recusados" ? o.recusadoEm : o.enviadoEm;
    const apoio = grupo === "aprovados"
      ? [quando && `Aprovado em ${dia(quando)}`, o.assinadoPor && `por ${o.assinadoPor}`].filter(Boolean).join(" ")
      : grupo === "recusados"
        ? [quando && `Recusado em ${dia(quando)}`, o.recusadoPor && `por ${o.recusadoPor}`].filter(Boolean).join(" ")
        : [quando && `Enviado em ${dia(quando)}`, o.validadeEm && (etapa === "EXPIRADO" ? `venceu em ${dia(o.validadeEm)}` : `válido até ${dia(o.validadeEm)}`)].filter(Boolean).join(" · ");
    grupos[grupo].push({
      id: o.id, rotulo: tituloDoOrcamentoParaOCliente({ codigo: o.codigo, proposta: o.tipo === "PROPOSTA_CONTRATO" }), nome: o.nome, apoio,
      motivo: grupo === "recusados" ? o.recusaMotivo?.trim() || null : null, local: o.unidade?.nome ?? null,
      valor: valorDaNegociacao(o), situacao: SITUACAO[etapa]!, href: linkDoOrcamentoNoPortal(o.tokenPublico),
      em: (quando ?? o.criadoEm).getTime(),
    });
  }
  for (const g of Object.values(grupos)) g.sort((a, b) => b.em - a.em);
  return grupos;
}

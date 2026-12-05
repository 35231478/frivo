/**
 * Teste de campo 05/12 (R3): conferência da OS, PREVISTO x EXECUTADO. Regra PURA (serve na tela e no servidor).
 *  - Previsto: os equipamentos DISTINTOS vinculados à OS (visitas não canceladas e o equipamento principal). Quando a
 *    OS veio de um orçamento, também o que ele previa: itens de serviço (soma das quantidades) e equipamentos cobertos.
 *  - Executado: dos previstos, os atendidos (marcados em visita não cancelada) e os não atendidos, com o nome.
 * A conta de atendidos é a mesma de `contarEquipamentosAtendidos` (lib/os/equipamentos-atendidos.ts; OS antiga
 * concluída sem vínculo: o principal conta); aqui também sai QUAIS ficaram sem atender.
 */
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";

interface EquipamentoDaOs { id: string; nome?: string | null; marca?: string | null; modelo?: string | null; patrimonio?: string | null }
export interface EntradaPrevisto {
  status: string;
  equipamentoId?: string | null;
  equipamento?: EquipamentoDaOs | null;
  atividades?: { status: string; equipamentos?: { feito: boolean; equipamentoId?: string | null; equipamento?: EquipamentoDaOs | null }[] }[];
  orcamentoOrigem?: { codigo: string; servicos?: { quantidade: unknown }[]; equipamentosCobertos?: string[] } | null;
}

export interface PrevistoExecutado {
  previstos: number;
  atendidos: number;
  naoAtendidos: { id: string; nome: string }[];
  /** O que o orçamento de origem previa (null = a OS não veio de orçamento) */
  orcamento: { codigo: string; servicos: number; equipamentos: number; foraDaOs: number } | null;
}

const rotulo = (e: EquipamentoDaOs) => {
  const nome = nomeDoEquipamento(e);
  return e.patrimonio?.trim() ? `${nome} (${e.patrimonio.trim()})` : nome;
};

/** null = nada a conferir (sem equipamento e sem orçamento de origem) */
export function previstoExecutado(os: EntradaPrevisto): PrevistoExecutado | null {
  const ativas = (os.atividades ?? []).filter((a) => a.status !== "CANCELADA");
  const previstos = new Map<string, EquipamentoDaOs>();
  for (const a of ativas) for (const v of a.equipamentos ?? []) {
    const id = v.equipamento?.id ?? v.equipamentoId;
    if (id && !previstos.has(id)) previstos.set(id, v.equipamento ?? { id });
  }
  const principalId = os.equipamento?.id ?? os.equipamentoId ?? null;
  if (principalId && !previstos.has(principalId)) previstos.set(principalId, os.equipamento ?? { id: principalId });

  // Os atendidos: a mesma regra do relatório e do cabeçalho (só entre os previstos)
  const semVinculo = !(os.atividades ?? []).some((a) => (a.equipamentos ?? []).length);
  const atendidos = new Set<string>();
  for (const a of ativas) for (const v of a.equipamentos ?? []) {
    const id = v.equipamento?.id ?? v.equipamentoId;
    if (id && v.feito) atendidos.add(id);
  }
  if (principalId && os.status === "CONCLUIDA" && semVinculo) atendidos.add(principalId);

  const o = os.orcamentoOrigem;
  const orcamento = o
    ? {
        codigo: o.codigo,
        servicos: (o.servicos ?? []).reduce((s, x) => s + (Number(x.quantidade) || 0), 0),
        equipamentos: new Set(o.equipamentosCobertos ?? []).size,
        foraDaOs: [...new Set(o.equipamentosCobertos ?? [])].filter((id) => !previstos.has(id)).length,
      }
    : null;
  if (!previstos.size && !orcamento) return null;

  return {
    previstos: previstos.size,
    atendidos: atendidos.size,
    naoAtendidos: [...previstos.values()].filter((e) => !atendidos.has(e.id)).map((e) => ({ id: e.id, nome: rotulo(e) })),
    orcamento,
  };
}

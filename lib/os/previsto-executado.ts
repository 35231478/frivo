/**
 * Teste de campo 05/12 (R3): conferência da OS, PREVISTO x EXECUTADO. Regra PURA (serve na tela e no servidor).
 *  - Vinculados: os equipamentos DISTINTOS vinculados à OS (visitas não canceladas e o equipamento principal). Quando a
 *    OS veio de um orçamento, também o que ele previa: itens de serviço (soma das quantidades) e equipamentos cobertos.
 *  - Executado: dos vinculados, os atendidos (marcados em visita não cancelada) e os não atendidos, com o nome.
 * A conta de atendidos é a mesma de `contarEquipamentosAtendidos` (lib/os/equipamentos-atendidos.ts; OS antiga
 * concluída sem vínculo: o principal conta); aqui também sai QUAIS ficaram sem atender.
 *
 * A25 (segunda rodada, item 7): PREVISTO x VINCULADO. O previsto é a `quantidadePrevista` da OS (quantos equipamentos
 * ela deve atender): vem do orçamento ao gerar a OS (`previstoDoOrcamento`) ou é digitado na OS. Informado e diferente
 * dos vinculados, a OS e o relatório avisam: "Previstos 16, vinculados 15". Não informado (nulo), nada é comparado.
 */
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";

interface EquipamentoDaOs { id: string; nome?: string | null; marca?: string | null; modelo?: string | null; patrimonio?: string | null }
interface AtividadeDaOs { status: string; equipamentos?: { feito: boolean; equipamentoId?: string | null; equipamento?: EquipamentoDaOs | null }[] }
export interface EntradaVinculados {
  equipamentoId?: string | null;
  equipamento?: EquipamentoDaOs | null;
  atividades?: AtividadeDaOs[];
}
export interface EntradaPrevisto extends EntradaVinculados {
  status: string;
  /** A25: o previsto da OS (nulo ou ausente = não informado) */
  quantidadePrevista?: number | null;
  orcamentoOrigem?: { codigo: string; servicos?: { quantidade: unknown }[]; equipamentosCobertos?: string[] } | null;
}

export interface PrevistoExecutado {
  /** A25: o previsto da OS (null = não informado) */
  previsto: number | null;
  vinculados: number;
  atendidos: number;
  naoAtendidos: { id: string; nome: string }[];
  /** A25: "Previstos 16, vinculados 15" quando o previsto foi informado e é diferente dos vinculados */
  aviso: string | null;
  /** O que o orçamento de origem previa (null = a OS não veio de orçamento) */
  orcamento: { codigo: string; servicos: number; equipamentos: number; foraDaOs: number } | null;
}

const rotulo = (e: EquipamentoDaOs) => {
  const nome = nomeDoEquipamento(e);
  return e.patrimonio?.trim() ? `${nome} (${e.patrimonio.trim()})` : nome;
};

/** Limite do campo "Equipamentos previstos" (a tela e o servidor usam o mesmo) */
export const PREVISTO_MAXIMO = 9999;

/**
 * Os equipamentos DISTINTOS vinculados à OS: os das visitas não canceladas e o principal. A mesma conta na central da
 * OS e no relatório (um jeito só).
 */
export function equipamentosVinculados(os: EntradaVinculados): Map<string, EquipamentoDaOs> {
  const vinculados = new Map<string, EquipamentoDaOs>();
  for (const a of os.atividades ?? []) {
    if (a.status === "CANCELADA") continue;
    for (const v of a.equipamentos ?? []) {
      const id = v.equipamento?.id ?? v.equipamentoId;
      if (id && !vinculados.has(id)) vinculados.set(id, v.equipamento ?? { id });
    }
  }
  const principalId = os.equipamento?.id ?? os.equipamentoId ?? null;
  if (principalId && !vinculados.has(principalId)) vinculados.set(principalId, os.equipamento ?? { id: principalId });
  return vinculados;
}

/** "Previstos 16, vinculados 15" (null quando o previsto não foi informado ou bate com os vinculados) */
export function avisoPrevistoVinculado(previsto: number | null | undefined, vinculados: number): string | null {
  if (previsto === null || previsto === undefined || previsto === vinculados) return null;
  return `${previsto === 1 ? "Previsto" : "Previstos"} ${previsto}, ${vinculados === 1 ? "vinculado" : "vinculados"} ${vinculados}`;
}

/**
 * O previsto que o orçamento dá à OS gerada dele: os equipamentos cobertos (proposta), quando ele lista algum; sem eles,
 * a soma das quantidades INTEIRAS dos serviços (16 limpezas e 1 visita dão 17; 3,5 horas de mão de obra não contam).
 * null = o orçamento não diz quantos (a OS nasce sem previsto).
 */
export function previstoDoOrcamento(orc: { servicos?: { quantidade: unknown }[]; equipamentosCobertos?: string[] | null }): number | null {
  const cobertos = new Set(orc.equipamentosCobertos ?? []).size;
  if (cobertos > 0) return Math.min(cobertos, PREVISTO_MAXIMO);
  const soma = (orc.servicos ?? []).reduce((s, x) => {
    const q = Number(x.quantidade);
    return Number.isInteger(q) && q > 0 ? s + q : s;
  }, 0);
  return soma > 0 ? Math.min(soma, PREVISTO_MAXIMO) : null;
}

/**
 * O que o PUT da OS aceita no campo: inteiro de 1 a PREVISTO_MAXIMO, ou vazio (null = não informado).
 * `undefined` = valor inválido (o servidor responde no campo).
 */
export function lerPrevistoDigitado(v: unknown): number | null | undefined {
  if (v === null || (typeof v === "string" && !v.trim())) return null;
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= PREVISTO_MAXIMO ? n : undefined;
}

/** null = nada a conferir (sem equipamento, sem previsto e sem orçamento de origem) */
export function previstoExecutado(os: EntradaPrevisto): PrevistoExecutado | null {
  const ativas = (os.atividades ?? []).filter((a) => a.status !== "CANCELADA");
  const vinculados = equipamentosVinculados(os);
  const principalId = os.equipamento?.id ?? os.equipamentoId ?? null;

  // Os atendidos: a mesma regra do relatório e do cabeçalho (só entre os vinculados)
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
        foraDaOs: [...new Set(o.equipamentosCobertos ?? [])].filter((id) => !vinculados.has(id)).length,
      }
    : null;
  const previsto = os.quantidadePrevista ?? null;
  if (!vinculados.size && !orcamento && previsto === null) return null;

  return {
    previsto,
    vinculados: vinculados.size,
    atendidos: atendidos.size,
    naoAtendidos: [...vinculados.values()].filter((e) => !atendidos.has(e.id)).map((e) => ({ id: e.id, nome: rotulo(e) })),
    aviso: avisoPrevistoVinculado(previsto, vinculados.size),
    orcamento,
  };
}

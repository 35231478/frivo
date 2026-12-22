/**
 * FRIVO IA, FASE 3 (item 7) — aprender com os orçamentos ganhos e perdidos: a margem que fecha, por tipo de serviço e
 * por cliente. Regra pura (sem banco), só com o que a empresa já decidiu:
 *  - ganho = aprovado (ou convertido); perdido = recusado. Cancelado e vencido não contam (não foi o cliente que decidiu);
 *  - a margem do orçamento é a mesma do formulário: venda sem ISS menos o custo dos materiais e produtos. Orçamento com
 *    item sem custo fica fora (a margem dele seria inventada);
 *  - sempre diz em quantos orçamentos se baseou; abaixo do mínimo, não indica margem nenhuma (sem palpite).
 */

/** Orçamentos decididos, com margem conhecida, para indicar a margem de um grupo */
export const AMOSTRA_MINIMA = 8;
/** Ganhos, dentro da amostra, para a faixa dos ganhos */
export const GANHOS_MINIMOS = 4;
/** Quanto tempo para trás olhar */
export const MESES_HISTORICO = 24;
/** Teto de orçamentos lidos (os mais recentes) */
export const ORCAMENTOS_MAX = 600;

export interface OrcamentoDecidido {
  id: string;
  ganho: boolean;
  /** Margem sobre a venda (%) */
  margem: number;
  clienteId: string;
  clienteNome: string;
  /** Os tipos de serviço do orçamento (categoria do serviço no cadastro; sem categoria, o nome do serviço) */
  tipos: string[];
}

export interface Faixa { baixa: number; mediana: number; alta: number }

export interface MargemDoGrupo {
  grupo: "cliente" | "tipo" | "empresa";
  chave: string;
  rotulo: string;
  /** Orçamentos em que se baseou (ganhos + perdidos) */
  base: number;
  ganhos: number;
  perdidos: number;
  /** % dos decididos que foram ganhos */
  taxaGanho: number;
  /** A faixa (quartis) das margens dos ganhos; null = poucos para indicar */
  fecha: Faixa | null;
  /** A mediana das margens dos perdidos (com 2 ou mais); null = não há */
  medianaPerdidos: number | null;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Quantil com interpolação linear (q entre 0 e 1) de uma lista JÁ ORDENADA */
export function quantil(ordenada: readonly number[], q: number): number {
  if (!ordenada.length) return NaN;
  const pos = (ordenada.length - 1) * q;
  const i = Math.floor(pos);
  const f = pos - i;
  return ordenada[i] + (i + 1 < ordenada.length ? f * (ordenada[i + 1] - ordenada[i]) : 0);
}

/** A margem de um conjunto de orçamentos: sem a amostra mínima, `fecha` fica null (sem palpite) */
export function margemDoGrupo(grupo: MargemDoGrupo["grupo"], chave: string, rotulo: string, lista: readonly OrcamentoDecidido[]): MargemDoGrupo {
  const ganhos = lista.filter((o) => o.ganho).map((o) => o.margem).sort((a, b) => a - b);
  const perdidos = lista.filter((o) => !o.ganho).map((o) => o.margem).sort((a, b) => a - b);
  const base = ganhos.length + perdidos.length;
  const suficiente = base >= AMOSTRA_MINIMA && ganhos.length >= GANHOS_MINIMOS;
  return {
    grupo, chave, rotulo, base, ganhos: ganhos.length, perdidos: perdidos.length,
    taxaGanho: base ? Math.round((ganhos.length / base) * 100) : 0,
    fecha: suficiente ? { baixa: r1(quantil(ganhos, 0.25)), mediana: r1(quantil(ganhos, 0.5)), alta: r1(quantil(ganhos, 0.75)) } : null,
    medianaPerdidos: suficiente && perdidos.length >= 2 ? r1(quantil(perdidos, 0.5)) : null,
  };
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/**
 * A margem que fecha para um orçamento: a do cliente dele, a de cada tipo de serviço que ele tem e a da empresa toda.
 * O próprio orçamento nunca entra na conta.
 */
export function margensParaOrcamento(
  decididos: readonly OrcamentoDecidido[],
  alvo: { id: string; clienteId: string | null; clienteNome: string | null; tipos: readonly string[] },
): { cliente: MargemDoGrupo | null; tipos: MargemDoGrupo[]; empresa: MargemDoGrupo } {
  const outros = decididos.filter((o) => o.id !== alvo.id);
  const unicos = new Map<string, string>();
  for (const t of alvo.tipos) if (t.trim() && !unicos.has(norm(t))) unicos.set(norm(t), t.trim());
  const tiposUnicos = [...unicos.entries()];
  return {
    cliente: alvo.clienteId ? margemDoGrupo("cliente", alvo.clienteId, alvo.clienteNome ?? "Cliente", outros.filter((o) => o.clienteId === alvo.clienteId)) : null,
    tipos: tiposUnicos.map(([k, rotulo]) => margemDoGrupo("tipo", k, rotulo, outros.filter((o) => o.tipos.some((t) => norm(t) === k)))),
    empresa: margemDoGrupo("empresa", "empresa", "Todos os orçamentos", outros),
  };
}

/**
 * A margem a usar quando a pessoa pede "a margem que costuma fechar": a mediana dos ganhos do grupo mais próximo que
 * tem amostra (cliente; senão o tipo de serviço com mais orçamentos; senão a empresa). Nenhum com amostra: null.
 */
export function margemSugerida(m: ReturnType<typeof margensParaOrcamento>): { margem: number; grupo: MargemDoGrupo } | null {
  const ordem = [m.cliente, ...[...m.tipos].sort((a, b) => b.base - a.base), m.empresa].filter((g): g is MargemDoGrupo => !!g);
  const g = ordem.find((x) => x.fecha);
  return g ? { margem: g.fecha!.mediana, grupo: g } : null;
}

/** A frase do grupo para a tela (curta, sem palpite quando falta amostra) */
export function fraseDoGrupo(g: MargemDoGrupo): string {
  const base = `${g.base} ${g.base === 1 ? "orçamento" : "orçamentos"}`;
  if (!g.fecha) return `Poucos dados: ${base} decididos (mínimo ${AMOSTRA_MINIMA}, com ${GANHOS_MINIMOS} aprovados).`;
  const pct = (v: number) => `${v.toFixed(1).replace(".", ",").replace(",0", "")}%`;
  return `Aprovados fecharam entre ${pct(g.fecha.baixa)} e ${pct(g.fecha.alta)} (mediana ${pct(g.fecha.mediana)}), em ${base}.`;
}

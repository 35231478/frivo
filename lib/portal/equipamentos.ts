/**
 * Portal do cliente — os EQUIPAMENTOS do cliente: a situação de cada um, a busca, os filtros e o agrupamento por local.
 * Regra pura (servidor e navegador); quem busca no banco é lib/portal/equipamentos-server.
 *
 * Situação (uma só por equipamento, a mais urgente vence):
 *  - ATRASADA: há manutenção prevista (OS/PMOC) de um dia que já passou e ainda não feita;
 *  - OCORRENCIA: há ocorrência do PMOC aberta ou em andamento;
 *  - EM_DIA: tem manutenção feita ou prevista e nada atrasado;
 *  - SEM_PROGRAMACAO: nenhum atendimento nem previsão (dizer "em dia" de quem nunca foi atendido enganaria).
 */
import type { TomStatus } from "@/components/ui/status-pill";

export const SITUACOES_EQUIP_PORTAL = ["ATRASADA", "OCORRENCIA", "EM_DIA", "SEM_PROGRAMACAO"] as const;
export type SituacaoEquipPortal = (typeof SITUACOES_EQUIP_PORTAL)[number];

export const LABEL_SITUACAO_EQUIP: Record<SituacaoEquipPortal, string> = {
  ATRASADA: "Atrasada",
  OCORRENCIA: "Com ocorrência aberta",
  EM_DIA: "Em dia",
  SEM_PROGRAMACAO: "Sem programação",
};
export const TOM_SITUACAO_EQUIP: Record<SituacaoEquipPortal, TomStatus> = {
  ATRASADA: "atrasado", OCORRENCIA: "atencao", EM_DIA: "ok", SEM_PROGRAMACAO: "previsto",
};

/** A linha da lista do portal (já pronta para a tela: datas em "AAAA-MM-DD", textos formatados) */
export interface EquipamentoPortal {
  id: string;
  nome: string;
  /** O modelo só quando é um código diferente do nome */
  modelo: string | null;
  marca: string | null;
  tipo: string;
  capacidade: string | null;
  numeroSerie: string | null;
  tag: string | null;
  localId: string;
  local: string;
  /** Setor e ambiente ("1º andar · Recepção") */
  setor: string | null;
  /** O código da etiqueta emitida pelo escritório (null: sem etiqueta) */
  etiqueta: string | null;
  /** Endereço da miniatura (null: sem foto) */
  foto: string | null;
  ultima: string | null;
  proxima: string | null;
  ocorrenciasAbertas: number;
  situacao: SituacaoEquipPortal;
}

/** A situação pela regra do topo. `pendentes`: os dias ("AAAA-MM-DD") da manutenção prevista e não feita. */
export function situacaoDoEquipamento(x: { pendentes: readonly string[]; ultima: string | null; ocorrenciasAbertas: number }, hoje: string): SituacaoEquipPortal {
  if (x.pendentes.some((d) => d < hoje)) return "ATRASADA";
  if (x.ocorrenciasAbertas > 0) return "OCORRENCIA";
  if (x.pendentes.length || x.ultima) return "EM_DIA";
  return "SEM_PROGRAMACAO";
}

/** A próxima prevista: o dia pendente mais antigo (o atrasado aparece no lugar da próxima, que é o que falta fazer) */
export const proximaPrevista = (pendentes: readonly string[]): string | null => (pendentes.length ? [...pendentes].sort()[0] : null);

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca por nome, marca, modelo, tipo, capacidade, série, TAG, etiqueta, local e setor — todas as palavras, sem acento */
export function combinaBuscaPortal(e: EquipamentoPortal, busca: string): boolean {
  const termo = normalizar(busca.trim());
  if (!termo) return true;
  const texto = normalizar([e.nome, e.marca, e.modelo, e.tipo, e.capacidade, e.numeroSerie, e.tag, e.etiqueta, e.local, e.setor].filter(Boolean).join(" "));
  const semPonto = texto.replace(/(\d)[.,](\d)/g, "$1$2");
  return termo.split(/\s+/).every((p) => texto.includes(p) || semPonto.includes(p.replace(/(\d)[.,](\d)/g, "$1$2")));
}

export interface FiltroEquipPortal { busca?: string; local?: string; tipo?: string; situacao?: string }

export function filtrarEquipamentosPortal(lista: readonly EquipamentoPortal[], f: FiltroEquipPortal): EquipamentoPortal[] {
  return lista.filter((e) =>
    (!f.local || e.localId === f.local) &&
    (!f.tipo || e.tipo === f.tipo) &&
    (!f.situacao || e.situacao === f.situacao) &&
    combinaBuscaPortal(e, f.busca ?? ""));
}

const comparar = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

/** Agrupado por local (ordem do nome do local), cada grupo na ordem do nome do equipamento */
export function agruparPorLocal(lista: readonly EquipamentoPortal[]): { localId: string; local: string; itens: EquipamentoPortal[] }[] {
  const grupos = new Map<string, { localId: string; local: string; itens: EquipamentoPortal[] }>();
  for (const e of lista) {
    const g = grupos.get(e.localId) ?? { localId: e.localId, local: e.local, itens: [] };
    g.itens.push(e);
    grupos.set(e.localId, g);
  }
  return [...grupos.values()].sort((a, b) => comparar(a.local, b.local)).map((g) => ({ ...g, itens: [...g.itens].sort((a, b) => comparar(a.nome, b.nome)) }));
}

/** As opções dos filtros (só o que existe na lista do cliente) */
export function opcoesFiltrosPortal(lista: readonly EquipamentoPortal[]) {
  const locais = new Map<string, string>();
  const tipos = new Set<string>();
  for (const e of lista) { locais.set(e.localId, e.local); tipos.add(e.tipo); }
  return {
    locais: [...locais.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => comparar(a.label, b.label)),
    tipos: [...tipos].map((t) => ({ value: t, label: t })).sort((a, b) => comparar(a.label, b.label)),
  };
}

/** Resumo para o topo da lista e o início: quantos em cada situação */
export function contarSituacoes(lista: readonly EquipamentoPortal[]): Record<SituacaoEquipPortal, number> {
  const r = { ATRASADA: 0, OCORRENCIA: 0, EM_DIA: 0, SEM_PROGRAMACAO: 0 } as Record<SituacaoEquipPortal, number>;
  for (const e of lista) r[e.situacao] += 1;
  return r;
}

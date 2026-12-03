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

/* ── Rodada 2 (A): a tabela cabe em 1366 px sem cortar texto pela metade ── */

/** O que a importação gravou no lugar da marca quando não havia marca: vale como "sem marca" */
const MARCA_VAZIA = /^(n[aã]o\s+informad[ao]|n\/?i|sem\s+marca|desconhecid[ao]|-+|—|\.+)$/i;

/** A marca de verdade, ou null ("Não informada", "N/I", "-" e afins viram null: a tela mostra "—") */
export function marcaInformada(marca: string | null | undefined): string | null {
  const m = (marca ?? "").trim();
  return m && !MARCA_VAZIA.test(m) ? m : null;
}

/** A coluna Marca começa escondida quando a MAIORIA dos equipamentos não tem marca (o contato liga no menu "Colunas") */
export const marcaEscondidaPorPadrao = (lista: readonly Pick<EquipamentoPortal, "marca">[]) =>
  lista.length > 0 && lista.filter((e) => !e.marca).length * 2 > lista.length;

/**
 * O cliente tem programação (plano/PMOC, agenda ou OS aberta) em algum equipamento? Sem nenhuma, "Situação" e
 * "Próxima" não dizem nada (seria "Sem programação" em todos): a tela mostra só a última manutenção.
 */
export const temProgramacao = (lista: readonly Pick<EquipamentoPortal, "proxima" | "ocorrenciasAbertas">[]) =>
  lista.some((e) => !!e.proxima || e.ocorrenciasAbertas > 0);

/** Palavras longas de nomes de local e tipo, com a abreviação de uso comum */
const ABREVIACOES: [RegExp, string][] = [
  [/\bInstituto\b/gi, "Inst."], [/\bDepartamento\b/gi, "Depto."], [/\bSecretaria\b/gi, "Secr."], [/\bCoordena[cç][aã]o\b/gi, "Coord."],
  [/\bSuperintend[eê]ncia\b/gi, "Superint."], [/\bDiretoria\b/gi, "Dir."], [/\bGer[eê]ncia\b/gi, "Ger."], [/\bDelegacia\b/gi, "Deleg."],
  [/\bLaborat[oó]rio\b/gi, "Lab."], [/\bAdministra[cç][aã]o\b/gi, "Adm."], [/\bAdministrativ[ao]\b/gi, "Adm."], [/\bCentral\b/gi, "Centr."],
  [/\bUnidade\b/gi, "Un."], [/\bAvenida\b/gi, "Av."], [/\bRodovia\b/gi, "Rod."], [/\bEdif[ií]cio\b/gi, "Ed."], [/\bPavimento\b/gi, "Pav."],
  [/\bCondicionado\b/gi, "Cond."], [/\bRefrigera[cç][aã]o\b/gi, "Refrig."], [/\bClimatiza[cç][aã]o\b/gi, "Climat."],
];

/**
 * O rótulo curto de local e tipo (o inteiro vai no tooltip). Só abrevia o que passa do `limite`, nesta ordem, parando
 * quando cabe: 1) tira o complemento entre parênteses ("Split Hi-Wall (parede)" → "Split Hi-Wall"); 2) abrevia as
 * palavras longas de uso comum ("Instituto" → "Inst."). O que ainda passar quebra em até 2 linhas na tela — nunca
 * corta no meio da palavra.
 */
export function abreviarRotulo(texto: string, limite = 24): string {
  let t = texto.replace(/\s+/g, " ").trim();
  if (t.length <= limite) return t;
  const semParenteses = t.replace(/\s*\([^)]*\)/g, "").trim();
  if (semParenteses) t = semParenteses;
  if (t.length <= limite) return t;
  for (const [re, curto] of ABREVIACOES) {
    t = t.replace(re, curto);
    if (t.length <= limite) break;
  }
  return t;
}

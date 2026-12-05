/**
 * LEVA DE CAMPO 05/12 — T3: a tela "Equipamentos da unidade" (vincular à OS). Módulo PURO (aparelho e testes).
 *  - cada linha: o título é a SALA/AMBIENTE (é assim que o técnico acha o aparelho no local); a 2ª linha, tipo,
 *    capacidade, marca e TAG;
 *  - a lista vem agrupada por setor/bloco (sem setor fica por último), e dentro do grupo pela sala.
 */
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";

const txt = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
const comparar = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

/** Título = a sala/ambiente; sem ela (retrato antigo, cadastro sem ambiente), o local e, por fim, o nome */
export function tituloNaLista(u: Pick<EquipamentoInfo, "ambiente" | "local" | "titulo">): string {
  return txt(u.ambiente) || txt(u.local) || txt(u.titulo);
}

/** 2ª linha: tipo, capacidade, marca e TAG — o que estiver preenchido */
export function detalheNaLista(u: Pick<EquipamentoInfo, "tipo" | "capacidade" | "marca" | "tag">): string {
  return [txt(u.tipo?.nome), txt(formatarCapacidade(u.capacidade)), txt(u.marca), txt(u.tag) && `TAG ${txt(u.tag)}`].filter(Boolean).join(" · ");
}

/**
 * Correção T3 (prints): a 2ª linha do candidato no leitor ("Qual equipamento?") — só o que diferencia um do outro: o
 * setor (sem ele, o local, quando não repete a sala do título) e a TAG. Tipo e marca/modelo são iguais em todos e já
 * estão no cabeçalho "N equipamentos deste modelo…".
 */
export function subtituloCandidato(u: Pick<EquipamentoInfo, "setor" | "local" | "tag" | "ambiente" | "titulo">): string {
  const local = txt(u.local);
  const onde = txt(u.setor) || (local && local !== tituloNaLista(u) ? local : "");
  return [onde, txt(u.tag) && `TAG ${txt(u.tag)}`].filter(Boolean).join(" · ");
}

export interface GrupoDaLista<T> { setor: string | null; itens: T[] }

/** Agrupa por setor/bloco (na ordem natural: "Bloco 2" antes de "Bloco 10"); sem setor, no fim */
export function gruposPorSetor<T extends Pick<EquipamentoInfo, "setor" | "ambiente" | "local" | "titulo">>(lista: readonly T[]): GrupoDaLista<T>[] {
  const mapa = new Map<string, T[]>();
  for (const u of lista) {
    const s = txt(u.setor);
    const grupo = mapa.get(s) ?? [];
    grupo.push(u);
    mapa.set(s, grupo);
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => (!a ? 1 : !b ? -1 : comparar(a, b)))
    .map(([s, itens]) => ({ setor: s || null, itens: [...itens].sort((a, b) => comparar(tituloNaLista(a), tituloNaLista(b))) }));
}

/** "Selecionar todos": marca os visíveis; se já estão todos marcados, desmarca só eles (o que a busca escondeu fica) */
export function alternarTodos(marcados: ReadonlySet<string>, visiveis: readonly string[]): Set<string> {
  const n = new Set(marcados);
  const todos = visiveis.length > 0 && visiveis.every((id) => n.has(id));
  for (const id of visiveis) { if (todos) n.delete(id); else n.add(id); }
  return n;
}

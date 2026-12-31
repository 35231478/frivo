/** Configurações › Memória da empresa: a pesquisa, os filtros, as abas e a ordem da lista, em regras puras */
import { semAcento } from "@/lib/listagem";
import { ehTipoMemoria, ROTULO_MEMORIA, TIPOS_MEMORIA, type TipoMemoria } from "@/lib/ia/memoria";
import type { LinhaMemoria } from "@/lib/ia/memoria-server";

export const ABAS_MEMORIA = [
  { id: "ativas", label: "Ativas", tom: "verde" }, { id: "recusadas", label: "Recusadas", tom: "vermelho" }, { id: "todas", label: "Todas", tom: "azul" },
] as const;
export type AbaMemoria = (typeof ABAS_MEMORIA)[number]["id"];
export const lerAbaMemoria = (v: string): AbaMemoria => ABAS_MEMORIA.find((a) => a.id === v)?.id ?? "ativas";
export const OPCOES_TIPO_MEMORIA = TIPOS_MEMORIA.map((value) => ({ value, label: ROTULO_MEMORIA[value] }));

export const SITUACAO_MEMORIA = (l: Pick<LinhaMemoria, "situacao" | "parada">) => (l.situacao === "RECUSADA" ? "Recusada" : l.parada ? "Não usada" : "Ativa");

const ORDENS: Record<string, (l: LinhaMemoria) => string | number> = {
  quando: (l) => semAcento(l.dito ?? l.quando), usa: (l) => semAcento(l.usa), tipo: (l) => semAcento(l.rotulo), por: (l) => semAcento(l.por),
  em: (l) => l.em, usos: (l) => l.usos, situacao: (l) => SITUACAO_MEMORIA(l),
};

export interface FiltroMemoria { q: string; tipos: string; por: string; aba: AbaMemoria; ordem: string; dir: "asc" | "desc" }

/** As abas contam o que passou pela pesquisa e pelos filtros, como nas outras listas */
export function filtrarMemoria(linhas: LinhaMemoria[], f: FiltroMemoria): { linhas: LinhaMemoria[]; contagem: Record<AbaMemoria, number> } {
  const q = semAcento(f.q.trim()), tipos = f.tipos.split(",").filter((t): t is TipoMemoria => ehTipoMemoria(t));
  const achadas = linhas.filter((l) => (!q || semAcento(`${l.quando} ${l.usa} ${l.rotulo} ${l.por}`).includes(q)) && (!tipos.length || tipos.includes(l.tipo)) && (!f.por || l.por === f.por));
  const ativas = achadas.filter((l) => l.situacao === "ATIVA"), recusadas = achadas.filter((l) => l.situacao === "RECUSADA");
  const daAba = f.aba === "ativas" ? ativas : f.aba === "recusadas" ? recusadas : achadas;
  const chave = ORDENS[f.ordem], sinal = f.dir === "desc" ? -1 : 1;
  return {
    contagem: { ativas: ativas.length, recusadas: recusadas.length, todas: achadas.length },
    linhas: chave ? [...daAba].sort((a, b) => { const x = chave(a), y = chave(b); return (x < y ? -1 : x > y ? 1 : 0) * sinal; }) : daAba,
  };
}

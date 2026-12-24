"use client";

import { cn } from "@/lib/utils";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { GavetaFiltros } from "@/components/listagem/gaveta-filtros";
import { ROTULO_SITUACAO, SITUACOES } from "@/lib/operacao/situacao";

/** Os filtros das atividades do dia, guardados na própria tela (Mapa e Linha do tempo) */
export interface FiltrosAtividades { tecnico: string; equipe: string; tipo: string; situacao: string; /** D-58: só na Linha do tempo */ obra: string }
export const SEM_FILTRO_ATIVIDADES: FiltrosAtividades = { tecnico: "", equipe: "", tipo: "", situacao: "", obra: "" };

type Item = { id: string; nome: string };

/** O "Filtrar" do Mapa e da Linha do tempo: a gaveta do operacional com colaborador, equipe, obra (quando há), tipo de OS e situação */
export function FiltrarAtividades({ tela, filtros, onMudar, tecnicos, equipes, tiposOs, obras = [] }: {
  tela: string; filtros: FiltrosAtividades; onMudar: (f: (atual: FiltrosAtividades) => FiltrosAtividades) => void;
  tecnicos: Item[]; equipes: Item[]; tiposOs: Item[]; obras?: Item[];
}) {
  const navegar = (m: Record<string, string | null>) =>
    onMudar((f) => ({ ...f, ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v ?? ""])) }));
  const campo = (id: keyof FiltrosAtividades, label: string, vazio: string, opcoes: { value: string; label: string }[]): FiltroDef => ({
    id, label, params: [id], render: () => (
      <select aria-label={label} value={filtros[id]} onChange={(e) => navegar({ [id]: e.target.value || null })} data-filtro={id}
        className={cn("h-9 w-full rounded-lg border border-surface-border bg-white px-2 text-sm", filtros[id] ? "text-ink font-medium" : "text-ink-muted")}>
        <option value="">{vazio}</option>
        {/* O filtro continua ao trocar o dia: o que não tem atividade no dia novo segue à vista na escolha */}
        {filtros[id] && !opcoes.some((o) => o.value === filtros[id]) && <option value={filtros[id]}>Sem atividade neste dia</option>}
        {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    ),
  });
  const nomes = (l: Item[]) => l.map((i) => ({ value: i.id, label: i.nome }));
  return (
    <GavetaFiltros tela={tela} navegar={navegar} valores={{ ...filtros }} filtros={[
      campo("tecnico", "Colaborador", "Todos", nomes(tecnicos)),
      campo("equipe", "Equipe", "Todas", nomes(equipes)),
      ...(obras.length || filtros.obra ? [campo("obra", "Obra", "Todas", nomes(obras))] : []),
      campo("tipo", "Tipo de OS", "Todos", nomes(tiposOs)),
      campo("situacao", "Situação", "Todas", SITUACOES.map((s) => ({ value: s, label: ROTULO_SITUACAO[s] }))),
    ]} />
  );
}

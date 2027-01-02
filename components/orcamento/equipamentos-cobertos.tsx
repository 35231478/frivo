"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { EquipamentosEmQuantidade } from "@/components/orcamento/equipamentos-em-quantidade";

export interface EquipamentoDaProposta { id: string; rotulo: string; /** O nome cadastrado ou a sala, para a linha do item */ curto?: string; localId?: string; local?: string; detalhe?: string | null }
export interface LocalDaProposta { id: string; nome: string; cidade?: string | null }

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
/** Até aqui a lista abre inteira; acima disso, com mais de um local, abre recolhida por local */
const ABRE_INTEIRA = 30;

/** Os equipamentos por local, em ordem de nome, só os que a busca encontra (nome, série, sala e local) */
export function agruparPorLocal(lista: EquipamentoDaProposta[], busca: string) {
  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  const grupos = new Map<string, { id: string; nome: string; itens: EquipamentoDaProposta[] }>();
  for (const e of lista) {
    const texto = semAcento([e.rotulo, e.detalhe, e.local].filter(Boolean).join(" "));
    if (!termos.every((t) => texto.includes(t))) continue;
    const chave = e.localId ?? "";
    if (!grupos.has(chave)) grupos.set(chave, { id: chave, nome: e.local ?? "Sem local", itens: [] });
    grupos.get(chave)!.itens.push(e);
  }
  const ordem = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });
  return [...grupos.values()].sort((a, b) => ordem(a.nome, b.nome))
    .map((g) => ({ ...g, itens: g.itens.sort((a, b) => ordem(`${a.detalhe ?? ""} ${a.rotulo}`, `${b.detalhe ?? ""} ${b.rotulo}`)) }));
}

/**
 * PMOC do zero: os equipamentos que a proposta cobre, por local, com busca e "Todos" (do cliente, do local ou do que a
 * busca encontrou). Cliente sem equipamento: o levantamento entra daqui, em quantidade, sem sair da proposta.
 */
export function EquipamentosCobertos({ clienteId, equipamentos, locais, selecionados, onChange, onCadastrados }: {
  clienteId: string; equipamentos: EquipamentoDaProposta[]; locais: LocalDaProposta[]; selecionados: string[];
  onChange: (ids: string[]) => void;
  /** Os novos equipamentos (e o local, se nasceu junto): a tela relê as listas */
  onCadastrados?: (ids: string[]) => void;
}) {
  const { pode } = usePermissoes();
  const [busca, setBusca] = useState("");
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [adicionando, setAdicionando] = useState(false);
  const marcados = useMemo(() => new Set(selecionados), [selecionados]);
  const grupos = useMemo(() => agruparPorLocal(equipamentos, busca), [equipamentos, busca]);
  const visiveis = grupos.flatMap((g) => g.itens);
  const total = equipamentos.filter((e) => marcados.has(e.id)).length;
  const abreInteira = !!busca.trim() || grupos.length < 2 || equipamentos.length <= ABRE_INTEIRA;
  const podeCadastrar = !!onCadastrados && !!clienteId && pode("equipamentos", "criar");

  function marcar(ids: string[], marcar: boolean) {
    const novo = new Set(selecionados);
    for (const id of ids) if (marcar) novo.add(id); else novo.delete(id);
    onChange([...novo]);
  }
  const todosVisiveis = visiveis.length > 0 && visiveis.every((e) => marcados.has(e.id));

  return (
    <div className="space-y-2" data-equipamentos-cobertos={total}>
      <div className="flex flex-wrap items-center gap-2">
        {equipamentos.length > 0 && (
          <>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
              <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Equipamento, sala ou local" aria-label="Pesquisar equipamento"
                className="pl-9" data-busca-equipamento onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
            </div>
            <Button type="button" size="sm" variant="secondary" disabled={!visiveis.length} onClick={() => marcar(visiveis.map((e) => e.id), !todosVisiveis)} data-marcar-todos>
              {todosVisiveis ? "Desmarcar" : "Marcar"} {busca.trim() ? `os ${visiveis.length} encontrados` : "todos"}
            </Button>
          </>
        )}
        {podeCadastrar && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setAdicionando(true)} data-adicionar-equipamentos>
            <Plus className="h-3.5 w-3.5" aria-hidden /> Adicionar equipamentos
          </Button>
        )}
        {equipamentos.length > 0 && <span className="text-sm text-ink-muted tabular-nums" aria-live="polite" data-contagem-cobertos>{total} de {equipamentos.length}</span>}
      </div>

      {equipamentos.length === 0 ? (
        <p className="text-sm text-ink-subtle">{clienteId ? "Nenhum equipamento cadastrado para este cliente." : "Selecione um cliente."}</p>
      ) : grupos.length === 0 ? (
        <p className="text-sm text-ink-subtle">Nenhum equipamento encontrado.</p>
      ) : (
        <div className="max-h-96 divide-y divide-surface-border overflow-y-auto rounded-lg border border-surface-border">
          {grupos.map((g) => {
            const n = g.itens.filter((e) => marcados.has(e.id)).length;
            const aberto = abertos[g.id] ?? abreInteira;
            return (
              <div key={g.id} data-grupo-local={g.nome}>
                <div className="flex items-center gap-2 bg-surface-alt px-3 py-2">
                  <input type="checkbox" aria-label={`Todos de ${g.nome}`} checked={n === g.itens.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < g.itens.length; }}
                    onChange={() => marcar(g.itens.map((e) => e.id), n < g.itens.length)} data-marcar-local
                    className="h-4 w-4 rounded border-surface-border text-primary-600 focus:ring-primary-500" />
                  <button type="button" className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-sm" aria-expanded={aberto}
                    onClick={() => setAbertos((a) => ({ ...a, [g.id]: !aberto }))}>
                    <span className="min-w-0 truncate font-medium text-ink">{g.nome}</span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-ink-muted tabular-nums">
                      {n} de {g.itens.length} {aberto ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />}
                    </span>
                  </button>
                </div>
                {aberto && (
                  <div className="grid grid-cols-1 gap-x-4 px-1 py-1 sm:grid-cols-2 xl:grid-cols-3">
                    {g.itens.map((e) => (
                      <label key={e.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-ink hover:bg-surface-alt">
                        <input type="checkbox" checked={marcados.has(e.id)} onChange={() => marcar([e.id], !marcados.has(e.id))}
                          className="h-4 w-4 shrink-0 rounded border-surface-border text-primary-600 focus:ring-primary-500" />
                        <span className="min-w-0">{e.rotulo}{e.detalhe && <span className="text-ink-muted"> · {e.detalhe}</span>}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {adicionando && (
        <EquipamentosEmQuantidade clienteId={clienteId} locais={locais} onFechar={() => setAdicionando(false)}
          onCadastrados={(ids) => { onChange([...new Set([...selecionados, ...ids])]); onCadastrados?.(ids); }} />
      )}
    </div>
  );
}

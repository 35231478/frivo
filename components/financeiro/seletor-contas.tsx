"use client";

import { semAcento } from "@/lib/listagem";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCaberNaTela } from "@/components/ui/caber-na-tela";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";

type Navegar = (m: Record<string, string | null>) => void;

/**
 * O seletor de conta do extrato e do fluxo (docs/fluxo-extrato/proposta.md, Parte 2), como o do Conta Azul:
 * "Selecionar todas", "(Em branco)" (os movimentos sem conta) e cada conta ativa, com busca e "Aplicar".
 * Vai para a URL em `contas` (sem o parâmetro = todas).
 */
export function SeletorContas({ contas, escolhidas, navegar, titulo = "Conta" }: {
  /** As contas ativas da empresa */
  contas: { id: string; nome: string }[];
  escolhidas: string[];
  navegar: Navegar;
  /** O rótulo em cima ("Conta"; no Fluxo mensal, "Filtrar por conta", como no Conta Azul) */
  titulo?: string;
}) {
  const opcoes = useMemo(() => [{ id: CONTA_EM_BRANCO, nome: "(Em branco)" }, ...contas], [contas]);
  // Sem filtro, a tela conta também as contas inativadas; as opções são só as ativas
  const iniciais = useMemo(() => new Set(opcoes.filter((o) => escolhidas.includes(o.id)).map((o) => o.id)), [opcoes, escolhidas]);
  const [aberto, setAberto] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(iniciais);
  const [busca, setBusca] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  useCaberNaTela(lista, aberto);
  useEffect(() => { if (!aberto) { setMarcadas(iniciais); setBusca(""); } }, [aberto, iniciais]);
  useEffect(() => {
    if (!aberto) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [aberto]);

  const todas = opcoes.every((o) => escolhidas.includes(o.id));
  const rotulo = todas ? "Selecionar todas"
    : escolhidas.length === 1 ? opcoes.find((o) => o.id === escolhidas[0])?.nome ?? "1 conta"
    : escolhidas.length === 0 ? "Nenhuma conta" : `${escolhidas.length} contas`;
  const visiveis = opcoes.filter((o) => semAcento(o.nome).includes(semAcento(busca)));
  const marcarTodas = marcadas.size === opcoes.length;
  const alternar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const aplicar = () => {
    setAberto(false);
    const lista = opcoes.filter((o) => marcadas.has(o.id)).map((o) => o.id);
    navegar({ contas: lista.length === opcoes.length ? null : lista.join(",") || "nenhuma" });
  };

  return (
    <div ref={ref} className="relative flex flex-col gap-1" data-seletor-contas>
      <span className="text-xs font-medium text-ink-muted">{titulo}</span>
      <button
        type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="listbox" aria-expanded={aberto} data-contas-rotulo
        className={cn("inline-flex items-center justify-between gap-2 h-9 px-3 rounded-lg border text-sm w-full sm:w-56",
          todas ? "bg-white border-surface-border text-ink" : "bg-primary-50/50 border-primary-300 text-primary-700")}
      >
        <span className="truncate">{rotulo}</span>
        <ChevronDown className={cn("w-4 h-4 shrink-0 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && (
        <div ref={lista} className="absolute z-40 top-full left-0 mt-1 w-full sm:w-72 bg-white border border-surface-border rounded-lg shadow-elevated" data-contas-opcoes>
          <div className="p-2 border-b border-surface-border">
            <label className="flex items-center gap-2 h-9 px-2.5 rounded-lg border border-surface-border focus-within:border-primary-500">
              <Search className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar conta"
                className="flex-1 min-w-0 text-sm text-ink outline-none bg-transparent" data-contas-busca />
            </label>
          </div>
          <ul role="listbox" aria-multiselectable aria-label="Contas" className="max-h-64 overflow-y-auto py-1">
            {!busca.trim() && (
              <li role="option" aria-selected={marcarTodas}>
                <label className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-ink hover:bg-surface-alt cursor-pointer" data-conta-opcao="todas">
                  <input type="checkbox" checked={marcarTodas} onChange={() => setMarcadas(marcarTodas ? new Set() : new Set(opcoes.map((o) => o.id)))} className="accent-primary-600" />
                  Selecionar todas
                </label>
              </li>
            )}
            {visiveis.map((o) => (
              <li key={o.id} role="option" aria-selected={marcadas.has(o.id)}>
                <label className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-surface-alt cursor-pointer" data-conta-opcao={o.id}>
                  <input type="checkbox" checked={marcadas.has(o.id)} onChange={() => alternar(o.id)} className="accent-primary-600" />
                  <span className="truncate">{o.nome}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 p-2 border-t border-surface-border">
            <button type="button" onClick={() => setAberto(false)} className="text-sm text-ink-muted hover:text-ink px-2 py-1">Cancelar</button>
            <button type="button" onClick={aplicar} className="text-sm font-semibold text-white bg-primary-500 hover:bg-primary-600 px-4 py-1.5 rounded-lg" data-contas-aplicar>Aplicar</button>
          </div>
        </div>
      )}
    </div>
  );
}

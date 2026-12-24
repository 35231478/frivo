"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { LIMITE_BUSCA_CLIENTES, type ClienteDaTabela } from "@/lib/precos/clientes-tabela";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * "Clientes desta tabela" no editor da tabela de preços: os ligados (com X para tirar) e a busca para adicionar.
 * Controlado pelo editor, que grava junto com o Salvar (PUT /api/cadastros/tabelas-preco/[id]/clientes).
 */
export function ClientesDaTabela({ tabelaId, clientes, onMudar, podeEditar, carregando }: {
  tabelaId: string | null; clientes: ClienteDaTabela[]; onMudar: (cs: ClienteDaTabela[]) => void; podeEditar: boolean; carregando: boolean;
}) {
  const [q, setQ] = useState("");
  const [aberta, setAberta] = useState(false);
  const [resultado, setResultado] = useState<ClienteDaTabela[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  // Qualquer id serve na busca (a rota é por tabela, mas a busca não depende dela): "nova" antes de criar
  const base = `/api/cadastros/tabelas-preco/${tabelaId ?? "nova"}/clientes`;

  useEffect(() => {
    if (!aberta) return;
    let cancelado = false;
    const t = setTimeout(() => {
      setBuscando(true); setErroBusca(false);
      fetch(`${base}?q=${encodeURIComponent(q)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => { if (!cancelado) setResultado(Array.isArray(d?.clientes) ? d.clientes : []); })
        .catch(() => { if (!cancelado) { setResultado([]); setErroBusca(true); } })
        .finally(() => { if (!cancelado) setBuscando(false); });
    }, 250);
    return () => { cancelado = true; clearTimeout(t); };
  }, [q, aberta, base, tentativa]);

  useEffect(() => {
    if (!aberta) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberta(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberta]);

  const ligados = new Set(clientes.map((c) => c.id));
  const opcoes = resultado.filter((c) => !ligados.has(c.id));
  const adicionar = (c: ClienteDaTabela) => onMudar([...clientes, c].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
  const tirar = (id: string) => onMudar(clientes.filter((c) => c.id !== id));

  return (
    <section data-clientes-tabela>
      <div className="flex items-center gap-2 mb-2">
        <h5 className="text-xs font-bold text-ink-muted uppercase tracking-wider">Clientes desta tabela ({clientes.length})</h5>
        <Dica rotulo="Clientes" texto="Cada cliente fica em uma tabela só: escolher aqui tira o cliente da tabela que ele tinha. Quem sai da lista volta aos preços do catálogo." />
      </div>

      {podeEditar && (
        <div ref={caixa} className="relative mb-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />
          <input
            value={q} onChange={(e) => { setQ(e.target.value); setAberta(true); }} onFocus={() => setAberta(true)}
            onKeyDown={(e) => { if (e.key === "Escape") setAberta(false); }}
            placeholder="Adicionar cliente: nome, fantasia ou CPF/CNPJ" aria-label="Adicionar cliente à tabela"
            role="combobox" aria-expanded={aberta} aria-controls="clientes-tabela-opcoes" aria-autocomplete="list"
            className="w-full bg-white border border-surface-border rounded-lg pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10"
            data-busca-cliente-tabela
          />
          {aberta && (
            <ul id="clientes-tabela-opcoes" role="listbox" aria-label="Clientes"
              className="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white border border-surface-border rounded-lg shadow-card divide-y divide-surface-border"
              data-opcoes-cliente-tabela>
              {buscando && !opcoes.length && <li className="px-3 py-3 text-sm text-ink-subtle">Buscando…</li>}
              {!buscando && erroBusca && <li><ErroAoCarregar compacto oque="os clientes" onTentar={() => setTentativa((n) => n + 1)} /></li>}
              {!buscando && !erroBusca && !opcoes.length && <li>{q.trim() ? <SemResultado compacto busca={q.trim()} onLimpar={() => setQ("")} /> : <PrimeiraVez compacto frase="Nenhum cliente para adicionar." />}</li>}
              {opcoes.map((c) => (
                <li key={c.id} role="option" aria-selected={false}>
                  <button type="button" onClick={() => adicionar(c)} className="w-full text-left flex items-center gap-2 px-3 min-h-[44px] hover:bg-primary-50" data-opcao-cliente-tabela={c.id}>
                    <span className="text-sm text-ink truncate flex-1">{c.nome}{c.nomeFantasia && c.nomeFantasia !== c.nome && <span className="text-ink-subtle"> · {c.nomeFantasia}</span>}</span>
                    {c.tabelaAtual && c.tabelaAtual.id !== tabelaId && (
                      <span className="text-[11px] text-atencao-texto bg-atencao-claro rounded px-1.5 py-0.5 shrink-0 truncate max-w-[45%]" data-tabela-atual>Hoje em {c.tabelaAtual.nome}</span>
                    )}
                  </button>
                </li>
              ))}
              {resultado.length >= LIMITE_BUSCA_CLIENTES && (
                <li role="presentation" className="px-3 py-2 text-xs text-ink-subtle" data-clientes-limite>{`Primeiros ${LIMITE_BUSCA_CLIENTES}. Continue digitando para achar.`}</li>
              )}
            </ul>
          )}
        </div>
      )}

      {carregando && <p className="text-sm text-ink-subtle py-2">Carregando clientes…</p>}
      {!carregando && !clientes.length && <PrimeiraVez compacto frase="Nenhum cliente nesta tabela." data-sem-clientes />}
      {!!clientes.length && (
        <ul className="flex flex-wrap gap-1.5" data-lista-clientes-tabela>
          {clientes.map((c) => (
            <li key={c.id} className={cn("inline-flex items-center gap-1 max-w-full rounded-full border pl-3 text-sm", podeEditar ? "pr-1" : "pr-3",
              c.ativo ? "border-surface-border bg-white text-ink" : "border-surface-border bg-surface-alt text-ink-muted")} data-cliente-tabela={c.id}>
              <span className="truncate">{c.nome}</span>
              {!c.ativo && <span className="text-[10px] font-semibold text-atencao-texto">inativo</span>}
              {podeEditar && (
                <button type="button" onClick={() => tirar(c.id)} className="p-1.5 rounded-full text-ink-muted hover:text-atrasado hover:bg-atrasado-claro" aria-label={`Tirar ${c.nome} da tabela`}>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

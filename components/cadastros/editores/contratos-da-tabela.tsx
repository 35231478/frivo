"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { LIMITE_BUSCA_CONTRATOS, type ContratoDaTabela } from "@/lib/precos/contratos-tabela";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Frente F (item 1): "Contratos desta tabela" no editor da tabela de preços, no mesmo jeito dos clientes: os ligados
 * (com X para tirar) e a busca para adicionar. A tabela do contrato vale nas OS e medições dele no lugar da do cliente.
 * Controlado pelo editor, que grava junto com o Salvar (PUT /api/cadastros/tabelas-preco/[id]/contratos).
 */
export function ContratosDaTabela({ tabelaId, contratos, onMudar, podeEditar, carregando }: {
  tabelaId: string | null; contratos: ContratoDaTabela[]; onMudar: (cs: ContratoDaTabela[]) => void; podeEditar: boolean; carregando: boolean;
}) {
  const [q, setQ] = useState("");
  const [aberta, setAberta] = useState(false);
  const [resultado, setResultado] = useState<ContratoDaTabela[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  // Qualquer id serve na busca (a rota é por tabela, mas a busca não depende dela): "nova" antes de criar
  const base = `/api/cadastros/tabelas-preco/${tabelaId ?? "nova"}/contratos`;

  useEffect(() => {
    if (!aberta) return;
    let cancelado = false;
    const t = setTimeout(() => {
      setBuscando(true); setErroBusca(false);
      fetch(`${base}?q=${encodeURIComponent(q)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => { if (!cancelado) setResultado(Array.isArray(d?.contratos) ? d.contratos : []); })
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

  const ligados = new Set(contratos.map((c) => c.id));
  const opcoes = resultado.filter((c) => !ligados.has(c.id));
  const adicionar = (c: ContratoDaTabela) => onMudar([...contratos, c].sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR", { numeric: true })));
  const tirar = (id: string) => onMudar(contratos.filter((c) => c.id !== id));

  return (
    <section data-contratos-tabela>
      <div className="flex items-center gap-2 mb-2">
        <h5 className="text-xs font-bold text-ink-muted uppercase tracking-wider">Contratos desta tabela ({contratos.length})</h5>
        <Dica rotulo="Contratos" texto="Nas OS e medições destes contratos vale esta tabela no lugar da tabela do cliente. Cada contrato fica em uma tabela só; quem sai da lista volta à tabela do cliente." />
      </div>

      {podeEditar && (
        <div ref={caixa} className="relative mb-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />
          <input
            value={q} onChange={(e) => { setQ(e.target.value); setAberta(true); }} onFocus={() => setAberta(true)}
            onKeyDown={(e) => { if (e.key === "Escape") setAberta(false); }}
            placeholder="Adicionar contrato: número ou cliente" aria-label="Adicionar contrato à tabela"
            role="combobox" aria-expanded={aberta} aria-controls="contratos-tabela-opcoes" aria-autocomplete="list"
            className="w-full bg-white border border-surface-border rounded-lg pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10"
            data-busca-contrato-tabela
          />
          {aberta && (
            <ul id="contratos-tabela-opcoes" role="listbox" aria-label="Contratos"
              className="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white border border-surface-border rounded-lg shadow-card divide-y divide-surface-border"
              data-opcoes-contrato-tabela>
              {buscando && !opcoes.length && <li className="px-3 py-3 text-sm text-ink-subtle">Buscando…</li>}
              {!buscando && erroBusca && <li><ErroAoCarregar compacto oque="os contratos" onTentar={() => setTentativa((n) => n + 1)} /></li>}
              {!buscando && !erroBusca && !opcoes.length && <li>{q.trim() ? <SemResultado compacto busca={q.trim()} onLimpar={() => setQ("")} /> : <PrimeiraVez compacto frase="Nenhum contrato ativo para adicionar." />}</li>}
              {opcoes.map((c) => (
                <li key={c.id} role="option" aria-selected={false}>
                  <button type="button" onClick={() => adicionar(c)} className="w-full text-left flex items-center gap-2 px-3 min-h-[44px] hover:bg-primary-50" data-opcao-contrato-tabela={c.id}>
                    <span className="text-sm text-ink truncate flex-1">{c.numero}<span className="text-ink-subtle"> · {c.cliente}</span></span>
                    {c.tabelaAtual && c.tabelaAtual.id !== tabelaId && (
                      <span className="text-[11px] text-atencao-texto bg-atencao-claro rounded px-1.5 py-0.5 shrink-0 truncate max-w-[45%]" data-tabela-atual>Hoje em {c.tabelaAtual.nome}</span>
                    )}
                  </button>
                </li>
              ))}
              {resultado.length >= LIMITE_BUSCA_CONTRATOS && (
                <li role="presentation" className="px-3 py-2 text-xs text-ink-subtle" data-contratos-limite>{`Primeiros ${LIMITE_BUSCA_CONTRATOS}. Continue digitando para achar.`}</li>
              )}
            </ul>
          )}
        </div>
      )}

      {carregando && <p className="text-sm text-ink-subtle py-2">Carregando contratos…</p>}
      {!carregando && !contratos.length && <PrimeiraVez compacto frase="Nenhum contrato nesta tabela." data-sem-contratos />}
      {!!contratos.length && (
        <ul className="flex flex-wrap gap-1.5" data-lista-contratos-tabela>
          {contratos.map((c) => (
            <li key={c.id} className={cn("inline-flex items-center gap-1 max-w-full rounded-full border pl-3 text-sm", podeEditar ? "pr-1" : "pr-3",
              c.ativo ? "border-surface-border bg-white text-ink" : "border-surface-border bg-surface-alt text-ink-muted")} data-contrato-tabela={c.id}>
              <span className="truncate">{c.numero} · {c.cliente}</span>
              {!c.ativo && <span className="text-[10px] font-semibold text-atencao-texto">não ativo</span>}
              {podeEditar && (
                <button type="button" onClick={() => tirar(c.id)} className="p-1.5 rounded-full text-ink-muted hover:text-atrasado hover:bg-atrasado-claro" aria-label={`Tirar o contrato ${c.numero} da tabela`}>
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

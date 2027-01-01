"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { SemResultado } from "@/components/ui/sem-dado";

/** O cliente pelo app do técnico: a mesma busca da Nova OS de lá, que devolve só o nome e os locais */
export function ClienteNoApp({ nome, onEscolher }: { nome: string; onEscolher: (id: string, nome: string) => void }) {
  const [busca, setBusca] = useState(""), [trocando, setTrocando] = useState(false);
  const [achados, setAchados] = useState<{ q: string; lista: { id: string; nome: string }[]; erro?: string } | null>(null);
  const q = busca.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const parar = new AbortController();
    const espera = setTimeout(() => {
      fetch(`/api/tecnico/ordens?q=${encodeURIComponent(q)}`, { signal: parar.signal })
        .then(async (r) => { const d = await r.json().catch(() => null); setAchados({ q, lista: d?.clientes ?? [], ...(!r.ok && { erro: d?.erro ?? "Não foi possível pesquisar os clientes. Tente de novo." }) }); })
        .catch((e) => { if (e?.name !== "AbortError") setAchados({ q, lista: [], erro: "Sem internet para pesquisar o cliente." }); });
    }, 300);
    return () => { clearTimeout(espera); parar.abort(); };
  }, [q]);
  if (nome && !trocando) return (
    <div className="flex min-h-11 items-center gap-2 rounded-lg border border-surface-border bg-white pl-3 pr-1" data-cliente-no-app>
      <span className="min-w-0 flex-1 truncate text-sm text-ink">{nome}</span>
      <button type="button" onClick={() => setTrocando(true)} className="min-h-11 px-3 text-sm font-medium text-acento">Trocar</button>
    </div>
  );
  const desta = achados?.q === q ? achados : null;
  return (
    <div className="space-y-2">
      <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar pelo nome" aria-label="Cliente" autoComplete="off" data-busca-cliente-app />
      {q.length >= 2 && !desta && <p className="text-sm text-ink-muted" role="status">Pesquisando…</p>}
      {desta?.erro ? <p className="text-sm text-atrasado-texto" role="alert">{desta.erro}</p>
        : desta && q.length >= 2 && (desta.lista.length ? (
          <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
            {desta.lista.map((x) => <li key={x.id}><button type="button" onClick={() => { onEscolher(x.id, x.nome); setTrocando(false); setBusca(""); }} data-opcao-cliente={x.id} className="min-h-11 w-full px-3 py-2 text-left text-sm text-ink hover:bg-surface-page">{x.nome}</button></li>)}
          </ul>
        ) : <SemResultado compacto busca={q} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} />)}
    </div>
  );
}

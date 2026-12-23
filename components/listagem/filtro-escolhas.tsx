"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import type { OpcaoBusca } from "@/components/ui/busca-select";

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** "a,b,c" da URL com o valor ligado ou desligado (vazio = null: o filtro sai do endereço) */
export function alternarNaLista(lista: string, valor: string): string | null {
  const atual = lista.split(",").filter(Boolean);
  return (atual.includes(valor) ? atual.filter((x) => x !== valor) : [...atual, valor]).join(",") || null;
}

/**
 * O filtro de várias escolhas da gaveta Filtros, como o "Por tipo de OS" do Field: a busca dentro do cartão e uma caixa
 * por opção. Marcar mais de uma vale "qualquer uma delas". As marcadas ficam em cima enquanto não há busca.
 */
export function FiltroEscolhas({ opcoes, valor, onChange, rotulo }: {
  opcoes: OpcaoBusca[];
  /** Os valores marcados, separados por vírgula (como na URL) */
  valor: string;
  onChange: (valor: string | null) => void;
  rotulo: string;
}) {
  const [busca, setBusca] = useState("");
  const marcados = valor.split(",").filter(Boolean);
  const q = semAcento(busca.trim());
  const mostradas = q
    ? opcoes.filter((o) => semAcento(o.label).includes(q))
    : [...opcoes.filter((o) => marcados.includes(o.value)), ...opcoes.filter((o) => !marcados.includes(o.value))];
  return (
    <div className="space-y-2" role="group" aria-label={rotulo} data-filtro-escolhas>
      <label className="relative block">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar…" aria-label={`Pesquisar em ${rotulo}`}
          className="w-full h-9 pl-9 pr-3 text-sm rounded-lg border border-surface-border bg-white focus:outline-none focus:ring-2 focus:ring-primary-200" />
      </label>
      <ul className="max-h-52 overflow-y-auto -mx-1">
        {mostradas.map((o) => (
          <li key={o.value}>
            <label className="flex items-center gap-2 px-1 py-1.5 max-md:py-2.5 rounded-md text-sm text-ink cursor-pointer hover:bg-surface-alt">
              <input type="checkbox" checked={marcados.includes(o.value)} onChange={() => onChange(alternarNaLista(valor, o.value))}
                className="w-4 h-4 max-md:w-5 max-md:h-5 rounded border-surface-border accent-acento shrink-0" data-escolha={o.value} />
              <span className="min-w-0 break-words">{o.label}</span>
            </label>
          </li>
        ))}
        {!mostradas.length && <li className="px-1 py-1.5 text-sm text-ink-muted">Nenhuma opção com “{busca.trim()}”.</li>}
      </ul>
    </div>
  );
}

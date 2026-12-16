"use client";

import { useState, type ReactNode } from "react";
import { Check, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * O lápis do Conta Azul (Categoria, Centro de custo, Descrição): edita ali mesmo, sem abrir o Editar. Mostra o valor
 * e o ✎; o ✎ troca o valor pelo campo (`campo`) com ✓ e ✗. `onSalvar` grava (PUT com SÓ aquele campo) e devolve o
 * erro do servidor (ou null); o erro fica embaixo do campo. Sem `onSalvar` (sem permissão, conta parcelada), não há
 * lápis: só o valor. `onLapis` troca a edição no lugar por outra ação (ex.: com rateio, a categoria abre o Editar).
 */
export function EditorInline({ rotulo, valor, campo, onSalvar, onLapis, podeSalvar = true, aoAbrir, dados }: {
  rotulo: string;
  /** O que aparece na leitura */
  valor: ReactNode;
  /** O campo de edição (controlado por quem usa) */
  campo: ReactNode;
  onSalvar?: () => Promise<string | null>;
  onLapis?: () => void;
  /** O campo está válido para salvar */
  podeSalvar?: boolean;
  /** Ao abrir a edição (quem usa põe o valor atual no rascunho) */
  aoAbrir?: () => void;
  dados?: Record<`data-${string}`, string>;
}) {
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    if (!onSalvar) return;
    setSalvando(true); setErro(null);
    const e = await onSalvar();
    setSalvando(false);
    if (e) { setErro(e); return; }
    setEditando(false);
  }

  if (editando && onSalvar) {
    return (
      <div className="space-y-1.5" data-editando={rotulo} {...dados}>
        <div className="flex items-start gap-1.5"
          onKeyDown={(e) => {
            // Esc cancela só a edição (não fecha o painel); Enter num campo de texto salva
            if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); setEditando(false); setErro(null); }
            if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && podeSalvar) { e.preventDefault(); void salvar(); }
          }}>
          <div className="min-w-0 flex-1">{campo}</div>
          <Button variant="primary" onClick={salvar} loading={salvando} disabled={!podeSalvar} aria-label={`Salvar ${rotulo.toLowerCase()}`} className="px-2.5" data-salvar-inline>
            <Check className="w-4 h-4" />
          </Button>
          <Button variant="secondary" onClick={() => { setEditando(false); setErro(null); }} disabled={salvando} aria-label="Cancelar" className="px-2.5" data-cancelar-inline>
            <X className="w-4 h-4" />
          </Button>
        </div>
        {erro && <p role="alert" className="text-xs text-atrasado-texto" data-erro-inline>{erro}</p>}
      </div>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full" {...dados}>
      <span className="min-w-0 break-words">{valor}</span>
      {(onSalvar || onLapis) && (
        <button type="button" aria-label={`Editar ${rotulo.toLowerCase()}`} title={`Editar ${rotulo.toLowerCase()}`} data-lapis={rotulo}
          onClick={() => { if (onLapis) { onLapis(); return; } aoAbrir?.(); setErro(null); setEditando(true); }}
          className="shrink-0 p-1 rounded text-acento hover:bg-acento-claro">
          <Pencil className="w-3.5 h-3.5" />
        </button>
      )}
    </span>
  );
}

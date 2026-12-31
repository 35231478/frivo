"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMenuTeclado } from "@/components/ui/menu-teclado";
import { CAMADA } from "@/lib/ui/camadas";

export interface OpcaoSelecao { id: string; rotulo: string; onClick: () => void; desligada?: boolean }

/**
 * A setinha ao lado da caixa do cabeçalho, como no Field: as opções de seleção (esta página, todas do filtro, limpar) sem
 * precisar marcar uma linha antes. O menu abre em portal: a célula do cabeçalho corta o que passa dela.
 */
export function MenuSelecao({ caixa, opcoes }: { caixa: ReactNode; opcoes: OpcaoSelecao[] }) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const posicionar = useCallback(() => {
    const r = botao.current?.getBoundingClientRect();
    // Alinha pela esquerda: a caixa fica na ponta esquerda da tabela
    if (r) setPos({ top: r.bottom + 6, left: Math.max(8, r.left - 24) });
  }, []);
  useLayoutEffect(() => { if (aberto) posicionar(); else setPos(null); }, [aberto, posicionar]);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!botao.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(false); botao.current?.focus(); } };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    window.addEventListener("scroll", posicionar, true);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); window.removeEventListener("scroll", posicionar, true); };
  }, [aberto, posicionar]);
  useMenuTeclado(menu, botao, aberto && !!pos, () => setAberto(false));
  return (
    <span className="inline-flex items-center gap-0.5" data-menu-selecao>
      {caixa}
      <button ref={botao} type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} aria-label="Opções de seleção" title="Opções de seleção"
        className="alvo-44 alvo-direita p-0.5 rounded text-ink-muted hover:text-ink hover:bg-surface-border/60" data-abrir-menu-selecao>
        <ChevronDown className="w-3.5 h-3.5" aria-hidden />
      </button>
      {aberto && pos && createPortal(
        <div ref={menu} role="menu" aria-label="Opções de seleção" style={pos} data-opcoes-selecao
          className={cn("fixed w-60 bg-white border border-surface-border rounded-lg shadow-elevated py-1", CAMADA.flutuante)}>
          {opcoes.map((o) => (
            <button key={o.id} type="button" role="menuitem" disabled={o.desligada} data-opcao-selecao={o.id}
              onClick={() => { setAberto(false); o.onClick(); }}
              className="w-full px-3 py-2 text-sm text-left text-ink hover:bg-surface-alt disabled:opacity-40 disabled:hover:bg-transparent">
              {o.rotulo}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </span>
  );
}

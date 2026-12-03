"use client";

import { cn } from "@/lib/utils";

export interface OpcaoMostrada { id: string; rotulo: string; descricao?: string }

/**
 * A escolha de UMA tela inicial (lib/inicio): botões de escolha única, com o nome da tela e uma linha do que abre.
 * A mesma peça na tela da empresa (Configurações › Tela inicial) e no Perfil de cada pessoa.
 */
export function OpcoesTelaInicial({ id, rotulo, opcoes, valor, onEscolher, desabilitado = false, grande = false }: {
  /** Prefixo dos data-attributes e do id do rótulo (ex.: "escritorio", "campo", "minha") */
  id: string;
  rotulo: string;
  opcoes: OpcaoMostrada[];
  valor: string | null;
  onEscolher: (id: string) => void;
  desabilitado?: boolean;
  /** App de campo: área de toque maior */
  grande?: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-ink" id={`rotulo-tela-inicial-${id}`}>{rotulo}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-labelledby={`rotulo-tela-inicial-${id}`} data-opcoes-tela-inicial={id}>
        {opcoes.map((o) => (
          <button
            key={o.id} type="button" aria-pressed={valor === o.id} disabled={desabilitado} onClick={() => onEscolher(o.id)}
            data-opcao-tela-inicial={o.id}
            className={cn(
              "rounded-card border px-3 text-left transition-colors disabled:opacity-60",
              grande ? "py-3 min-h-[44px]" : "py-2",
              valor === o.id ? "border-primary-300 bg-primary-50 text-primary-700" : "border-surface-border bg-white text-ink hover:bg-surface-alt",
            )}
          >
            <span className="block text-sm font-semibold">{o.rotulo}</span>
            {o.descricao && <span className="block text-xs text-ink-muted mt-0.5">{o.descricao}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

"use client";

import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";

export interface ItemFaixa {
  id: string;
  /** O rótulo já com a unidade: "Vencidos (R$)" */
  rotulo: string;
  v: number;
  q: number;
  /** A cor do valor, pelo significado (tokens do Frivo: atrasado, atenção, acento, ok, texto) */
  cor: string;
  dica?: string;
}

/**
 * A faixa de resumo do período no desenho do Conta Azul (docs/contas-receber/proposta.md, Parte 2 e Parte 5): uma
 * faixa só, sem ícones, cada parte com o rótulo em "(R$)", o valor na cor do significado e a quantidade. Cada parte
 * filtra a lista (clicar de novo tira) e a escolhida fica marcada. O ⓘ fica fora do botão (botão dentro de botão é
 * HTML inválido). No celular a faixa rola para o lado.
 *
 * É da lista de contas a receber: os cards comuns (CardResumo) das outras listas mudam num PR próprio.
 */
export function FaixaResumo({ itens, ativo, onEscolher, unidade }: {
  itens: ItemFaixa[];
  ativo: string;
  onEscolher: (id: string) => void;
  unidade: [string, string];
}) {
  return (
    // No papel a faixa vai inteira, as 5 partes lado a lado (a folha é mais estreita que o "md" da tela)
    <div className="overflow-x-auto rounded-card border border-surface-border bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden print:overflow-visible" data-faixa-resumo>
      <div className="flex min-w-max md:min-w-0 print:min-w-0 divide-x divide-surface-border" data-cards>
        {itens.map((c) => {
          const marcado = ativo === c.id;
          return (
            <div key={c.id} className="relative flex-none w-40 md:w-auto md:flex-1 print:w-auto print:flex-1 min-w-0" data-card-caixa={c.id}>
              <button
                type="button" onClick={() => onEscolher(c.id)} aria-pressed={marcado} data-card={c.id}
                className={cn("block w-full h-full text-left px-3 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-primary-500",
                  marcado ? "bg-acento-claro ring-2 ring-inset ring-primary-200" : "hover:bg-surface-alt")}
              >
                <span className={cn("block text-[11px] text-ink-muted truncate", c.dica && "pr-5")}>{c.rotulo}</span>
                <span className={cn("block font-display text-base font-bold tabular-nums leading-tight mt-0.5", c.cor)} data-card-valor>{valorSemMoeda(c.v)}</span>
                <span className="block text-[10px] text-ink-muted" data-card-qtd>{c.q} {c.q === 1 ? unidade[0] : unidade[1]}</span>
              </button>
              {c.dica && <span className="absolute top-1.5 right-2 print:hidden"><Dica texto={c.dica} rotulo={c.rotulo} /></span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

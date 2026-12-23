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
  /** A classe da cor do valor, pelo significado, com os tokens do Frivo (ex.: text-atrasado-texto, text-acento, text-ink) */
  cor: string;
  dica?: string;
}

/**
 * A faixa de resumo do período, peça comum das listas (docs/contas-receber/proposta.md, Parte 2 e Parte 5): uma
 * faixa só, sem ícones, cada parte com o rótulo em "(R$)", o valor na cor do significado e a quantidade. Cada parte
 * filtra a lista (clicar de novo tira) e a escolhida fica marcada. O ⓘ fica fora do botão (botão dentro de botão é
 * HTML inválido). No celular a faixa rola para o lado.
 *
 * Não sabe de que lista é: os rótulos, as cores, as dicas e a unidade vêm de quem usa. Hoje é a do contas a receber;
 * o contas a pagar entra no PR dele (P6). As outras listas seguem com o `CardResumo` (com ícones) até decidir.
 */
export function FaixaResumo({ itens, ativo, onEscolher, unidade, quantidadeNoRotulo = false }: {
  itens: ItemFaixa[];
  /**
   * O id da parte marcada (o filtro ligado); "" ou um id que não está nos itens = nenhuma. Uma lista marca várias: o
   * filtro que soma partes (o "Em aberto" que o Painel financeiro abre marca Vencidos, Vencem hoje e A vencer)
   */
  ativo: string | readonly string[];
  onEscolher: (id: string) => void;
  /** ["conta", "contas"] para a quantidade embaixo do valor */
  unidade: [string, string];
  /** "Ativos (40)": a quantidade ao lado do rótulo, sem a linha de baixo; no celular, duas partes por linha, sem rolar */
  quantidadeNoRotulo?: boolean;
}) {
  return (
    // No papel a faixa vai inteira, as 5 partes lado a lado (a folha é mais estreita que o "md" da tela)
    <div className="overflow-x-auto rounded-card border border-surface-border bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden print:overflow-visible" data-faixa-resumo>
      <div className={cn("print:flex print:min-w-0 divide-x divide-surface-border", quantidadeNoRotulo ? "grid grid-cols-2 md:flex max-md:[&>*:nth-child(n+3)]:border-t max-md:[&>*:nth-child(odd)]:border-l-0" : "flex min-w-max md:min-w-0")} data-cards>
        {itens.map((c) => {
          const marcado = typeof ativo === "string" ? ativo === c.id : ativo.includes(c.id);
          return (
            <div key={c.id} className={cn("relative print:w-auto print:flex-1 min-w-0 md:flex-1", !quantidadeNoRotulo && "flex-none w-40 md:w-auto")} data-card-caixa={c.id}>
              <button
                type="button" onClick={() => onEscolher(c.id)} aria-pressed={marcado} data-card={c.id}
                className={cn("block w-full h-full text-left px-3 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-primary-500",
                  marcado ? "bg-acento-claro ring-2 ring-inset ring-primary-200" : "hover:bg-surface-alt")}
              >
                {/* O rótulo quebra linha em vez de sair com reticências (zoom de 125%: "Total do período (…") */}
                <span className={cn("block text-[11px] text-ink-muted leading-tight [overflow-wrap:anywhere]", c.dica && "pr-5")} data-card-rotulo>
                  {c.rotulo}{quantidadeNoRotulo && <span className="tabular-nums whitespace-nowrap" data-card-qtd title={`${c.q} ${c.q === 1 ? unidade[0] : unidade[1]}`}> ({c.q.toLocaleString("pt-BR")})</span>}
                </span>
                <span className={cn("block font-display text-base font-bold tabular-nums leading-tight mt-0.5", c.cor)} data-card-valor>{valorSemMoeda(c.v)}</span>
                {!quantidadeNoRotulo && <span className="block text-[10px] text-ink-muted" data-card-qtd>{c.q} {c.q === 1 ? unidade[0] : unidade[1]}</span>}
              </button>
              {c.dica && <span className="absolute top-1.5 right-2 print:hidden"><Dica texto={c.dica} rotulo={c.rotulo} /></span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { cn, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import { classeQuadro, CorpoQuadro } from "@/components/listagem/quadro-faixa";

export interface ItemFaixa {
  id: string;
  /** O rótulo já com a unidade: "Vencidos (R$)" */
  rotulo: string;
  v: number;
  q: number;
  /** A classe da cor do valor, pelo significado, com os tokens do Frivo (ex.: text-atrasado-texto, text-acento) */
  cor: string;
  dica?: string;
}

/**
 * A faixa de resumo do período, peça comum das listas (docs/contas-receber/proposta.md, Parte 2 e Parte 5): uma
 * faixa só, sem ícones, cada quadro com o rótulo em "(R$)" e o valor na cor do significado, como no Conta Azul. A
 * quantidade fica no ⓘ do quadro. Cada quadro filtra a lista (clicar de novo tira) e o escolhido fica marcado. O ⓘ
 * fica fora do botão (botão dentro de botão é HTML inválido). No celular a faixa rola para o lado.
 *
 * Não sabe de que lista é: os rótulos, as cores, as dicas e a unidade vêm de quem usa.
 */
export function FaixaResumo({ itens, ativo, onEscolher, unidade, quantidadeNoRotulo = false }: {
  itens: ItemFaixa[];
  /**
   * O id do quadro marcado (o filtro ligado); "" ou um id que não está nos itens = nenhum. Uma lista marca vários: o
   * filtro que soma partes (o "Em aberto" que o Painel financeiro abre marca Vencidos, Vencem hoje e A vencer)
   */
  ativo: string | readonly string[];
  onEscolher: (id: string) => void;
  /** ["conta", "contas"] para a quantidade, no ⓘ */
  unidade: [string, string];
  /** "Ativos (40)" com o valor em R$: a quantidade ao lado do rótulo; no celular, dois quadros por linha, sem rolar */
  quantidadeNoRotulo?: boolean;
}) {
  return (
    // No papel a faixa vai inteira, os 5 quadros lado a lado (a folha é mais estreita que o "md" da tela)
    <div className="overflow-x-auto rounded-card border border-surface-border bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden print:overflow-visible" data-faixa-resumo>
      <div className={cn("print:flex print:min-w-0 divide-x divide-surface-border", quantidadeNoRotulo ? "grid grid-cols-2 md:flex max-md:[&>*:nth-child(n+3)]:border-t max-md:[&>*:nth-child(odd)]:border-l-0" : "flex min-w-max md:min-w-0")} data-cards>
        {itens.map((c) => {
          const marcado = typeof ativo === "string" ? ativo === c.id : ativo.includes(c.id);
          const quantos = `${c.q.toLocaleString("pt-BR")} ${c.q === 1 ? unidade[0] : unidade[1]}`;
          const dica = quantidadeNoRotulo ? c.dica : `${quantos}.${c.dica ? ` ${c.dica}` : ""}`;
          return (
            <div key={c.id} className={cn("relative print:w-auto print:flex-1 min-w-0 md:flex-1", !quantidadeNoRotulo && "flex-none w-40 md:w-auto")} data-card-caixa={c.id}>
              <button type="button" onClick={() => onEscolher(c.id)} aria-pressed={marcado} data-card={c.id} data-quantidade={c.q} className={classeQuadro(true)}>
                <CorpoQuadro marcado={marcado} cor={c.cor} comDica={!!dica} valor={quantidadeNoRotulo ? formatarMoeda(c.v) : valorSemMoeda(c.v)}
                  rotulo={<>{c.rotulo}{quantidadeNoRotulo && <span className="tabular-nums whitespace-nowrap" data-card-qtd title={quantos}> ({c.q.toLocaleString("pt-BR")})</span>}</>} />
              </button>
              {dica && <span className="absolute top-1.5 right-2 print:hidden"><Dica texto={dica} rotulo={c.rotulo} /></span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { cn, formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";

export interface ParteFaixa {
  id: string;
  /** Só o nome: a quantidade entra ao lado, entre parênteses ("Emitidas (50)") */
  rotulo: string;
  q: number;
  /** O valor em R$ embaixo do rótulo. Sem valor (ex.: os cadastros), a quantidade é o número da parte */
  v?: number;
  /** A classe da cor do número, pelo significado, com os tokens do Frivo */
  cor: string;
  dica?: string;
  /** A parte que leva a outra tela no lugar de filtrar (ex.: "Em aberto" das notas leva às faturas) */
  href?: string;
  /** Sem ação nenhuma (ex.: o somente leitura, que não abre a tela do `href`) */
  parada?: boolean;
}

/**
 * A faixa de resumo com a QUANTIDADE NO RÓTULO, como no Conta Azul ("Emitidas (50)" com o valor embaixo; nos cadastros,
 * "Ativo" com a contagem). A mesma cara da `FaixaResumo` (uma faixa só, sem ícones, a parte escolhida marcada), usada
 * onde a lista conta coisas diferentes por parte ou não tem dinheiro. No celular rola para o lado.
 */
export function FaixaQuantidade({ partes, ativa, onEscolher, rotuloAcessivel }: {
  partes: ParteFaixa[]; ativa: string; onEscolher: (id: string) => void; rotuloAcessivel: string;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-surface-border bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden print:overflow-visible"
      role="group" aria-label={rotuloAcessivel} data-faixa-quantidade>
      <div className="flex min-w-max md:min-w-0 print:min-w-0 divide-x divide-surface-border" data-cards>
        {partes.map((p) => {
          const marcada = ativa === p.id;
          const comValor = p.v !== undefined;
          const classe = cn("block w-full h-full text-left px-3 py-2 transition-colors", marcada && "bg-acento-claro ring-2 ring-inset ring-primary-200");
          const comAcao = cn(classe, "focus-visible:outline-2 focus-visible:outline-primary-500", !marcada && "hover:bg-surface-alt");
          const corpo = (
            <>
              <span className={cn("block text-[11px] text-ink-muted leading-tight", p.dica && "pr-5")} data-card-rotulo>
                {p.rotulo}{comValor && <> <span className="tabular-nums" data-card-qtd>({p.q.toLocaleString("pt-BR")})</span></>}
              </span>
              <span className={cn("block font-display text-base font-bold tabular-nums leading-tight mt-0.5", p.cor)} data-card-valor>
                {comValor ? formatarMoeda(p.v!) : p.q.toLocaleString("pt-BR")}
              </span>
            </>
          );
          return (
            <div key={p.id} className={cn("relative flex-none md:w-auto md:flex-1 print:w-auto print:flex-1 min-w-0", comValor ? "w-40" : "w-28")} data-card-caixa={p.id}>
              {p.parada ? <div className={classe} data-card={p.id}>{corpo}</div>
                : p.href ? <Link href={p.href} prefetch={false} className={comAcao} data-card={p.id}>{corpo}</Link>
                : <button type="button" onClick={() => onEscolher(p.id)} aria-pressed={marcada} className={comAcao} data-card={p.id}>{corpo}</button>}
              {p.dica && <span className="absolute top-1.5 right-2 print:hidden"><Dica texto={p.dica} rotulo={p.rotulo} /></span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

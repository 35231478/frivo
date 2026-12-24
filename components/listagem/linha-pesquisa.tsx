"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { LinhaComFiltros } from "@/components/listagem/cabecalho-lista";
import { LupaEmBotao } from "@/components/listagem/listagem-ui";

/**
 * O campo Pesquisar do financeiro e do comercial, como no Conta Azul: o rótulo em cima, a lupa num botão à direita e a
 * largura curta (os outros filtros ficam logo ao lado). As listas operacionais seguem o Field e não usam esta peça.
 */
export function CaixaPesquisa({ rotulo = "Pesquisar", children, className }: { rotulo?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1 min-w-0 flex-1 sm:flex-none sm:w-60 [&_[data-busca]]:h-9", className)} data-busca-caixa>
      <span className="text-xs font-medium text-ink-muted">{rotulo}</span>
      <LupaEmBotao.Provider value>{children}</LupaEmBotao.Provider>
    </label>
  );
}

/**
 * A linha dos filtros das listas que não usam a BarraFiltros (Orçamentos, Contratos, Clientes, Estoque):
 *   Período                Pesquisar            Tipo de negociação
 *   [‹ Dezembro ⌄ ›]   [Pesquisar | lupa]   [Todos|Vendas|…]   [Mais filtros ⌄]
 * No celular o período ocupa a linha de cima, Mais filtros fica ao lado da pesquisa e os outros campos descem. O campo
 * escolhido em "Mais filtros" abre embaixo da linha.
 */
export function LinhaPesquisa({ periodo, rotulo, busca, campos, maisFiltros, depois, className }: {
  periodo?: ReactNode;
  /** O rótulo da pesquisa (com período: "Pesquisar no período selecionado") */
  rotulo?: string;
  busca: ReactNode;
  /** Campos à vista, cada um com o rótulo em cima */
  campos?: ReactNode;
  /** O menu Mais filtros (MaisFiltros); em Contratos, o Filtrar */
  maisFiltros?: ReactNode;
  /** O que vem depois dos filtros (atalhos da lista) */
  depois?: ReactNode;
  className?: string;
}) {
  return (
    <LinhaComFiltros>
      <div className={cn("flex flex-wrap items-end gap-2.5 print:hidden", className)} data-linha-pesquisa>
        {periodo && <div className="max-sm:basis-full">{periodo}</div>}
        <CaixaPesquisa rotulo={rotulo ?? (periodo ? "Pesquisar no período selecionado" : undefined)}>{busca}</CaixaPesquisa>
        {campos && <div className="max-sm:order-1 max-sm:basis-full min-w-0">{campos}</div>}
        {maisFiltros}
        {depois && <div className="max-sm:order-2 max-sm:basis-full min-w-0 empty:hidden">{depois}</div>}
      </div>
    </LinhaComFiltros>
  );
}

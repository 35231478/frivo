"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { useLugarDoPainel } from "@/components/listagem/cabecalho-lista";
import {
  BotaoMaisFiltros, FiltroUnico, filtrosLigados, PainelFiltros, useLeituraUrl, usePainelFiltros, type MontarFiltros,
} from "@/components/listagem/painel-filtros";

/**
 * OS FILTROS DAS LISTAS QUE SEGUEM O CONTA AZUL (Financeiro, Vendas, Compras, Estoque, Clientes e os cadastros), ao lado
 * da busca do CabecalhoLista (`maisFiltros`): "Mais filtros", com o número de ligados e a seta, abre embaixo do cabeçalho
 * o painel com Limpar e Aplicar filtros. Com um filtro só, ele fica à vista e o botão não existe.
 * No operacional o jeito é outro, o do Field: BotaoFiltros (components/listagem/filtros-lista).
 */
export function MaisFiltros({ filtros, navegar, paramsExtras = [], aviso }: {
  /** Com a função, a escolha espera o "Aplicar filtros" (o rascunho do painel) */
  filtros: FiltroDef[] | MontarFiltros;
  navegar: (m: Record<string, string | null>) => void;
  /** Outros parâmetros que "Limpar" do painel também tira (atalhos dos contadores, por exemplo) */
  paramsExtras?: string[];
  aviso?: ReactNode;
}) {
  const sp = useSearchParams();
  const leitura = useLeituraUrl(navegar);
  const lugar = useLugarDoPainel();
  const painel = usePainelFiltros();
  const lista = typeof filtros === "function" ? filtros(leitura) : filtros;
  if (!lista.length) return null;
  if (lista.length === 1) return <FiltroUnico filtro={lista[0]} className="w-40 sm:w-48" />;
  const aberto = painel.aberto && (
    <PainelFiltros id={painel.id} filtros={filtros} navegar={navegar} paramsExtras={paramsExtras} onFechar={painel.fechar} aviso={aviso} />
  );
  return (
    <>
      <BotaoMaisFiltros aberto={painel.aberto} ativos={filtrosLigados(lista, sp)} onClick={painel.alternar} controla={painel.id} />
      {aberto && (lugar ? createPortal(aberto, lugar) : aberto)}
    </>
  );
}

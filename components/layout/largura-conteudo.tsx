"use client";

import { Fragment, type ReactNode } from "react";
import { useSelectedLayoutSegments } from "next/navigation";
import { larguraDoConteudo } from "@/lib/layout/largura-conteudo";
import { MemoriaDaOrigem } from "@/components/ui/memoria-da-origem";

/**
 * O conteúdo de toda tela do sistema passa por aqui (app/(dashboard)/layout.tsx), que põe a largura máxima do módulo
 * (lib/layout/largura-conteudo.ts; o CSS está em app/globals.css, `[data-largura-conteudo]`).
 *
 * Os segmentos são os do conteúdo (`children`), não o endereço: com a OS, o orçamento ou o cadastro aberto POR CIMA
 * da lista (rota interceptada), o endereço é o do registro, mas o que fica na tela é a lista, que segue com a largura
 * toda. O CSS cobre os outros dois casos do painel sobre a lista: o registro aberto por link (a lista por baixo) e a
 * página que entra no lugar da lista (Novo colaborador).
 */
export function LarguraConteudo({ children }: { children: ReactNode }) {
  const largura = larguraDoConteudo(useSelectedLayoutSegments());
  // A memória da origem: o X da tela cheia (components/ui/tela-cheia.tsx) volta para a tela de onde a pessoa veio
  // O Fragment não é enfeite: a tela pode ainda estar a caminho quando o React chega aqui e, solta dentro do <div>, ele
  // relê o <div> do ponto errado, acha que o servidor mandou outra coisa (erro 418) e refaz a página inteira
  return <div data-largura-conteudo={largura}><MemoriaDaOrigem /><Fragment>{children}</Fragment></div>;
}

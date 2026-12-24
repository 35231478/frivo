"use client";

import type { ReactNode } from "react";
import { useSelectedLayoutSegments } from "next/navigation";
import { larguraDoConteudo, temReguaContaAzul } from "@/lib/layout/largura-conteudo";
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
  const segmentos = useSelectedLayoutSegments();
  const largura = larguraDoConteudo(segmentos);
  // A memória da origem: o X da tela cheia (components/ui/tela-cheia.tsx) volta para a tela de onde a pessoa veio
  return <div data-largura-conteudo={largura} data-regua={temReguaContaAzul(segmentos) ? "conta-azul" : undefined}><MemoriaDaOrigem />{children}</div>;
}

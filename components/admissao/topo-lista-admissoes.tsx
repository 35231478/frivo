"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BuscaSimplesUrl, useListaUrl } from "@/components/listagem/lista-url";
import { Dica } from "@/components/ui/dica";

type Opcao = { value: string; label: string };

/**
 * O ALTO DE ADMISSÕES (o cabeçalho padrão das listas): título com o ⓘ, total e busca; à direita Filtros (Situação e,
 * sem situação escolhida, "Mostrar admitidas e canceladas", com etiquetas) e o Nova admissão. Os campos vêm prontos da
 * página (os FiltroSelectUrl/FiltroCheckUrl da casa); o ⓘ chega como texto e a Dica é montada aqui.
 */
export function TopoListaAdmissoes({ total, ajuda, situacoes, campoSituacao, campoConcluidas, novo }: {
  total: number; ajuda: string; situacoes: Opcao[]; campoSituacao: ReactNode; campoConcluidas: ReactNode; novo: ReactNode;
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const situacao = sp.get("situacao");
  const rotuloSituacao = situacoes.find((o) => o.value === situacao)?.label ?? situacao ?? "";
  const filtros: FiltroDef[] = [
    { id: "situacao", label: "Situação", params: ["situacao"], etiqueta: () => `Situação: ${rotuloSituacao}`, render: () => campoSituacao },
    // Com a situação escolhida, a caixa de concluídas não vale (a fila mostra exatamente aquela situação)
    {
      id: "concluidas", label: "Admitidas e canceladas", params: situacao ? [] : ["concluidas"], etiqueta: () => "Com admitidas e canceladas",
      render: () => (situacao ? <p className="text-xs text-ink-muted py-1.5">Só vale sem situação escolhida.</p> : campoConcluidas),
    },
  ];
  return (
    <>
      <CabecalhoLista
        titulo="Admissões" total={total} carregando={pendente}
        ajuda={<Dica rotulo="Admissão digital" lado="direita" texto={ajuda} />}
        busca={<BuscaSimplesUrl placeholder="Pesquisar por nome ou CPF" rotulo="Pesquisar admissões" />}
        filtros={<BotaoFiltros filtros={filtros} navegar={navegar} />}
        novo={novo}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
    </>
  );
}

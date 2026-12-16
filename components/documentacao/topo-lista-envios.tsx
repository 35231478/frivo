"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BuscaSimplesUrl, useListaUrl } from "@/components/listagem/lista-url";
import { Dica } from "@/components/ui/dica";

type Opcao = { value: string; label: string };

/**
 * O ALTO DE DOCUMENTAÇÃO DA EQUIPE (o cabeçalho padrão das listas): título com o ⓘ, total e busca pelo cliente; à
 * direita Filtros (Situação do link, com etiqueta) e o Novo envio. O campo vem pronto da página (o FiltroSelectUrl da
 * casa); o ⓘ chega como texto e a Dica é montada aqui.
 */
export function TopoListaEnvios({ total, ajuda, situacoes, campoSituacao }: {
  total: number; ajuda: string; situacoes: Opcao[]; campoSituacao: ReactNode;
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const rotulo = situacoes.find((o) => o.value === sp.get("situacao"))?.label ?? sp.get("situacao") ?? "";
  const filtros: FiltroDef[] = [
    { id: "situacao", label: "Situação do link", params: ["situacao"], etiqueta: () => rotulo, render: () => campoSituacao },
  ];
  return (
    <>
      <CabecalhoLista
        titulo="Documentação da equipe" total={total} carregando={pendente}
        ajuda={<Dica rotulo="Documentação da equipe" lado="direita" texto={ajuda} />}
        busca={<BuscaSimplesUrl placeholder="Pesquisar pelo cliente" rotulo="Pesquisar envios" />}
        filtros={<BotaoFiltros tela="documentacao-equipe" filtros={filtros} navegar={navegar} />}
        novo={<BotaoNovo rotulo="Novo envio" href="/documentacao-equipe/novo" dados={{ "data-novo-envio": "" }} />}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
    </>
  );
}

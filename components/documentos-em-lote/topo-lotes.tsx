"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BuscaSimplesUrl, useListaUrl } from "@/components/listagem/lista-url";
import { Dica } from "@/components/ui/dica";
import { etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

/** O alto da lista de envios em lote */
export function TopoLotes({ total, ajuda }: { total: number; ajuda: string }) {
  const { pendente } = useListaUrl();
  return (
    <CabecalhoLista
      titulo="Documentos em lote" total={total} carregando={pendente} ajuda={<Dica rotulo="Documentos em lote" lado="direita" texto={ajuda} />}
      busca={<BuscaSimplesUrl placeholder="Pesquisar pelo documento" rotulo="Pesquisar envios" />}
      novo={<BotaoNovo rotulo="Novo envio" href="/documentos-em-lote/novo" dados={{ "data-novo-lote": "" }} />}
    />
  );
}

/** O alto de um envio: quem falta e quem assinou */
export function TopoDoLote({ titulo, total, situacoes, campoSituacao, acao }: { titulo: string; total: number; situacoes: { value: string; label: string }[]; campoSituacao: ReactNode; acao: ReactNode }) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const filtros: FiltroDef[] = [{ id: "situacao", label: "Situação", params: ["situacao"], etiqueta: () => etiquetaDeOpcao("Situação", sp.get("situacao"), situacoes), render: () => campoSituacao }];
  return (
    <>
      <CabecalhoLista
        titulo={titulo} voltar="/documentos-em-lote" total={total} carregando={pendente}
        busca={<BuscaSimplesUrl placeholder="Pesquisar pelo nome" rotulo="Pesquisar colaboradores do envio" />}
        filtros={<BotaoFiltros tela="documentos-do-lote" filtros={filtros} navegar={navegar} />}
        novo={acao}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
    </>
  );
}

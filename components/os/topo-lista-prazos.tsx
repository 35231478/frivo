"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { useListaUrl } from "@/components/listagem/lista-url";
import { etiquetaDeOpcao, etiquetaDeCadastro } from "@/lib/listagem/etiqueta-filtro";

type Opcao = { value: string; label: string };

/**
 * O ALTO DE ETAPAS COM PRAZO (o cabeçalho padrão das listas): título com o ⓘ e total; à direita Filtros (Status e
 * Modelo de etapas, com etiquetas). Os campos vêm prontos da página (os FiltroSelectUrl da casa).
 */
export function TopoListaPrazos({ total, ajuda, status, modelos, campoStatus, campoModelo }: {
  total: number; ajuda?: ReactNode; status: Opcao[]; modelos: Opcao[]; campoStatus: ReactNode; campoModelo: ReactNode;
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const filtros: FiltroDef[] = [
    { id: "status", label: "Status", params: ["status"], etiqueta: () => etiquetaDeOpcao("Status", sp.get("status"), status), render: () => campoStatus },
    { id: "modelo", label: "Modelo de etapas", params: ["templateId"], etiqueta: () => etiquetaDeCadastro("Modelo", sp.get("templateId"), modelos), render: () => campoModelo },
  ];
  return (
    <>
      <CabecalhoLista
        titulo="Etapas com prazo" ajuda={ajuda} total={total} carregando={pendente}
        filtros={<BotaoFiltros tela="prazos" filtros={filtros} navegar={navegar} />}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
    </>
  );
}

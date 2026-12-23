"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { FiltroCanceladosUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { BuscaUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { CICLO_PEDIDO, LABEL_STATUS_PEDIDO } from "@/lib/compras/pedido";

const STATUS = CICLO_PEDIDO.map((s) => ({ value: s, label: LABEL_STATUS_PEDIDO[s] }));
const ORIGENS = [{ value: "OS", label: "OS" }, { value: "ORCAMENTO", label: "Orçamento" }, { value: "OBRA", label: "Obra" }, { value: "AVULSO", label: "Avulso" }];

/**
 * O ALTO DE PEDIDOS DE COMPRA (o cabeçalho padrão das listas): título com o ⓘ, total e busca numa linha; à direita
 * Filtros (Situação, Origem, Comprador, Só abertos e Cancelados, com etiquetas) e, para quem gerencia Compras, o
 * primário Novo pedido avulso.
 */
export function TopoListaPedidos({ total, ajuda, podeCriar, compradores }: {
  total: number; ajuda?: ReactNode; podeCriar: boolean; compradores: { id: string; nome: string }[];
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const rotuloDe = (ops: { value: string; label: string }[], v: string | null) => ops.find((o) => o.value === v)?.label ?? v ?? "";
  const COMPRADORES = compradores.map((c) => ({ value: c.id, label: c.nome }));
  const filtros: FiltroDef[] = [
    {
      id: "status", label: "Situação", params: ["status"], etiqueta: () => `Situação: ${rotuloDe(STATUS, sp.get("status"))}`,
      render: () => <FiltroSelectUrl param="status" vazio="Todas as situações" rotulo="Situação" className="w-full" opcoes={STATUS} />,
    },
    {
      id: "origem", label: "Origem", params: ["origem"], etiqueta: () => `Origem: ${rotuloDe(ORIGENS, sp.get("origem"))}`,
      render: () => <FiltroSelectUrl param="origem" vazio="Todas" rotulo="Origem" className="w-full" opcoes={ORIGENS} />,
    },
    ...(COMPRADORES.length > 0 ? [{
      id: "compradorId", label: "Comprador", params: ["compradorId"], etiqueta: () => `Comprador: ${rotuloDe(COMPRADORES, sp.get("compradorId"))}`,
      render: () => <FiltroSelectUrl param="compradorId" vazio="Todos" rotulo="Comprador" className="w-full" opcoes={COMPRADORES} />,
    } satisfies FiltroDef] : []),
    { id: "abertos", label: "Só abertos", params: ["abertos"], etiqueta: () => "Só abertos", render: () => <FiltroCanceladosUrl navegar={navegar} param="abertos" rotulo="Só abertos" /> },
    { id: "cancelados", label: "Cancelados", params: ["cancelados"], etiqueta: () => "Com os cancelados", render: () => <FiltroCanceladosUrl navegar={navegar} /> },
  ];
  return (
    <>
      <CabecalhoLista
        titulo="Pedidos de compra" ajuda={ajuda} total={total} carregando={pendente}
        busca={<BuscaUrl lista="pedidos-compra" placeholder="Pesquisar pedidos" rotulo="Pesquisar nº, item, fornecedor, OS…" />}
        maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />}
        novo={podeCriar ? <BotaoNovo rotulo="Novo pedido avulso" href="/compras/pedidos/novo" dados={{ "data-novo-avulso": "" }} /> : null}
      />
      <FiltrosAplicados unicoAVista filtros={filtros} navegar={navegar} />
    </>
  );
}

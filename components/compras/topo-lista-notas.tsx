"use client";

import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { FiltrosAplicados, type EtiquetaFiltro } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { BuscaUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { Drawer } from "@/components/ui/drawer";
import { ImportarNota } from "@/components/compras/importar-nota";
import { LABEL_STATUS_NOTA } from "@/lib/compras/rotulos";
import { Inbox } from "lucide-react";

const SITUACOES = (["IMPORTADA", "CONCILIADA", "LANCADA"] as const).map((s) => ({ value: s, label: LABEL_STATUS_NOTA[s] }));
const DATAS = [{ value: "entrada", label: "Entrada (lançamento)" }];

/**
 * O ALTO DE NOTAS DE COMPRA (o cabeçalho padrão das listas): título com o ⓘ, total e busca numa linha; à direita
 * Filtros (Situação e Data do período) e, para quem gerencia o estoque, o primário Importar NF de compra, que abre a
 * gaveta com o campo do XML (arrastar ou escolher o arquivo). `?importar=1` (o botão de mesmo nome no Estoque) abre a
 * tela com a gaveta aberta; fechar tira o parâmetro. O atalho "Sem obra" (aviso das obras) vira etiqueta.
 */
export function TopoListaNotas({ total, ajuda, podeImportar, doFinanceiro, verRecebidas = false }: {
  total: number; ajuda?: ReactNode; podeImportar: boolean; doFinanceiro: boolean;
  /** As NF-e que chegam sozinhas da SEFAZ (Financeiro › Notas recebidas): a seta do botão leva até elas */
  verRecebidas?: boolean;
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const pediuImportar = sp.get("importar") === "1";
  const [importando, setImportando] = useState(() => podeImportar && pediuImportar);
  function fecharImportacao() {
    setImportando(false);
    if (pediuImportar) navegar({ importar: null });
  }
  const rotuloDe = (ops: { value: string; label: string }[], v: string | null) => ops.find((o) => o.value === v)?.label ?? v ?? "";
  const filtros: FiltroDef[] = [
    {
      id: "status", label: "Situação", params: ["status"], etiqueta: () => `Situação: ${rotuloDe(SITUACOES, sp.get("status"))}`,
      render: () => <FiltroSelectUrl param="status" vazio="Todas as situações" rotulo="Situação" className="w-full" opcoes={SITUACOES} />,
    },
    {
      id: "data", label: "Data do período", params: ["data"], etiqueta: () => `Período pela ${rotuloDe(DATAS, sp.get("data")).toLowerCase()}`,
      render: () => <FiltroSelectUrl param="data" vazio="Emissão" rotulo="Data do período" className="w-full" opcoes={DATAS} />,
    },
  ];
  const extras: EtiquetaFiltro[] = sp.get("semObra") === "1"
    ? [{ id: "semObra", texto: "Sem obra, últimos 30 dias", remover: () => navegar({ semObra: null }) }] : [];
  return (
    <>
      <CabecalhoLista
        titulo="Notas de compra" ajuda={ajuda} total={total} carregando={pendente}
        busca={<BuscaUrl lista="notas-compra" placeholder="Pesquisar notas" rotulo="Pesquisar nº, fornecedor, CNPJ ou chave" />}
        maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} paramsExtras={["semObra"]} />}
        novo={podeImportar ? (
          <BotaoNovo rotulo="Importar NF de compra" onClick={() => setImportando(true)} dados={{ "data-importar-xml": "" }}
            opcoes={verRecebidas ? [{ id: "automatico", rotulo: "Importar automaticamente", icone: Inbox, href: "/financeiro/notas-recebidas?tipo=nfe", dados: { "data-importar-automatico": "" } }] : []} />
        ) : null}
      />
      <FiltrosAplicados unicoAVista filtros={filtros} navegar={navegar} extras={extras} />
      {podeImportar && (
        <Drawer aberto={importando} onFechar={fecharImportacao} titulo="Importar NF de compra">
          <div className="space-y-3" data-gaveta-importar-xml>
            {doFinanceiro && <p className="text-sm text-ink-muted">Ao confirmar, a nota vira conta a pagar e entrada no estoque de uma vez.</p>}
            <ImportarNota de={doFinanceiro ? "contas-pagar" : null} />
          </div>
        </Drawer>
      )}
    </>
  );
}

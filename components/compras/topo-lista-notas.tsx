"use client";

import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { FiltrosAplicados, type EtiquetaFiltro } from "@/components/listagem/filtros-lista";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { BuscaSimplesUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { Drawer } from "@/components/ui/drawer";
import { ImportarNota } from "@/components/compras/importar-nota";
import { AtualizarRecebidas } from "@/components/fiscal/atualizar-recebidas";
import { ReprocessarChaves } from "@/components/fiscal/recebidas-acoes";
import { situacoesDaLista } from "@/lib/compras/rotulos";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import type { TipoNotaRecebida } from "@/lib/notas-recebidas/regras";
import { Calculator, KeyRound } from "lucide-react";

const DATAS = [{ value: "entrada", label: "Entrada (lançamento)" }];

/**
 * O ALTO DE NOTAS DE COMPRAS (o cabeçalho padrão das listas): título com o ⓘ, total e busca numa linha; à direita
 * Filtros (Situação e Data do período), Atualizar lista e, em Mais ações, Reprocessar pela chave (as notas que chegam da SEFAZ) e Enviar ao contador; e, para
 * quem gerencia o estoque, o primário Importar NF de compra, que abre a gaveta com o campo do XML. `?importar=1` (o botão
 * de mesmo nome no Estoque) abre a tela com a gaveta aberta; fechar tira o parâmetro. O atalho "Sem obra" vira etiqueta.
 */
export function TopoListaNotas({ total, ajuda, podeImportar, doFinanceiro, tipo = "NFE", podeAtualizar = false, podeReprocessar = false, podeContador = false, entre, children }: {
  total: number; ajuda?: ReactNode; podeImportar: boolean; doFinanceiro: boolean;
  /** A aba aberta: cada uma tem as suas situações */
  tipo?: TipoNotaRecebida;
  /** Quem cuida do fiscal, com a busca automática ligada (Reprocessar pede a das NF-e) */
  podeAtualizar?: boolean; podeReprocessar?: boolean;
  /** Configurações › Gerenciar: quem envia o pacote do mês ao contador */
  podeContador?: boolean;
  /** Entre o título e o painel (a busca automática) */
  entre?: ReactNode;
  /** A lista: fica no mesmo painel da pesquisa e dos filtros, como no Conta Azul */
  children?: ReactNode;
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const pediuImportar = sp.get("importar") === "1";
  const [importando, setImportando] = useState(() => podeImportar && pediuImportar);
  const [reprocessando, setReprocessando] = useState(false);
  const situacoes = situacoesDaLista(tipo);
  function fecharImportacao() {
    setImportando(false);
    if (pediuImportar) navegar({ importar: null });
  }
  const rotuloDe = (ops: { value: string; label: string }[], v: string | null) => ops.find((o) => o.value === v)?.label ?? v ?? "";
  const filtros: FiltroDef[] = [
    {
      // `status` é o nome antigo do parâmetro (links guardados)
      id: "situacao", label: "Situação", params: ["situacao", "status"], etiqueta: () => `Situação: ${rotuloDe(situacoes, sp.get("situacao") || sp.get("status"))}`,
      render: () => <FiltroSelectUrl param="situacao" vazio="Todas as situações" rotulo="Situação" className="w-full" opcoes={situacoes} />,
    },
    ...(tipo === "NFE" ? [{
      id: "data", label: "Data do período", params: ["data"], etiqueta: () => `Período pela ${rotuloDe(DATAS, sp.get("data")).toLowerCase()}`,
      render: () => <FiltroSelectUrl param="data" vazio="Emissão" rotulo="Data do período" className="w-full" opcoes={DATAS} />,
    }] : []),
  ];
  const extras: EtiquetaFiltro[] = sp.get("semObra") === "1"
    ? [{ id: "semObra", texto: "Sem obra, últimos 30 dias", remover: () => navegar({ semObra: null }) }] : [];
  const acoes: AcaoLista[] = [
    ...(podeAtualizar && podeReprocessar ? [{ id: "reprocessar", rotulo: "Reprocessar pela chave", icone: KeyRound, onClick: () => setReprocessando(true), dados: { "data-reprocessar-chave": "" } } satisfies AcaoLista] : []),
    ...(podeContador ? [{ id: "contador", rotulo: "Enviar ao contador", icone: Calculator, href: hrefSecaoConfig("contador"), dados: { "data-enviar-contador": "" } } satisfies AcaoLista] : []),
  ];
  return (
    <>
      <CabecalhoLista
        titulo="Notas de compras" ajuda={ajuda} total={total} carregando={pendente}
        maisAcoes={podeAtualizar || acoes.length > 0 ? (
          <>
            {podeAtualizar && <AtualizarRecebidas secundario />}
            {acoes.length > 0 && <MaisAcoes acoes={acoes} />}
          </>
        ) : null}
        novo={podeImportar ? (
          <BotaoNovo rotulo="Importar NF de compra" onClick={() => setImportando(true)} dados={{ "data-importar-xml": "" }} />
        ) : null}
      />
      {entre}
      <PainelDaLista>
        <div className="p-3 space-y-2 print:hidden">
          <LinhaPesquisa busca={<BuscaSimplesUrl placeholder="Pesquisar" rotulo="Pesquisar nº, fornecedor, CNPJ ou chave" />}
            maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />} />
          <FiltrosAplicados comMenu filtros={filtros} navegar={navegar} extras={extras} />
        </div>
        {children}
      </PainelDaLista>
      {reprocessando && <ReprocessarChaves onFechar={() => setReprocessando(false)} />}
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

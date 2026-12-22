"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { FileCode, FileUp, Map as IconeMapa, Sheet } from "lucide-react";
import { LABELS_SEGMENTO } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { FILTROS_PERFIL, filtroPerfil } from "@/lib/clientes/perfis";
import { BuscaUrl, useListaUrl } from "@/components/listagem/lista-url";
import { GavetaImportacao } from "@/components/importacao/importar-planilha";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { PERMISSOES_EXPORTACAO } from "@/lib/importacao/entidades";
import type { MapaDeClientes } from "@/lib/clientes/mapa";

const MapaClientesLeaflet = dynamic(() => import("@/components/clientes/mapa-clientes-leaflet").then((m) => m.MapaClientesLeaflet), {
  ssr: false, loading: () => <p className="p-6 text-sm text-ink-muted">Carregando o mapa…</p>,
});

/** ?status= dos links antigos (status financeiro): o filtro Situação financeira mostra e tira junto */
const ROTULO_STATUS_FINANCEIRO: Record<string, string> = { INADIMPLENTE: "Só inadimplentes", ADIMPLENTE: "Adimplentes", SEM_HISTORICO: "Sem histórico" };

/**
 * O alto da lista de clientes no cabeçalho padrão das listas (components/listagem/cabecalho-lista): título, total e
 * busca; Filtros, Mais ações (Importar planilha, Exportar para o Excel, Mapa) e Novo cliente. Embaixo, os filtros
 * aplicados em etiquetas. Colunas fica na barra da tabela; sem Atualizar (a lista se relê sozinha).
 * "Customizados" do Field não tem par no Frivo (não há cadastro de campos customizados): fica escrito em
 * docs/os-field/cliques-cadastros.md.
 */
export function TopoListaClientes({ podeCriar, etiquetas = [], total }: { podeCriar: boolean; etiquetas?: string[]; total: number }) {
  const { navegar, limpar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const { pode } = usePermissoes();
  const [mapaAberto, setMapaAberto] = useState(false);
  const [importando, setImportando] = useState(false);
  const [importandoNota, setImportandoNota] = useState(false);
  const podeExportar = (PERMISSOES_EXPORTACAO.clientes ?? [["clientes", "visualizar"]]).some(([m, a]) => pode(m, a));

  const opcao = (param: string, valor: string, rotulo: string) => (
    <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
      <input type="checkbox" className="accent-primary-600" checked={sp.get(param) === valor} onChange={(e) => navegar({ [param]: e.target.checked ? valor : null })} />
      {rotulo}
    </label>
  );
  const segmento = sp.get("segmento") ?? "";
  const etiqueta = sp.get("etiqueta") ?? "";
  const filtros: FiltroDef[] = [
    {
      id: "segmento", label: "Segmento", params: ["segmento"], etiqueta: () => `Segmento: ${LABELS_SEGMENTO[segmento] ?? segmento}`,
      render: () => (
        <select value={segmento} onChange={(e) => navegar({ segmento: e.target.value || null })} aria-label="Segmento"
          className="w-full h-9 rounded-lg border border-surface-border bg-white px-2 text-sm">
          <option value="">Todos os segmentos</option>
          {Object.entries(LABELS_SEGMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ),
    },
    // Etiquetas do cliente (Geral › Adicionar etiquetas): as que a empresa usa; sem nenhuma, o filtro não aparece
    ...(etiquetas.length || etiqueta ? [{
      id: "etiqueta", label: "Etiqueta", params: ["etiqueta"], etiqueta: () => `Etiqueta: ${etiqueta}`,
      render: () => (
        <select value={etiqueta} onChange={(e) => navegar({ etiqueta: e.target.value || null })} aria-label="Etiqueta" data-filtro-etiqueta
          className="w-full h-9 rounded-lg border border-surface-border bg-white px-2 text-sm">
          <option value="">Todas as etiquetas</option>
          {[...new Set([...etiquetas, ...(etiqueta ? [etiqueta] : [])])].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      ),
    } satisfies FiltroDef] : []),
    {
      id: "inadimplentes", label: "Situação financeira", params: ["inadimplentes", "status"],
      etiqueta: () => (sp.get("inadimplentes") === "1" ? "Só inadimplentes" : ROTULO_STATUS_FINANCEIRO[sp.get("status") ?? ""] ?? "Situação financeira"),
      render: () => opcao("inadimplentes", "1", "Só inadimplentes (parcela vencida em aberto)"),
    },
    // Frente F, item 5: o perfil do cadastro único (Cliente é todo cadastro daqui; Fornecedor e Transportadora, os a mais)
    {
      id: "perfil", label: "Perfil", params: ["perfil"], etiqueta: () => `Perfil: ${FILTROS_PERFIL[filtroPerfil(sp.get("perfil")) ?? "fornecedor"]}`,
      render: () => (
        <select value={filtroPerfil(sp.get("perfil")) ?? ""} onChange={(e) => navegar({ perfil: e.target.value || null })} aria-label="Perfil" data-filtro-perfil
          className="w-full h-9 rounded-lg border border-surface-border bg-white px-2 text-sm">
          <option value="">Todos os perfis</option>
          {Object.entries(FILTROS_PERFIL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ),
    },
    { id: "inativos", label: "Inativos", params: ["inativos"], etiqueta: () => "Inativos", render: () => opcao("inativos", "1", "Mostrar só os inativos") },
  ];

  const maisAcoes: AcaoLista[] = [
    ...(podeCriar ? [{ id: "importar", rotulo: "Importar planilha", icone: FileUp, onClick: () => setImportando(true), dados: { "data-importar": "clientes" } } satisfies AcaoLista] : []),
    // Como o "Importar ▾ Por nota fiscal de venda" do Conta Azul: os destinatários das NF-e de venda viram clientes
    // (a mesma importação, com prévia e desfazer)
    ...(podeCriar ? [{ id: "importar-xml", rotulo: "Importar por nota fiscal de venda", icone: FileCode, onClick: () => setImportandoNota(true), dados: { "data-importar-xml": "clientes" } } satisfies AcaoLista] : []),
    ...(podeExportar ? [{ id: "exportar", rotulo: "Exportar para o Excel", icone: Sheet, href: "/api/importacao/clientes/exportar", download: true, dados: { "data-exportar-clientes": "" } } satisfies AcaoLista] : []),
    { id: "mapa", rotulo: "Ver no mapa", icone: IconeMapa, onClick: () => setMapaAberto(true), separar: true, dados: { "data-mapa-clientes": "" } },
  ];

  return (
    <>
      <CabecalhoLista
        titulo="Clientes" total={total} carregando={pendente}
        busca={<BuscaUrl lista="clientes" placeholder="Pesquisar clientes" rotulo="Pesquisar por nome, fantasia ou CPF/CNPJ" />}
        filtros={<BotaoFiltros tela="clientes" filtros={filtros} navegar={navegar} />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} />}
        novo={podeCriar ? <BotaoNovo rotulo="Novo cliente" href="/clientes/novo" dados={{ "data-novo-cliente": "" }} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />
      {podeCriar && <GavetaImportacao entidade="clientes" aberto={importando} onFechar={() => setImportando(false)} />}
      {podeCriar && <GavetaImportacao entidade="clientes" pelaNota aberto={importandoNota} onFechar={() => setImportandoNota(false)} />}
      <MapaClientes aberto={mapaAberto} onFechar={() => setMapaAberto(false)} consulta={sp.toString()} />
    </>
  );
}

/** A janela do Mapa: os locais (com coordenada) dos clientes que a lista mostra agora, com os mesmos filtros */
function MapaClientes({ aberto, onFechar, consulta }: { aberto: boolean; onFechar: () => void; consulta: string }) {
  const [dados, setDados] = useState<MapaDeClientes | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setDados(null); setErro(false);
    fetch(`/api/clientes/mapa?${consulta}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j: MapaDeClientes) => { if (vivo) setDados(j); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [aberto, consulta]);
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Mapa dos clientes" tamanho="xl">
      <div className="space-y-2" data-janela-mapa-clientes>
        {erro && <p className="text-sm text-perigo-texto">Não foi possível carregar o mapa. Tente de novo.</p>}
        {!erro && !dados && <p className="text-sm text-ink-muted">Carregando os locais…</p>}
        {dados && (
          <>
            <p className="text-xs text-ink-muted" data-resumo-mapa>
              {dados.pontos.length === 1 ? "1 local" : `${dados.pontos.length} locais`} no mapa
              {dados.semCoordenada > 0 && ` · ${dados.semCoordenada === 1 ? "1 cliente sem" : `${dados.semCoordenada} clientes sem`} local com coordenada (fora do mapa)`}
            </p>
            <div className="h-[60vh] rounded-lg overflow-hidden border border-surface-border">
              <MapaClientesLeaflet pontos={dados.pontos} />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

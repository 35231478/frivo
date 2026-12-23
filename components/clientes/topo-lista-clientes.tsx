"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { FileCode, FileUp, Map as IconeMapa, Sheet } from "lucide-react";
import { LABELS_SEGMENTO } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { useLeituraUrl, type MontarFiltros } from "@/components/listagem/painel-filtros";
import { ABAS_PERFIL, hrefNovoCadastro, type AbaPerfil } from "@/lib/clientes/perfis";
import { cn } from "@/lib/utils";
import { BuscaUrl, useListaUrl } from "@/components/listagem/lista-url";
import { GavetaImportacao } from "@/components/importacao/importar-planilha";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { PERMISSOES_EXPORTACAO } from "@/lib/importacao/entidades";
import type { MapaDeClientes } from "@/lib/clientes/mapa";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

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
export function TopoListaClientes({ podeCriar, etiquetas = [], total, aba = "clientes", abas = [], podeNovoCadastro = podeCriar }: {
  podeCriar: boolean; etiquetas?: string[]; total: number;
  /** Tela única (22/12): a aba aberta e as que a pessoa vê, com a contagem de cada uma */
  aba?: AbaPerfil; abas?: { id: AbaPerfil; n: number }[];
  /** "Novo cadastro" aparece para quem cria cliente ou grava fornecedor */
  podeNovoCadastro?: boolean;
}) {
  const { navegar, limpar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const { pode } = usePermissoes();
  const [mapaAberto, setMapaAberto] = useState(false);
  const [importando, setImportando] = useState(false);
  const [importandoNota, setImportandoNota] = useState(false);
  const podeExportar = (PERMISSOES_EXPORTACAO.clientes ?? [["clientes", "visualizar"]]).some(([m, a]) => pode(m, a));

  const montarFiltros: MontarFiltros = ({ get, navegar }) => {
    const opcao = (param: string, valor: string, rotulo: string) => (
      <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
        <input type="checkbox" className="accent-primary-600" checked={get(param) === valor} onChange={(e) => navegar({ [param]: e.target.checked ? valor : null })} />
        {rotulo}
      </label>
    );
    const segmento = get("segmento");
    const etiqueta = get("etiqueta");
    return [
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
        etiqueta: () => (get("inadimplentes") === "1" ? "Só inadimplentes" : ROTULO_STATUS_FINANCEIRO[get("status")] ?? "Situação financeira"),
        render: () => opcao("inadimplentes", "1", "Só inadimplentes (parcela vencida em aberto)"),
      },
      { id: "inativos", label: "Inativos", params: ["inativos"], etiqueta: () => "Inativos", render: () => opcao("inativos", "1", "Mostrar só os inativos") },
    ];
  };
  const filtros = montarFiltros(useLeituraUrl(navegar));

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
        titulo="Clientes e fornecedores" total={total} carregando={pendente}
        busca={<BuscaUrl lista="clientes" placeholder="Pesquisar cadastros" rotulo="Pesquisar por nome, fantasia ou CPF/CNPJ" />}
        maisFiltros={<MaisFiltros filtros={montarFiltros} navegar={navegar} />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} />}
        novo={podeNovoCadastro ? <BotaoNovo rotulo="Novo cadastro" href={hrefNovoCadastro(aba)} dados={{ "data-novo-cliente": "" }} /> : null}
      />
      {abas.length > 1 && <AbasPerfil aba={aba} abas={abas} onTrocar={(id) => navegar({ perfil: id === "clientes" ? null : id, pagina: null })} />}
      <FiltrosAplicados unicoAVista filtros={filtros} navegar={navegar} onLimpar={limpar} />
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
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setDados(null); setErro(false);
    fetch(`/api/clientes/mapa?${consulta}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j: MapaDeClientes) => { if (vivo) setDados(j); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [aberto, consulta, tentativa]);
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Mapa dos clientes" tamanho="xl">
      <div className="space-y-2" data-janela-mapa-clientes>
        {erro && <ErroAoCarregar oque="o mapa" onTentar={() => setTentativa((n) => n + 1)} />}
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

/** Todos, Clientes e Fornecedores, com a contagem de cada um (como as abas do Conta Azul) */
function AbasPerfil({ aba, abas, onTrocar }: { aba: AbaPerfil; abas: { id: AbaPerfil; n: number }[]; onTrocar: (id: AbaPerfil) => void }) {
  return (
    <div role="tablist" aria-label="Perfil" className="flex border-b border-surface-border overflow-x-auto" data-abas-perfil>
      {abas.map((a) => {
        const ativa = a.id === aba;
        return (
          <button key={a.id} type="button" role="tab" aria-selected={ativa} onClick={() => !ativa && onTrocar(a.id)} data-aba-perfil={a.id}
            className={cn("flex-1 sm:flex-none min-h-[44px] px-4 sm:px-6 border-b-2 -mb-px text-sm font-medium whitespace-nowrap transition-colors",
              ativa ? "border-acento text-acento" : "border-transparent text-ink-muted hover:text-ink")}>
            {ABAS_PERFIL[a.id]} <span className={cn("ml-1 tabular-nums text-xs", ativa ? "text-acento" : "text-ink-subtle")} data-contagem-aba>{a.n.toLocaleString("pt-BR")}</span>
          </button>
        );
      })}
    </div>
  );
}

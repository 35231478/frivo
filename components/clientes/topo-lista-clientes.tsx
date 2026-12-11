"use client";

import { useEffect, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Map as IconeMapa, Plus, RefreshCw, Sheet } from "lucide-react";
import { cn, LABELS_SEGMENTO } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { GavetaFiltros } from "@/components/listagem/gaveta-filtros";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { useListaUrl } from "@/components/listagem/lista-url";
import { ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { PERMISSOES_EXPORTACAO } from "@/lib/importacao/entidades";
import type { MapaDeClientes } from "@/lib/clientes/mapa";

const MapaClientesLeaflet = dynamic(() => import("@/components/clientes/mapa-clientes-leaflet").then((m) => m.MapaClientesLeaflet), {
  ssr: false, loading: () => <p className="p-6 text-sm text-ink-muted">Carregando o mapa…</p>,
});

export const BOTAO_TOPO = "inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-primary-200 text-primary-700 hover:bg-primary-50 disabled:opacity-60";

/** Os filtros da lista de clientes, na gaveta "Filtros" (como no Field). Os parâmetros são os de sempre (links antigos valem). */
export const PARAMS_FILTROS_CLIENTES = ["segmento", "etiqueta", "inadimplentes", "inativos"] as const;

const AVISO = "A lista mostra os clientes ativos. Os arquivados voltam pelo filtro Arquivados.";

/**
 * O alto da lista de clientes como no Field: Importar, Exportar Excel, Mapa, Colunas, Filtrar, Atualizar e Novo cliente.
 * "Customizados" do Field não tem par no Frivo (não há cadastro de campos customizados): fica escrito em
 * docs/os-field/cliques-cadastros.md.
 */
export function TopoListaClientes({ podeCriar, etiquetas = [] }: { podeCriar: boolean; etiquetas?: string[] }) {
  const { navegar } = useListaUrl();
  const router = useRouter();
  const sp = useSearchParams();
  const { pode } = usePermissoes();
  const [pendente, startTransition] = useTransition();
  const [mapaAberto, setMapaAberto] = useState(false);
  const podeExportar = (PERMISSOES_EXPORTACAO.clientes ?? [["clientes", "visualizar"]]).some(([m, a]) => pode(m, a));

  const opcao = (param: string, valor: string, rotulo: string) => (
    <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
      <input type="checkbox" className="accent-primary-600" checked={sp.get(param) === valor} onChange={(e) => navegar({ [param]: e.target.checked ? valor : null })} />
      {rotulo}
    </label>
  );
  const filtros: FiltroDef[] = [
    {
      id: "segmento", label: "Segmento", params: ["segmento"],
      render: () => (
        <select value={sp.get("segmento") ?? ""} onChange={(e) => navegar({ segmento: e.target.value || null })} aria-label="Segmento"
          className="w-full h-9 rounded-lg border border-surface-border bg-white px-2 text-sm">
          <option value="">Todos os segmentos</option>
          {Object.entries(LABELS_SEGMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ),
    },
    // Etiquetas do cliente (Geral › Adicionar etiquetas): as que a empresa usa; sem nenhuma, o filtro não aparece
    ...(etiquetas.length || sp.get("etiqueta") ? [{
      id: "etiqueta", label: "Etiqueta", params: ["etiqueta"],
      render: () => (
        <select value={sp.get("etiqueta") ?? ""} onChange={(e) => navegar({ etiqueta: e.target.value || null })} aria-label="Etiqueta" data-filtro-etiqueta
          className="w-full h-9 rounded-lg border border-surface-border bg-white px-2 text-sm">
          <option value="">Todas as etiquetas</option>
          {[...new Set([...etiquetas, ...(sp.get("etiqueta") ? [sp.get("etiqueta")!] : [])])].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      ),
    } satisfies FiltroDef] : []),
    { id: "inadimplentes", label: "Situação financeira", params: ["inadimplentes"], render: () => opcao("inadimplentes", "1", "Só inadimplentes (parcela vencida em aberto)") },
    { id: "inativos", label: "Arquivados", params: ["inativos"], render: () => opcao("inativos", "1", "Mostrar só os arquivados") },
  ];

  return (
    <div className="flex items-center gap-2 flex-wrap justify-end" data-topo-lista-clientes>
      {podeCriar && <ImportarPlanilha entidade="clientes" onConcluido={() => router.refresh()} className="h-9 py-0" rotulo="Importar" />}
      {podeExportar && (
        <a href="/api/importacao/clientes/exportar" download className={BOTAO_TOPO} data-exportar-clientes
          title="Baixar a planilha com todos os clientes (o mesmo formato da importação: editar e subir de novo atualiza)">
          <Sheet className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Exportar para o Excel</span>
        </a>
      )}
      <button type="button" className={BOTAO_TOPO} onClick={() => setMapaAberto(true)} data-mapa-clientes title="Ver no mapa os locais dos clientes da lista">
        <IconeMapa className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Mapa</span>
      </button>
      <span id="colunas-clientes" className="hidden md:inline-flex" data-slot-colunas />
      <GavetaFiltros tela="clientes" filtros={filtros} navegar={navegar} aviso={AVISO} paramsExtras={["busca"]} />
      <button type="button" className={BOTAO_TOPO} onClick={() => startTransition(() => router.refresh())} disabled={pendente} data-atualizar-lista
        aria-label="Atualizar a lista" title={pendente ? "Atualizando…" : "Carregar de novo os clientes"}>
        <RefreshCw className={cn("w-4 h-4", pendente && "animate-spin")} aria-hidden /> <span className="hidden sm:inline">Atualizar</span>
      </button>
      {podeCriar && (
        <Link href="/clientes/novo" data-novo-cliente className="btn-primary shrink-0 h-9 py-0">
          <Plus className="w-4 h-4" aria-hidden /> Novo cliente
        </Link>
      )}
      <MapaClientes aberto={mapaAberto} onFechar={() => setMapaAberto(false)} consulta={sp.toString()} />
    </div>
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

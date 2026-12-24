"use client";

import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BadgeCheck, Settings, UserCheck } from "lucide-react";
import { FiltroCanceladosUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, BotoesTopo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BuscaUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { URL_MESA_RT } from "@/lib/pmoc-mesa-rt";
import { PmocConfigModal } from "@/components/pmoc/pmoc-config-botao";
import { TrocarRt } from "@/components/pmoc/trocar-rt";
import { etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

/**
 * O ALTO DO PMOC (o cabeçalho padrão das listas): título com o ⓘ, total e busca numa linha; à direita Filtros (Status,
 * Só com OS atrasadas, Sem renovação publicada e Inativos, com etiquetas), Mais ações (Configurações do PMOC, para quem edita) e o primário
 * Novo PMOC (para quem cria).
 */
export function TopoListaPmoc({ total, ajuda, podeCriar, podeEditar, status }: {
  total: number; ajuda?: ReactNode; podeCriar: boolean; podeEditar: boolean;
  /** As opções do Status (os do plano e o "Vencendo em até N dias" da empresa) */
  status: { value: string; label: string }[];
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const [configurando, setConfigurando] = useState(false);
  const [trocandoRt, setTrocandoRt] = useState(false);
  const router = useRouter();
  const filtros: FiltroDef[] = [
    {
      id: "status", label: "Situação", params: ["status"], etiqueta: () => etiquetaDeOpcao("Situação", sp.get("status"), status),
      render: () => <FiltroSelectUrl param="status" vazio="Todas as situações" rotulo="Situação" className="w-full" opcoes={status} />,
    },
    { id: "atrasadas", label: "OS atrasadas", params: ["atrasadas"], etiqueta: () => "Só com OS atrasadas", render: () => <FiltroCanceladosUrl navegar={navegar} param="atrasadas" rotulo="Só com OS atrasadas" /> },
    { id: "semRenovacao", label: "Renovação", params: ["semRenovacao"], etiqueta: () => "Sem renovação publicada", render: () => <FiltroCanceladosUrl navegar={navegar} param="semRenovacao" rotulo="Sem renovação publicada" /> },
    { id: "inativos", label: "Inativos", params: ["inativos"], etiqueta: () => "Com os inativos", render: () => <FiltroCanceladosUrl navegar={navegar} param="inativos" rotulo="Mostrar inativos" /> },
  ];
  const mesaRt: AcaoLista = { id: "mesa-rt", rotulo: "Aprovações do RT", icone: BadgeCheck, href: URL_MESA_RT, dados: { "data-mesa-rt-link": "" } };
  return (
    <>
      <CabecalhoLista
        titulo="PMOC" ajuda={ajuda} total={total} carregando={pendente}
        busca={<BuscaUrl lista="pmoc" placeholder="Pesquisar PMOC" rotulo="Pesquisar por nome, cliente ou local" />}
        filtros={<><BotoesTopo botoes={[mesaRt]} /><BotaoFiltros tela="pmoc" filtros={filtros} navegar={navegar} /></>}
        maisAcoes={<MaisAcoes soCelular={[mesaRt]} acoes={podeEditar ? [{ id: "trocar-rt", rotulo: "Trocar o responsável técnico", icone: UserCheck, onClick: () => setTrocandoRt(true), dados: { "data-abrir-troca-rt": "" } }, { id: "config", rotulo: "Configurações do PMOC", icone: Settings, onClick: () => setConfigurando(true), dados: { "data-config-pmoc": "" } }] : []} />}
        novo={podeCriar ? <BotaoNovo rotulo="Novo PMOC" href="/pmoc/novo" dados={{ "data-novo-pmoc": "" }} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
      {podeEditar && <PmocConfigModal aberto={configurando} onFechar={() => setConfigurando(false)} />}
      {trocandoRt && <TrocarRt onFechar={() => setTrocandoRt(false)} aoTrocar={() => router.refresh()} />}
    </>
  );
}

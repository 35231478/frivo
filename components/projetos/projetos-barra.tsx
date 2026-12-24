"use client";

import { useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, ContadoresLista, FiltrosAplicados, type EtiquetaFiltro } from "@/components/listagem/filtros-lista";
import { BuscaUrl, FiltroCheckUrl, FiltroDataUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import type { Opcao } from "@/components/listagem/listagem-ui";
import { ProjetoGaveta } from "@/components/projetos/projeto-gaveta";
import { useSearchParams } from "next/navigation";
import { formatarDiaCivil } from "@/lib/os/prazos";
import { etiquetaDeOpcao, etiquetaDeCadastro } from "@/lib/listagem/etiqueta-filtro";
import { opcaoDoFiltro } from "@/lib/listagem/ativo-ou-escolhido";

/** Os filtros rápidos da lista de Obras: contadores na barra da tabela; ligados, também etiqueta com X */
const RAPIDOS = [
  { param: "atrasadas", valor: "1", rotulo: "Atrasadas", icone: Clock, cor: "text-atrasado" },
  { param: "alerta", valor: "1", rotulo: "Com alerta", icone: AlertTriangle, cor: "text-atencao-texto" },
] as const;

const MEDICOES: Opcao[] = [{ value: "emitir", label: "A emitir" }, { value: "aguardando", label: "Aguardando aprovação" }];

/**
 * O ALTO DA LISTA DE OBRAS (o cabeçalho padrão das listas): título, total e busca numa linha; à direita Filtros e Nova
 * obra. Os filtros aplicados viram etiquetas logo abaixo. Os parâmetros da URL são os de sempre
 * (lib/projetos/regras › lerFiltrosProjetos).
 */
export function TopoListaObras({ total, podeCriar, usuarios, situacoes }: {
  total: number; podeCriar: boolean; usuarios: { id: string; nome: string; ativo: boolean }[]; situacoes: Opcao[];
}) {
  const { navegar, limpar } = useListaUrl();
  const sp = useSearchParams();
  const [novaAberta, setNovaAberta] = useState(false);
  const responsaveis = usuarios.map((u) => opcaoDoFiltro(u.id, u.nome, u.ativo));
  const filtros = filtrosObras({ get: (k) => sp.get(k) ?? "", situacoes, responsaveis });
  const extras: EtiquetaFiltro[] = RAPIDOS.filter((r) => sp.get(r.param) === r.valor)
    .map((r) => ({ id: r.param, texto: r.rotulo, remover: () => navegar({ [r.param]: null }) }));
  return (
    <>
      <CabecalhoLista
        titulo="Obras" total={total}
        busca={<BuscaUrl lista="projetos" placeholder="Pesquisar obras" rotulo="Pesquisar obras" />}
        filtros={<BotaoFiltros tela="projetos" filtros={filtros} navegar={navegar} paramsExtras={RAPIDOS.map((r) => r.param)} />}
        novo={podeCriar ? <BotaoNovo rotulo="Nova obra" onClick={() => setNovaAberta(true)} dados={{ "data-novo-projeto": "" }} /> : null}
      />
      {podeCriar && <ProjetoGaveta aberto={novaAberta} onFechar={() => setNovaAberta(false)} usuarios={usuarios.filter((u) => u.ativo)} />}
      <FiltrosAplicados filtros={filtros} navegar={navegar} extras={extras} onLimpar={limpar} />
    </>
  );
}

/** Os contadores da faixa de cima da lista (Atrasadas, Com alerta): só com contagem, ou ligados */
export function ContadoresObras({ atrasadas, comAlerta }: { atrasadas: number; comAlerta: number }) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const quantidade: Record<string, number> = { atrasadas, alerta: comAlerta };
  return (
    <ContadoresLista
      contadores={RAPIDOS.map((r) => {
        const ligado = sp.get(r.param) === r.valor;
        return { id: r.param, rotulo: r.rotulo, valor: quantidade[r.param], icone: r.icone, cor: r.cor, ativo: ligado, onClick: () => navegar({ [r.param]: ligado ? null : r.valor }) };
      })}
    />
  );
}

function filtrosObras({ get, situacoes, responsaveis }: { get: (k: string) => string; situacoes: Opcao[]; responsaveis: Opcao[] }): FiltroDef[] {
  return [
    {
      id: "situacao", label: "Situação", params: ["situacao"], etiqueta: () => etiquetaDeOpcao("Situação", get("situacao"), situacoes),
      render: () => <FiltroSelectUrl param="situacao" vazio="Todas as situações" opcoes={situacoes} rotulo="Situação" className="w-full" />,
    },
    {
      id: "responsavel", label: "Responsável", params: ["responsavel"], etiqueta: () => etiquetaDeCadastro("Responsável", get("responsavel"), responsaveis),
      render: () => <FiltroSelectUrl param="responsavel" vazio="Todos os responsáveis" opcoes={responsaveis} rotulo="Responsável" className="w-full" />,
    },
    {
      id: "periodo", label: "Período", params: ["de", "ate"],
      etiqueta: () => `Período: ${[get("de") && `de ${formatarDiaCivil(get("de"))}`, get("ate") && `até ${formatarDiaCivil(get("ate"))}`].filter(Boolean).join(" ")}`,
      render: () => (
        <div className="flex items-center gap-1.5" data-filtro-periodo>
          <FiltroDataUrl param="de" titulo="Período: de" />
          <span className="text-xs text-ink-muted">a</span>
          <FiltroDataUrl param="ate" titulo="Período: até" />
        </div>
      ),
    },
    {
      id: "medicao", label: "Medição", params: ["medicao"], etiqueta: () => etiquetaDeOpcao("Medição", get("medicao"), MEDICOES),
      render: () => <FiltroSelectUrl param="medicao" vazio="Todas as medições" rotulo="Medição" className="w-full" opcoes={MEDICOES} />,
    },
    {
      id: "inativos", label: "Inativos", params: ["inativos"], etiqueta: () => "Com as inativas",
      render: () => <FiltroCheckUrl param="inativos" rotulo="Mostrar inativos" />,
    },
  ];
}

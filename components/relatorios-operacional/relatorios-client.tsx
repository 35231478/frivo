"use client";

import { useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FileSpreadsheet, FileText, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { paramsDe } from "@/lib/listagem";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { ConteudoUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { AbasLink } from "@/components/ui/tabs";
import { Dica } from "@/components/ui/dica";
import { ABAS, hrefAba, hrefExportar, type AbaRelatorio } from "@/lib/relatorios-operacional/abas";
import type { PainelFormularios, PainelPontuacao } from "@/lib/relatorios-operacional/formularios-server";
import type { PainelMapa } from "@/lib/relatorios-operacional/mapa-server";
import type { OpcoesRelatorio } from "@/lib/relatorios-operacional/opcoes-server";
import type { ListaDoNumero, PainelAtividades, PainelAvaliacoes, PainelColaboradores } from "@/lib/relatorios-operacional/servidor";
import { AbaAtividades } from "./aba-atividades";
import { AbaAvaliacoes } from "./aba-avaliacoes";
import { AbaColaboradores } from "./aba-colaboradores";
import { AbaFormularios } from "./aba-formularios";
import { AbaMapa } from "./aba-mapa";
import { AbaPontuacao } from "./aba-pontuacao";
import { ListaNumero } from "./lista-numero";

export type ConteudoRelatorio =
  | { tipo: "atividades"; painel: PainelAtividades }
  | { tipo: "avaliacoes"; painel: PainelAvaliacoes }
  | { tipo: "colaboradores"; painel: PainelColaboradores }
  | { tipo: "formularios"; painel: PainelFormularios }
  | { tipo: "pontuacao"; painel: PainelPontuacao }
  | { tipo: "mapa"; painel: PainelMapa }
  | { tipo: "lista"; titulo: string; lista: ListaDoNumero; porPagina: number };

/** O Cumprimento de prazos, na tela dele até virar a aba Prazos */
export const HREF_PRAZOS = "/ordens/cumprimento?voltar=operacional";

const BOTAO = "inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt disabled:opacity-60";

export function RelatoriosClient({ aba, periodo, opcoes, conteudo, podeExportar, abreOs, soDele }: {
  aba: AbaRelatorio; periodo: PeriodoTela; opcoes: OpcoesRelatorio; conteudo: ConteudoRelatorio; podeExportar: boolean;
  /** OS › Visualizar: as linhas abrem a OS */
  abreOs: boolean;
  /** O técnico, que vê só o que é dele: sem o filtro Colaborador */
  soDele: boolean;
}) {
  const { navegar } = useListaUrl();
  const router = useRouter();
  const [atualizando, iniciar] = useTransition();
  const sp = paramsDe(new URLSearchParams(useSearchParams().toString()));
  const rotulo = (ops: { value: string; label: string }[], v: unknown) => ops.find((o) => o.value === v)?.label ?? String(v ?? "");
  // Outro período com a lista de um dia aberta: o dia deixaria a lista vazia, então ele sai
  const trocarPeriodo = (m: Record<string, string | null>) => navegar({ ...m, em: null });

  const filtro = (id: string, label: string, vazio: string, ops: { value: string; label: string }[]): FiltroDef => ({
    id, label, params: [id], etiqueta: () => `${label}: ${rotulo(ops, sp[id])}`, render: () => <FiltroSelectUrl param={id} vazio={vazio} opcoes={ops} rotulo={label} />,
  });
  const filtros: FiltroDef[] = [
    filtro("clienteId", "Cliente", "Todos os clientes", opcoes.clientes),
    ...(soDele ? [] : [filtro("tecnicoId", "Colaborador", "Todos os colaboradores", opcoes.colaboradores)]),
    filtro("tipoOsId", "Tipo de OS", "Todos os tipos", opcoes.tipos),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-cabecalho-lista>
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="page-title truncate">Relatórios</h1>
          <Dica texto="Os números da operação no período. Cada número abre a lista que o formou, com os mesmos filtros." rotulo="Relatórios" lado="direita" />
        </div>
        <div className="ml-auto flex items-center gap-2">
          {podeExportar && (
            <>
              <a href={hrefExportar(aba, sp, "pdf")} target="_blank" rel="noopener" className={BOTAO} aria-label="Exportar PDF" title="Exportar PDF" data-exportar="pdf"><FileText className="w-4 h-4" aria-hidden /><span className="hidden md:inline">Exportar PDF</span></a>
              <a href={hrefExportar(aba, sp, "xlsx")} download className={BOTAO} aria-label="Exportar para o Excel" title="Exportar para o Excel" data-exportar="xlsx"><FileSpreadsheet className="w-4 h-4" aria-hidden /><span className="hidden md:inline">Exportar para o Excel</span></a>
            </>
          )}
          <button type="button" onClick={() => iniciar(() => router.refresh())} disabled={atualizando} className={BOTAO} aria-label="Atualizar" title="Atualizar" data-atualizar>
            <RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} aria-hidden /><span className="hidden md:inline">Atualizar</span>
          </button>
        </div>
      </div>
      <AbasLink rotulo="Relatórios" active={aba} tabs={[...ABAS.map((a) => ({ id: a.id, label: a.label, href: hrefAba(a.id, sp) })), { id: "prazos", label: "Prazos", href: HREF_PRAZOS }]} />
      <div className="flex flex-wrap items-end gap-2" data-barra-periodo>
        <BarraPeriodo periodo={periodo} navegar={trocarPeriodo} permitirTodos seteDias className="flex-1 sm:flex-none" />
        <BotaoFiltros tela="relatorios-operacional" filtros={filtros} navegar={navegar} />
      </div>
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
      <ConteudoUrl className={cn(atualizando && "opacity-60")}>
        {conteudo.tipo === "lista" ? <ListaNumero aba={aba} sp={sp} titulo={conteudo.titulo} lista={conteudo.lista} porPagina={conteudo.porPagina} abreOs={abreOs} />
          : conteudo.tipo === "atividades" ? <AbaAtividades painel={conteudo.painel} sp={sp} />
            : conteudo.tipo === "avaliacoes" ? <AbaAvaliacoes painel={conteudo.painel} sp={sp} abreOs={abreOs} />
              : conteudo.tipo === "colaboradores" ? <AbaColaboradores painel={conteudo.painel} sp={sp} />
                : conteudo.tipo === "formularios" ? <AbaFormularios painel={conteudo.painel} sp={sp} abreOs={abreOs} />
                  : conteudo.tipo === "pontuacao" ? <AbaPontuacao painel={conteudo.painel} sp={sp} />
                    : <AbaMapa painel={conteudo.painel} sp={sp} />}
      </ConteudoUrl>
    </div>
  );
}

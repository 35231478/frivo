"use client";

import { useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FileSpreadsheet, FileText, RefreshCw, Timer } from "lucide-react";
import { cn, LABELS_STATUS_ORCAMENTO } from "@/lib/utils";
import { paramsDe } from "@/lib/listagem";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { FiltroEscolhas } from "@/components/listagem/filtro-escolhas";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { SelectFiltro } from "@/components/listagem/listagem-ui";
import { ConteudoUrl, useListaUrl } from "@/components/listagem/lista-url";
import { CabecalhoRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { AbasLink } from "@/components/ui/tabs";
import { Dica } from "@/components/ui/dica";
import { ABAS, filtrosDaAba, hrefAba, hrefExportar, type AbaRelatorio, type ListaRelatorio, type ParamFiltro, SITUACOES_RESPONDIDAS } from "@/lib/relatorios-operacional/abas";
import type { PainelClimatizacao } from "@/lib/relatorios-operacional/climatizacao-server";
import type { PainelDespesasNaTela } from "@/lib/relatorios-operacional/despesas-server";
import type { PainelFormularios, PainelPontuacao } from "@/lib/relatorios-operacional/formularios-server";
import type { PainelMapa } from "@/lib/relatorios-operacional/mapa-server";
import type { PainelOrcamentos } from "@/lib/relatorios-operacional/orcamentos-server";
import type { PainelOrdens } from "@/lib/relatorios-operacional/ordens-server";
import type { OpcoesRelatorio } from "@/lib/relatorios-operacional/opcoes-server";
import type { ListaDoNumero, PainelAtividades, PainelAvaliacoes, PainelColaboradores } from "@/lib/relatorios-operacional/servidor";
import type { PainelVeiculos } from "@/lib/relatorios-operacional/veiculos-server";
import { AbaAtividades } from "./aba-atividades";
import { AbaAvaliacoes } from "./aba-avaliacoes";
import { AbaClimatizacao } from "./aba-climatizacao";
import { AbaColaboradores } from "./aba-colaboradores";
import { AbaDespesas } from "./aba-despesas";
import { AbaFormularios } from "./aba-formularios";
import { AbaMapa } from "./aba-mapa";
import { AbaOrcamentos } from "./aba-orcamentos";
import { AbaOrdens } from "./aba-ordens";
import { AbaPontuacao } from "./aba-pontuacao";
import { AbaPrazos, type PainelPrazosNaTela } from "./aba-prazos";
import { AbaVeiculos } from "./aba-veiculos";
import { BotaoEscolhas, textoDasEscolhas, useEscolhas, type FiltroAVista } from "./filtros-a-vista";
import { ListaNumero } from "./lista-numero";

export type ConteudoRelatorio =
  | { tipo: "atividades"; painel: PainelAtividades }
  | { tipo: "avaliacoes"; painel: PainelAvaliacoes }
  | { tipo: "colaboradores"; painel: PainelColaboradores }
  | { tipo: "formularios"; painel: PainelFormularios }
  | { tipo: "pontuacao"; painel: PainelPontuacao }
  | { tipo: "mapa"; painel: PainelMapa }
  | { tipo: "orcamentos"; painel: PainelOrcamentos }
  | { tipo: "ordens"; painel: PainelOrdens }
  | { tipo: "prazos"; painel: PainelPrazosNaTela; porPagina: number }
  | { tipo: "veiculos"; painel: PainelVeiculos }
  | { tipo: "despesas"; painel: PainelDespesasNaTela }
  | { tipo: "climatizacao"; painel: PainelClimatizacao }
  | { tipo: "lista"; qual: ListaRelatorio; titulo: string; lista: ListaDoNumero; porPagina: number };

/** O que a data do período é em cada aba, quando não é a da atividade */
const DICA_PERIODO: Partial<Record<AbaRelatorio, string>> = {
  orcamentos: "Pelo dia da aprovação ou da recusa do orçamento.",
  prazos: "Pela abertura do chamado; sem chamado, pela criação da OS.",
  veiculos: "Pelo dia em que o veículo foi usado.",
  despesas: "Pelo dia da despesa. Em orçamentos, pelo dia da aprovação.",
  climatizacao: "PMOC: o mês em que o período termina ou, acima de 31 dias, todos os meses dele. Retornos: a abertura da OS.",
};

const BOTAO = "inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt disabled:opacity-60";

export function RelatoriosClient({ aba, abas, periodo, opcoes, conteudo, podeExportar, abreOs, soDele, soPrazos = false }: {
  aba: AbaRelatorio;
  /** As abas de quem vê (lib/relatorios-operacional/acesso) */
  abas: AbaRelatorio[];
  periodo: PeriodoTela; opcoes: OpcoesRelatorio; conteudo: ConteudoRelatorio; podeExportar: boolean;
  /** OS › Visualizar: as linhas abrem a OS */
  abreOs: boolean;
  /** O técnico, que vê só o que é dele: sem o filtro Colaborador */
  soDele: boolean;
  /** Aberto pela página Relatórios do Financeiro: só o Cumprimento de prazos, com o topo dos relatórios e sem as outras abas */
  soPrazos?: boolean;
}) {
  const { navegar, pendente } = useListaUrl();
  const router = useRouter();
  const [atualizando, iniciar] = useTransition();
  const sp = paramsDe(new URLSearchParams(useSearchParams().toString()));
  // Outro período com a lista de um dia aberta: o dia deixaria a lista vazia, então ele sai
  const trocarPeriodo = (m: Record<string, string | null>) => navegar({ ...m, em: null });

  const FILTROS: Record<ParamFiltro, Omit<FiltroAVista, "id">> = {
    clienteId: { label: "Cliente", vazio: "Todos os clientes", opcoes: opcoes.clientes },
    unidadeId: { label: "Localização", vazio: "Todas as localizações", opcoes: opcoes.locais },
    tecnicoId: { label: "Colaboradores", vazio: "Todos", opcoes: opcoes.colaboradores, varias: true },
    tipoOsId: { label: "Tipos de OS", vazio: "Todos", opcoes: opcoes.tipos, varias: true },
    vendedorId: { label: "Vendedor", vazio: "Todos os vendedores", opcoes: opcoes.vendedores },
    contratoId: { label: "Contrato", vazio: "Todos os contratos", opcoes: opcoes.contratos },
    veiculoId: { label: "Veículo", vazio: "Todos os veículos", opcoes: opcoes.veiculos },
    categoria: { label: "Tipo de despesa", vazio: "Todos os tipos", opcoes: opcoes.categorias },
    situacao: { label: "Situação", vazio: "Todas as situações", opcoes: SITUACOES_RESPONDIDAS.map((s) => ({ value: s, label: LABELS_STATUS_ORCAMENTO[s] })) },
  };
  // Quem só vê o que é dele não escolhe colaborador nem vendedor
  const escolhe: Partial<Record<ParamFiltro, boolean>> = { tecnicoId: !soDele, vendedorId: opcoes.vendedores.length > 0, veiculoId: !soDele };
  const aVista: FiltroAVista[] = filtrosDaAba(aba).filter((f) => escolhe[f] ?? true).map((id) => ({ id, ...FILTROS[id] }));
  const escolhas = useEscolhas((id) => String(sp[id] ?? ""), navegar, pendente), { valor } = escolhas;
  // A localização é do cliente: outro cliente a tira
  const escolher = (id: string, v: string | null) => escolhas.escolher({ [id]: v || null, ...(id === "clienteId" && { unidadeId: null }) });
  const seletor = (f: FiltroAVista, className: string) => <SelectFiltro valor={valor(f.id)} onChange={(v) => escolher(f.id, v)} vazio={f.vazio} opcoes={f.opcoes} rotulo={f.label} className={className} />;
  // Os mesmos filtros na gaveta: é ela no celular, e é nela que ficam os filtros salvos
  const filtros = aVista.map((f): FiltroDef => ({
    id: f.id, label: f.label, params: [f.id], etiqueta: () => `${f.label}: ${textoDasEscolhas(f.opcoes, valor(f.id))}`,
    render: () => (f.varias
      ? <FiltroEscolhas opcoes={f.opcoes} valor={valor(f.id)} onChange={(v) => escolher(f.id, v)} rotulo={f.label} />
      : seletor(f, "w-full max-w-none")),
  }));

  const botoes = (
    <>
      {podeExportar && (
        <>
          <a href={hrefExportar(aba, sp, "pdf")} target="_blank" rel="noopener" className={BOTAO} aria-label="Exportar PDF" title="Exportar PDF" data-exportar="pdf"><FileText className="w-4 h-4" aria-hidden /><span className="hidden md:inline">Exportar PDF</span></a>
          <a href={hrefExportar(aba, sp, "xlsx")} download className={BOTAO} aria-label="Exportar para o Excel" title="Exportar para o Excel" data-exportar="xlsx"><FileSpreadsheet className="w-4 h-4" aria-hidden /><span className="hidden md:inline">Exportar para o Excel</span></a>
        </>
      )}
      <button type="button" onClick={() => iniciar(() => router.refresh())} disabled={atualizando} className={BOTAO} aria-label="Atualizar" title="Atualizar" data-atualizar>
        <RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} aria-hidden /><span className="hidden md:inline">Atualizar</span>
      </button>
    </>
  );
  return (
    <div className="space-y-3">
      {soPrazos ? (
        <CabecalhoRelatorio id="cumprimento-prazos" semSalvar icone={<Timer className="w-5 h-5 text-ink-muted" />} titulo="Cumprimento de prazos" acoes={botoes} />
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-cabecalho-lista>
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="page-title truncate">Relatórios</h1>
            <Dica texto="Os números da operação no período. Cada número abre a lista que o formou, com os mesmos filtros." rotulo="Relatórios" lado="direita" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            {botoes}
          </div>
        </div>
      )}
      {!soPrazos && <AbasLink compacta rotulo="Relatórios" active={aba} tabs={ABAS.filter((a) => abas.includes(a.id)).map((a) => ({ id: a.id, label: a.label, href: hrefAba(a.id, sp) }))} />}
      <div className="flex flex-wrap items-end gap-2" data-barra-periodo>
        <BarraPeriodo periodo={periodo} navegar={trocarPeriodo} permitirTodos seteDias dica={DICA_PERIODO[aba]} className="flex-1 sm:flex-none" />
        {aVista.map((f) => (
          <div key={f.id} className="hidden md:flex flex-col gap-1 w-48" data-filtro-a-vista={f.id}>
            <span className="text-xs font-medium text-ink-muted">{f.label}</span>
            {f.varias ? <BotaoEscolhas filtro={f} valor={valor(f.id)} onChange={(v) => escolher(f.id, v)} />
              : seletor(f, "w-full h-9 max-lg:h-11")}
          </div>
        ))}
        <BotaoFiltros tela="relatorios-operacional" filtros={filtros} navegar={navegar} />
      </div>
      <FiltrosAplicados filtros={filtros} navegar={navegar} className="md:hidden" />
      <ConteudoUrl className={cn(atualizando && "opacity-60")}>
        {conteudo.tipo === "lista" ? <ListaNumero aba={aba} sp={sp} qual={conteudo.qual} titulo={conteudo.titulo} lista={conteudo.lista} porPagina={conteudo.porPagina} abreOs={abreOs} />
          : conteudo.tipo === "atividades" ? <AbaAtividades painel={conteudo.painel} sp={sp} periodo={periodo.rotulo} />
            : conteudo.tipo === "avaliacoes" ? <AbaAvaliacoes painel={conteudo.painel} sp={sp} abreOs={abreOs} />
              : conteudo.tipo === "colaboradores" ? <AbaColaboradores painel={conteudo.painel} sp={sp} />
                : conteudo.tipo === "formularios" ? <AbaFormularios painel={conteudo.painel} sp={sp} abreOs={abreOs} />
                  : conteudo.tipo === "pontuacao" ? <AbaPontuacao painel={conteudo.painel} sp={sp} />
                    : conteudo.tipo === "mapa" ? <AbaMapa painel={conteudo.painel} sp={sp} />
                      : conteudo.tipo === "orcamentos" ? <AbaOrcamentos painel={conteudo.painel} sp={sp} />
                        : conteudo.tipo === "ordens" ? <AbaOrdens painel={conteudo.painel} sp={sp} periodo={periodo.rotulo} />
                          : conteudo.tipo === "veiculos" ? <AbaVeiculos painel={conteudo.painel} sp={sp} />
                            : conteudo.tipo === "despesas" ? <AbaDespesas painel={conteudo.painel} sp={sp} />
                              : conteudo.tipo === "climatizacao" ? <AbaClimatizacao painel={conteudo.painel} sp={sp} />
                          : <AbaPrazos painel={conteudo.painel} sp={sp} abreOs={abreOs} podeExportar={podeExportar} porPagina={conteudo.porPagina} />}
      </ConteudoUrl>
    </div>
  );
}

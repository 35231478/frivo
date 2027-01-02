"use client";

import { ErroDosClientes, useOpcoesDeClientes } from "@/components/clientes/filtro-cliente";
import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { BarChart3, Check, FilePlus2, FileSpreadsheet, FileStack, Printer, Search, Wrench } from "lucide-react";
import { BuscaUrl, FiltroCheckUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { useEscolhasNaHora } from "@/components/listagem/use-endereco-na-hora";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, BotoesTopo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { FiltrosAplicados, type EtiquetaFiltro } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { JanelaModelos } from "@/components/orcamento/modelos-de-orcamento";
import { SeletorNegociacao } from "@/components/orcamento/seletor-negociacao";
import { ROTULO_CARD_ORCAMENTOS } from "@/components/orcamento/orcamentos-periodo";
import { FILTRO_AGUARDANDO_PEDIDO } from "@/lib/pedido-cliente/where";
import { URL_SITUACAO_ORCAMENTOS } from "@/lib/financeiro/situacao-orcamentos";
import { lerLista, type ParamChip } from "@/lib/orcamentos/filtros-chips";
import { FILTRO_RETORNO, ROTULO_RETORNOS } from "@/lib/orcamentos/retorno";
import { FILTRO_A_FATURAR, FILTRO_VENCENDO, lerSemResposta } from "@/lib/orcamentos/ciclo";
import { cn, LABELS_TIPO_ORCAMENTO } from "@/lib/utils";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { NAO_ENCONTRADO, etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

type Opcao = { value: string; label: string };

/** Um filtro de várias escolhas (os chips do Field, op04): Situações, Moeda, Cliente, Etiquetas do cliente, Marcadores do orçamento, Contratante, Criado por */
export interface ChipDef { param: ParamChip; rotulo: string; opcoes: Opcao[]; busca?: boolean; /** O filtro Cliente: a lista inteira vem quando o painel abre; aqui, só os escolhidos */ clientes?: boolean; /** O que dizer quando ainda não há opção */ vazio?: string }

/** Os parâmetros que não são do painel: o cartão de funil, o atalho Aguardando pedido e os links do sino e das pendências */
const PARAMS_ATALHOS = ["card", "pedido", "resposta", "validade", "semResposta", "retorno", "faturar"];

/** Quantas opções a lista desenha de uma vez */
const TETO_LISTA = 60;
const TIPOS_DE_ITEM: Opcao[] = [{ value: "SERVICO", label: "Com serviço" }, { value: "PRODUTO", label: "Com produto" }];

/** Como no Conta Azul: as duas vendas são os primeiros botões, e o formulário já abre no tipo de item */
const VENDA_DE_SERVICO: AcaoLista = { id: "venda-servico", rotulo: "Nova venda de serviço", icone: Wrench, href: "/orcamentos/novo?venda=avulsa&item=servico" };

const semAcento = (t: string) => t.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "");

/** As opções de um filtro de várias escolhas, em Mais filtros: marcar e desmarcar valem na hora */
function ListaMarcar({ def, valor, aoMudar }: { def: ChipDef; valor: string; aoMudar: (v: string | null) => void }) {
  const { marcados: escolhidos, alternar } = useEscolhasNaHora(valor, aoMudar);
  const [filtro, setFiltro] = useState("");
  const clientes = useOpcoesDeClientes(def.opcoes, !!def.clientes);
  const todas = def.clientes ? clientes.opcoes : def.opcoes;
  const semAcentos = useMemo(() => todas.map((o) => semAcento(o.label)), [todas]);
  const achadas = useMemo(() => {
    const t = semAcento(filtro.trim());
    return t ? todas.filter((_, i) => semAcentos[i].includes(t)) : todas;
  }, [todas, semAcentos, filtro]);
  // Cadastro de milhares: os marcados e os primeiros; a pesquisa acha o resto (o mesmo teto do seletor com busca)
  const opcoes = achadas.length > TETO_LISTA
    ? [...achadas.filter((o) => escolhidos.includes(o.value)), ...achadas.filter((o) => !escolhidos.includes(o.value))].slice(0, Math.max(TETO_LISTA, escolhidos.length))
    : achadas;
  return (
    <div className="space-y-1" data-lista-chip={def.param}>
      {def.busca && todas.length > 6 && (
        <label className="flex items-center gap-2 h-8 px-2 rounded-md border border-surface-border bg-white">
          <Search className="w-4 h-4 text-ink-muted" aria-hidden />
          <input type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Pesquisar…"
            aria-label={`Pesquisar ${def.rotulo.toLowerCase()}`} className="w-full text-sm outline-none bg-transparent" />
        </label>
      )}
      <div role="listbox" aria-multiselectable="true" aria-label={def.rotulo} className="max-h-48 overflow-y-auto">
        {opcoes.map((o) => {
          const marcado = escolhidos.includes(o.value);
          return (
            <button key={o.value} type="button" role="option" aria-selected={marcado} onClick={() => alternar(o.value)} data-opcao-chip={o.value}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm text-left text-ink hover:bg-surface-alt">
              <span className={cn("w-4 h-4 rounded border flex items-center justify-center shrink-0", marcado ? "bg-primary-500 border-primary-500 text-white" : "border-surface-border")}>
                {marcado && <Check className="w-3 h-3" aria-hidden />}
              </span>
              <span className="truncate">{o.label}</span>
            </button>
          );
        })}
        {achadas.length > opcoes.length && <p className="px-2 py-1.5 text-xs text-ink-subtle" data-chip-teto>e mais {achadas.length - opcoes.length}: pesquise para achar.</p>}
        {clientes.carregando && <p className="px-2 py-2 text-sm text-ink-muted" role="status" data-chip-carregando>Carregando…</p>}
        {clientes.erro && <ErroDosClientes tentar={clientes.tentar} />}
        {!opcoes.length && !clientes.carregando && !clientes.erro && (filtro.trim()
          ? <SemResultado compacto busca={filtro.trim()} rotulo="Limpar pesquisa" onLimpar={() => setFiltro("")} data-chip-vazio />
          : <PrimeiraVez compacto frase={def.vazio ?? "Nada para escolher."} data-chip-vazio />)}
      </div>
    </div>
  );
}

/**
 * O alto da lista de Orçamentos no cabeçalho padrão das listas: título, total, Imprimir, Mais ações, Nova venda
 * de produto, Nova venda de serviço e Novo orçamento. Embaixo, a linha dos filtros como no Conta Azul: Período, Pesquisar, Tipo de negociação e Mais filtros
 * (Tipo só com proposta de contrato). Depois, as etiquetas dos filtros aplicados, os atalhos inclusive (quadro do período,
 * Aguardando pedido, links do sino e das pendências). Os totais ficam nos quadros (QuadrosOrcamentos).
 */
export function TopoListaOrcamentos({ total, podeCriar, podeVender = podeCriar, chips, tipos, ajuda, diasVencendo = null, vistorias = false, periodo, atalhos, children }: {
  total: number; podeCriar: boolean; chips: ChipDef[];
  /** A venda já nasce aprovada: sem Orçamentos › Aprovar, a pessoa vê só Novo orçamento */
  podeVender?: boolean;
  /** Os tipos do filtro Tipo; vazio (empresa sem proposta de contrato) tira o filtro */
  tipos: Opcao[];
  /** O ⓘ ao lado do título (Dica) */
  ajuda?: ReactNode;
  /** ?validade=vencendo (painel de pendências): o prazo do aviso da empresa; null = sem o filtro */
  diasVencendo?: number | null;
  /** "Vistorias sem orçamento" ligado: a lista é de OS, então os filtros e a planilha dos orçamentos saem */
  vistorias?: boolean;
  /** O período escolhido, pela data do orçamento ou da venda (com as vistorias ele não vale) */
  periodo?: PeriodoTela;
  /** Os atalhos no fim da linha dos filtros (AtalhosOrcamentos) */
  atalhos?: ReactNode;
  /** A lista: fica no mesmo painel dos filtros, como no Conta Azul */
  children?: ReactNode;
}) {
  const [vendoModelos, setVendoModelos] = useState(false);
  const sp = useSearchParams();
  const { navegar, pendente } = useListaUrl();
  const exportar = `/api/orcamentos/exportar${sp.toString() ? `?${sp.toString()}` : ""}`;

  const filtros: FiltroDef[] = [
    ...chips.map((c): FiltroDef => ({
      id: c.param, label: c.rotulo, params: [c.param], largo: true,
      etiqueta: () => {
        // Os de busca são cadastros (a lista filtra mesmo sem achar); os outros, lista fixa: o que não existe é ignorado
        const nomes = lerLista(sp.get(c.param)).flatMap((v) => c.opcoes.find((o) => o.value === v)?.label ?? (c.busca ? NAO_ENCONTRADO : []));
        return nomes.length === 0 ? null : `${c.rotulo}: ${nomes.length === 1 ? nomes[0] : `${nomes.length} escolhidos`}`;
      },
      render: () => <ListaMarcar def={c} valor={sp.get(c.param) ?? ""} aoMudar={(v) => navegar({ [c.param]: v })} />,
    })),
    { id: "item", label: "Tipo de item", params: ["item"],
      etiqueta: () => etiquetaDeOpcao("Tipo de item", sp.get("item"), TIPOS_DE_ITEM),
      render: () => <FiltroSelectUrl param="item" vazio="Todos" opcoes={TIPOS_DE_ITEM} rotulo="Tipo de item" className="w-full" /> },
    // CO-21: sem proposta de contrato na empresa, não há o que escolher (fica só se já veio no endereço, para tirar)
    ...(tipos.length || sp.get("tipo") ? [{ id: "tipo", label: "Tipo", params: ["tipo"], etiqueta: () => etiquetaDeOpcao("Tipo", sp.get("tipo"), tipos.length ? tipos : LABELS_TIPO_ORCAMENTO),
      render: () => <FiltroSelectUrl param="tipo" vazio="Todos os tipos" opcoes={tipos} rotulo="Tipo" className="w-full" /> } satisfies FiltroDef] : []),
    { id: "inativos", label: "Cancelados", params: ["inativos"], etiqueta: () => "Com os cancelados", render: () => <FiltroCheckUrl param="inativos" rotulo="Mostrar cancelados" /> },
  ];
  const card = sp.get("card") ?? "";
  const extras: EtiquetaFiltro[] = [
    ...(card ? [{ id: "card", texto: ROTULO_CARD_ORCAMENTOS[card] ?? card, remover: () => navegar({ card: null }) }] : []),
    ...(sp.get("pedido") === FILTRO_AGUARDANDO_PEDIDO ? [{ id: "pedido", texto: "Aguardando pedido", remover: () => navegar({ pedido: null }) }] : []),
    ...(sp.get("resposta") === "nova" ? [{ id: "resposta", texto: "Respostas novas do cliente", remover: () => navegar({ resposta: null }) }] : []),
    ...(sp.get("validade") === FILTRO_VENCENDO ? [{ id: "vencendo", texto: diasVencendo != null ? `Vencem em até ${diasVencendo} dias` : "Vencendo", remover: () => navegar({ validade: null }) }] : []),
    ...(lerSemResposta(sp.get("semResposta")) ? [{ id: "sem-resposta", texto: `Sem resposta há ${sp.get("semResposta")} dias`, remover: () => navegar({ semResposta: null }) }] : []),
    ...(sp.get("retorno") === FILTRO_RETORNO ? [{ id: "retorno", texto: ROTULO_RETORNOS, remover: () => navegar({ retorno: null }) }] : []),
    ...(sp.get("faturar") === FILTRO_A_FATURAR ? [{ id: "faturar", texto: "A faturar", remover: () => navegar({ faturar: null }) }] : []),
  ];
  // "Limpar filtros" tira os filtros e os atalhos; a busca e o período ficam
  const limpar = () => navegar(Object.fromEntries([...filtros.flatMap((f) => f.params), ...PARAMS_ATALHOS].map((k) => [k, null])));

  const imprimir: AcaoLista = { id: "imprimir", rotulo: "Imprimir", icone: Printer, onClick: () => window.setTimeout(() => window.print(), 0) };
  // O vendedor não vê o menu Financeiro: o relatório das vendas dele abre daqui
  const situacao: AcaoLista = { id: "situacao", rotulo: "Situação e motivos dos perdidos", icone: BarChart3, href: URL_SITUACAO_ORCAMENTOS, separar: true, dados: { "data-situacao-orcamentos": "" } };
  const modelos: AcaoLista = { id: "modelos", rotulo: "Modelos de orçamento", icone: FileStack, onClick: () => setVendoModelos(true), dados: { "data-modelos-orcamento": "" } };
  const novoOrcamento: AcaoLista = { id: "novo-orcamento", rotulo: "Novo orçamento", icone: FilePlus2, href: "/orcamentos/novo", dados: { "data-novo-orcamento": "" } };

  return (
    <div className="space-y-3" data-topo-orcamentos>
      <CabecalhoLista
        titulo="Orçamentos" ajuda={ajuda} total={total} carregando={pendente}
        filtros={<BotoesTopo botoes={[imprimir]} />}
        maisAcoes={<MaisAcoes acoes={vistorias ? [] : [{ id: "exportar", rotulo: "Exportar para o Excel", icone: FileSpreadsheet, href: exportar, download: true, dados: { "data-exportar-orcamentos": "" } }, ...(podeCriar ? [modelos] : []), situacao]} soCelular={[...(podeCriar && podeVender ? [VENDA_DE_SERVICO, novoOrcamento] : []), imprimir]} />}
        novo={podeCriar ? (podeVender ? (
          <>
            <BotaoNovo rotulo="Nova venda de produto" href="/orcamentos/novo?venda=avulsa&item=produto" dados={{ "data-nova-venda": "" }} />
            <BotoesTopo botoes={[VENDA_DE_SERVICO, novoOrcamento]} />
          </>
        ) : <BotaoNovo rotulo="Novo orçamento" href="/orcamentos/novo" dados={{ "data-novo-orcamento": "" }} />) : null}
      />
      {vendoModelos && <JanelaModelos onFechar={() => setVendoModelos(false)} />}
      <PainelDaLista>
      <div className="p-3 space-y-2 print:hidden">
      {/* No celular, o rótulo fica para o leitor de tela: o mês, a pesquisa e os três botões já dizem o que são */}
      <LinhaPesquisa className="max-sm:[&_[data-busca-caixa]>span:first-child]:sr-only max-sm:[&_[data-periodo-rotulo-tela]]:sr-only"
        periodo={!vistorias && periodo && <BarraPeriodo periodo={periodo} navegar={navegar} permitirTodos dica="Pela data do orçamento ou da venda." />}
        busca={<BuscaUrl lista="orcamentos" placeholder="Pesquisar" rotulo="Pesquisar orçamentos" />}
        campos={!vistorias && <SeletorNegociacao />}
        maisFiltros={!vistorias && <MaisFiltros filtros={filtros} navegar={navegar} />}
        depois={atalhos}
      />
      {!vistorias && <FiltrosAplicados comMenu filtros={filtros} navegar={navegar} extras={extras} onLimpar={limpar} />}
      </div>
      {children}
      </PainelDaLista>
    </div>
  );
}

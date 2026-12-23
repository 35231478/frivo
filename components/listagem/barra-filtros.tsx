"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BuscaSelect } from "@/components/ui/busca-select";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import {
  BotaoMaisFiltros, FiltroUnico, filtrosLigados, PainelFiltros, useLeituraUrl, usePainelFiltros, useRascunhoFiltros, type MontarFiltros,
} from "@/components/listagem/painel-filtros";

type Navegar = (m: Record<string, string | null>) => void;

/** Um filtro do painel "Mais filtros": o nome, os parâmetros da URL que ele controla e o controle */
export interface FiltroDef {
  id: string;
  label: string;
  params: string[];
  render: () => ReactNode;
  /** Ocupa a linha toda (chips de status, por exemplo) */
  largo?: boolean;
  /**
   * O texto da etiqueta do filtro aplicado (FiltrosAplicados, components/listagem/filtros-lista), ex.: "Cliente: Hospital
   * Central". Sem ele, a etiqueta leva só o nome do filtro.
   */
  etiqueta?: () => string | null;
}

/**
 * Um FILTRO RÁPIDO: um botão que liga/desliga um filtro de uso diário, com a contagem e o total em R$ do que ele
 * mostra (ex.: "Aguardando pedido · 4 · R$ 12.300,00"). Some quando não há nada e ele não está ligado.
 */
export interface FiltroRapido {
  param: string;
  valor: string;
  rotulo: string;
  quantidade: number;
  /** Total em R$ do que o filtro mostra (sem: só a contagem) */
  total?: number | null;
  /** O porquê (tooltip) */
  dica?: string;
}
const reaisCurto = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");

/**
 * A barra enxuta das telas de lista (padrão da casa, estilo Conta Azul):
 *   Vencimento                 Pesquisar no período selecionado
 *   [‹ | Novembro de 2026 ⌄ | ›]   [Pesquisar…]   [Mais filtros ⌄] [extras]   Limpar filtros
 *   [o painel, quando aberto: os campos em linha e, à direita, Limpar e Aplicar filtros]
 * O painel é o mesmo de todas as listas (components/listagem/painel-filtros). Com um filtro só, ele fica à vista e o
 * botão não existe. "Limpar filtros" zera todos e a busca; o período fica (é navegação, não filtro).
 */
export function BarraFiltros({ periodo, busca, campos, filtros = [], paramBusca = "q", navegar, extras, className, compacto = false, rapidos = [], paramsGaveta = [], etiquetas = false }: {
  /**
   * Como no Conta Azul: o filtro com valor vira uma etiqueta em "Mais filtros selecionados" ("Cliente: Hospital
   * Central ×"); o nome abre o painel e o × tira o filtro. Usa FiltroDef.etiqueta para o texto
   */
  etiquetas?: boolean;
  /** Os parâmetros dos filtros que ficam fora do painel (os de `campos`): contam e saem no "Limpar filtros" daqui */
  paramsGaveta?: string[];
  /** O seletor de período (BarraPeriodo) — opcional nas listas sem período */
  periodo?: ReactNode;
  /** O campo de busca (BuscaUrl / CampoBusca) */
  busca: ReactNode;
  /** Campos fixos entre a busca e "Mais filtros", cada um com o rótulo em cima (ex.: a Conta do extrato) */
  campos?: ReactNode;
  /** Os filtros do painel "Mais filtros" */
  filtros?: FiltroDef[] | MontarFiltros;
  /** O parâmetro da busca ("q", "busca", "fornecedor"…), limpo junto */
  paramBusca?: string;
  navegar: Navegar;
  /** Botões à direita (Exportar, alternar visão…) */
  extras?: ReactNode;
  className?: string;
  /** Faixa enxuta, sem o card branco: tudo numa linha e "Limpar filtros" discreto ao lado (estilo Conta Azul) */
  compacto?: boolean;
  /** Filtros rápidos (botões liga/desliga com contagem e total), ao lado de "Mais filtros" */
  rapidos?: FiltroRapido[];
}) {
  const sp = useSearchParams();
  const leitura = useLeituraUrl(navegar);
  const painel = usePainelFiltros();
  const lista = typeof filtros === "function" ? filtros(leitura) : filtros;
  const unico = lista.length === 1 ? lista[0] : null;

  const rapidoLigado = (f: FiltroRapido) => sp.get(f.param) === f.valor;
  const ligados = filtrosLigados(lista, sp);
  const algum = ligados > 0 || rapidos.some(rapidoLigado) || paramsGaveta.some((k) => (sp.get(k) ?? "") !== "") || (sp.get(paramBusca) ?? "") !== "";
  const limpar = () => navegar(Object.fromEntries([...lista.flatMap((f) => f.params), ...rapidos.map((f) => f.param), ...paramsGaveta, paramBusca].map((k) => [k, null])));
  // As etiquetas do que está ligado, embaixo da linha: o nome abre o painel; o × tira o filtro
  const comEtiqueta = etiquetas && !unico ? lista.filter((f) => filtrosLigados([f], sp) > 0) : [];

  const botaoLimpar = (
    <button
      type="button" onClick={limpar} disabled={!algum} data-limpar-filtros
      // desabilitado, diz por quê (varredura da OS: nenhum botão apagado sem o motivo)
      title={!algum ? "Nenhum filtro aplicado" : undefined}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 hover:underline disabled:opacity-40 disabled:no-underline"
    >
      <Trash2 className="w-4 h-4" aria-hidden /> Limpar filtros
    </button>
  );

  return (
    <div className={cn(compacto ? "space-y-2" : "card p-2.5 sm:p-3", className)} data-barra-filtros data-compacto={compacto || undefined}>
      {/* Linha 1: período · busca · Mais filtros · extras (cada um com o rótulo em cima) */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2.5">
        {periodo}
        {/* sem campo de busca (a tela não tem o que pesquisar), nem o rótulo aparece: rótulo sozinho é poluição */}
        {busca ? (
          <label className="flex-1 min-w-0 sm:min-w-[240px] flex flex-col gap-1" data-busca-caixa>
            <span className="text-xs font-medium text-ink-muted">{periodo ? "Pesquisar no período selecionado" : "Pesquisar"}</span>
            {busca}
          </label>
        ) : <div className="flex-1 min-w-0" />}
        {campos}
        {unico && <FiltroUnico filtro={unico} comRotulo className="sm:w-52" />}
        <div className="flex items-center gap-2 flex-wrap">
          {rapidos.filter((f) => f.quantidade > 0 || rapidoLigado(f)).map((f) => {
            const ligado = rapidoLigado(f);
            return (
              <button key={f.param} type="button" aria-pressed={ligado} title={f.dica} data-filtro-rapido={f.param} data-ligado={ligado || undefined}
                onClick={() => navegar({ [f.param]: ligado ? null : f.valor, pagina: null })}
                className={cn("inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border transition-colors tabular-nums",
                  ligado ? "bg-atencao-claro border-atencao/40 text-atencao-texto" : "bg-white border-surface-border text-ink hover:bg-surface-alt")}>
                {f.rotulo}
                <span className="font-bold" data-filtro-rapido-qtd>{f.quantidade}</span>
                {f.total != null && <span className="font-normal text-ink-muted" data-filtro-rapido-total>· {reaisCurto(f.total)}</span>}
              </button>
            );
          })}
          {lista.length > 1 && <BotaoMaisFiltros aberto={painel.aberto} ativos={ligados} onClick={painel.alternar} controla={painel.id} />}
          {extras}
          {/* Compacto: "Limpar filtros" discreto na mesma linha (sem ocupar uma linha só) */}
          {compacto && botaoLimpar}
        </div>
      </div>
      {/* Linha 2 (só no modo normal): Limpar filtros (zera os filtros e a busca; o período fica) */}
      {!compacto && <div className="mt-2">{botaoLimpar}</div>}
      {/* Como no Conta Azul: uma etiqueta por filtro com valor; o nome abre o painel e o × tira o filtro */}
      {comEtiqueta.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1" data-filtros-selecionados>
          <span className="text-xs font-medium text-ink-muted mr-1">Mais filtros selecionados</span>
          {comEtiqueta.map((f) => {
            const texto = f.etiqueta?.() ?? f.label;
            return (
              <span key={f.id} className="inline-flex items-center gap-1 max-w-full h-7 pl-2.5 pr-1 rounded-full bg-primary-50 border border-primary-200 text-xs font-medium text-primary-700" data-etiqueta-filtro={f.id}>
                <button type="button" onClick={painel.alternar} aria-expanded={painel.aberto} title="Editar este filtro" className="truncate hover:underline">{texto}</button>
                <button type="button" onClick={() => navegar(Object.fromEntries(f.params.map((k) => [k, null])))} aria-label={`Tirar o filtro ${texto}`} title="Tirar este filtro" data-tirar-etiqueta={f.id} className="p-0.5 rounded-full hover:bg-primary-100 shrink-0">
                  <X className="w-3.5 h-3.5" aria-hidden />
                </button>
              </span>
            );
          })}
        </div>
      )}
      {painel.aberto && lista.length > 1 && (
        <PainelFiltros id={painel.id} filtros={filtros} navegar={navegar} onFechar={painel.fechar} className={compacto ? undefined : "mt-3"} />
      )}
    </div>
  );
}

/** Checkbox "Mostrar cancelados" (padrão da casa, compartilhado) ligado a `?cancelados=1` na URL. */
export function FiltroCanceladosUrl({ navegar, rotulo = "Mostrar cancelados", param = "cancelados" }: { navegar: Navegar; rotulo?: string; param?: string }) {
  const url = useLeituraUrl(navegar);
  const l = useRascunhoFiltros() ?? url;
  const marcado = l.get(param) === "1";
  return (
    <label className="inline-flex items-center gap-2 px-3 py-1.5 text-sm text-ink-muted bg-white border border-surface-border rounded-lg cursor-pointer select-none" data-filtro-cancelados>
      <input type="checkbox" checked={marcado} onChange={(e) => l.navegar({ [param]: e.target.checked ? "1" : null })} className="accent-primary-600" data-check-cancelados />
      {rotulo}
    </label>
  );
}

/** O texto da etiqueta: "Cliente: Hospital Central"; sem o nome do valor, só o rótulo do filtro */
export const textoEtiqueta = (rotulo: string, valor: string | null | undefined) => (valor ? `${rotulo}: ${valor}` : rotulo);
/** A etiqueta de um intervalo (datas ou valores): "de X até Y", "a partir de X" ou "até Y" */
export const textoIntervalo = (rotulo: string, de: string | null | undefined, ate: string | null | undefined, formatar: (v: string) => string) =>
  textoEtiqueta(rotulo, de && ate ? `${formatar(de)} a ${formatar(ate)}` : de ? `a partir de ${formatar(de)}` : ate ? `até ${formatar(ate)}` : null);

/** FiltroDef pronto de "Mostrar cancelados" para o painel "Mais filtros" (Receber, Pagar, Notas, Orçamentos…). */
export const filtroCancelados = (navegar: Navegar, rotulo = "Mostrar cancelados", param = "cancelados"): FiltroDef => ({
  id: param, label: rotulo, params: [param], render: () => <FiltroCanceladosUrl navegar={navegar} rotulo={rotulo} param={param} />,
});

export const INPUT_FILTRO = "w-full bg-white border border-surface-border rounded-lg px-2.5 py-1.5 text-sm text-ink focus:outline-none focus:border-primary-500";
/** O controle ativo (com valor na URL) se destaca */
export const inputFiltro = (ativo: unknown) => cn(INPUT_FILTRO, ativo ? "border-primary-300 text-primary-700 bg-primary-50/50" : "");

/**
 * Filtro de ESCOLHA ÚNICA com busca, para a lista que aponta para um cadastro que cresce (cliente,
 * fornecedor, categoria, centro de custo, tipo de OS). Para lista fixa e curta (status, origem) a
 * barra continua com o `<select>` nativo: busca ali não ajuda e o nativo é melhor no celular.
 */
export function FiltroBusca({ valor, onChange, opcoes, rotulo, vazio = "Todos", param }: {
  valor: string;
  onChange: (v: string) => void;
  opcoes: { value: string; label: string }[];
  rotulo: string;
  vazio?: string;
  /** Nome do filtro na URL — vira `data-filtro`, como no `<select>` que ele substituiu */
  param?: string;
}) {
  return (
    <BuscaSelect
      value={valor} onChange={onChange} options={opcoes} rotulo={rotulo} placeholder={vazio}
      atributos={param ? { "data-filtro": param } : undefined}
      className={cn("[&>button]:px-2.5 [&>button]:py-1.5", valor && "[&>button]:border-primary-300 [&>button]:bg-primary-50/50")}
    />
  );
}

/**
 * Texto ou número livre — "Banco", "Valor de", "Número da OS"… No painel "Mais filtros" vai para o rascunho a cada
 * tecla; fora dele, para a URL com atraso (sem Enter).
 */
export function FiltroTextoUrl({ param, navegar, placeholder, tipo = "text", rotulo }: {
  param: string; navegar: Navegar; placeholder?: string; tipo?: "text" | "number"; rotulo?: string;
}) {
  const url = useLeituraUrl(navegar);
  const rascunho = useRascunhoFiltros();
  const naUrl = (rascunho ?? url).get(param);
  const [valor, setValor] = useState(naUrl);
  useEffect(() => { setValor(naUrl); }, [naUrl]);
  useEffect(() => {
    if (rascunho || valor.trim() === naUrl) return;
    const t = setTimeout(() => navegar({ [param]: valor.trim() || null }), DEBOUNCE_BUSCA_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return (
    <input
      type={tipo} value={rascunho ? naUrl : valor} placeholder={placeholder}
      onChange={(e) => (rascunho ? rascunho.navegar({ [param]: e.target.value || null }) : setValor(e.target.value))} aria-label={rotulo ?? placeholder} data-filtro={param}
      className={inputFiltro(naUrl)}
    />
  );
}

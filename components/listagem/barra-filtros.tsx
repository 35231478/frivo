"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BuscaSelect } from "@/components/ui/busca-select";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import { CaixaPesquisa } from "@/components/listagem/linha-pesquisa";
import { BotaoMaisFiltros, CamposDosFiltros, FiltroUnico, useMenuFiltros } from "@/components/listagem/mais-filtros";

type Navegar = (m: Record<string, string | null>) => void;

/** Um filtro do menu "Mais filtros": o nome, os parâmetros da URL que ele controla e o controle */
export interface FiltroDef {
  id: string;
  label: string;
  params: string[];
  render: () => ReactNode;
  /** Ocupa a linha toda (chips de status, por exemplo) */
  largo?: boolean;
  /**
   * O texto da etiqueta do filtro aplicado (FiltrosAplicados, components/listagem/filtros-lista), ex.: "Cliente: Hospital
   * Central". Sem ele, a etiqueta leva só o nome do filtro. null: o valor do endereço não existe, a lista o ignora e o
   * filtro não conta como aplicado (lib/listagem/etiqueta-filtro).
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
/**
 * A barra enxuta no celular: uma linha para o período, outra para a pesquisa e a Conta ao lado de Mais filtros. Na lista
 * sem campo fixo, é a pesquisa que fica ao lado de Mais filtros.
 */
const CELULAR_ENXUTO = "items-end max-sm:[&>[data-periodo]]:basis-full max-sm:[&>[data-seletor-contas]]:flex-1 max-sm:[&_[data-periodo-rotulo-tela]]:sr-only max-sm:[&_[data-busca-caixa]>span:first-child]:sr-only";
const reaisCurto = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");

/**
 * A barra enxuta das telas de lista (padrão da casa, estilo Conta Azul):
 *   Vencimento                 Pesquisar no período selecionado
 *   [‹ | Novembro de 2026 ⌄ | ›]   [Pesquisar…]   [Mais filtros ⌄] [extras]
 *   Limpar filtros
 *   Mais filtros selecionados  [Cliente: Hospital Central ×]
 *   [o campo escolhido, com o rótulo em cima e um ×]
 * "Mais filtros" abre a LISTA DOS NOMES dos filtros; escolher um faz o campo dele aparecer embaixo, a escolha vale na
 * hora e, com valor, vira etiqueta: o × tira e o nome reabre o campo. O menu é o mesmo das outras listas
 * (components/listagem/mais-filtros). Com um filtro só, ele fica à vista e o botão não existe. "Limpar filtros" zera
 * todos e a busca; o período fica (é navegação, não filtro). No celular tudo empilha.
 */
export function BarraFiltros({ periodo, busca, campos, filtros = [], paramBusca = "q", navegar, extras, className, compacto = false, enxuta = false, rapidos = [], paramsGaveta = [] }: {
  /** Os parâmetros dos filtros que moram na gaveta Filtros (GavetaFiltros): contam e saem no "Limpar filtros" daqui */
  paramsGaveta?: string[];
  /** O seletor de período (BarraPeriodo) — opcional nas listas sem período */
  periodo?: ReactNode;
  /** O campo de busca (BuscaUrl / CampoBusca) */
  busca: ReactNode;
  /** Campos fixos entre a busca e "Mais filtros", cada um com o rótulo em cima (ex.: a Conta do extrato) */
  campos?: ReactNode;
  /** Os filtros do menu "Mais filtros" */
  filtros?: FiltroDef[];
  /** O parâmetro da busca ("q", "busca", "fornecedor"…), limpo junto */
  paramBusca?: string;
  navegar: Navegar;
  /** Botões à direita (Exportar, alternar visão…) */
  extras?: ReactNode;
  className?: string;
  /** Faixa enxuta, sem o card branco (estilo Conta Azul) */
  compacto?: boolean;
  /**
   * Sem a linha só do "Limpar filtros": ele fica depois de Mais filtros. No celular, período e pesquisa sem o rótulo
   * em cima (o leitor de tela o lê) e os campos ao lado de Mais filtros (as listas do financeiro).
   */
  enxuta?: boolean;
  /** Filtros rápidos (botões liga/desliga com contagem e total), ao lado de "Mais filtros" */
  rapidos?: FiltroRapido[];
}) {
  const sp = useSearchParams();
  const menu = useMenuFiltros(filtros, navegar);
  const unico = filtros.length === 1 ? filtros[0] : null;
  const rapidoLigado = (f: FiltroRapido) => sp.get(f.param) === f.valor;
  const ativos = menu.ligados.length + rapidos.filter(rapidoLigado).length + paramsGaveta.filter((k) => (sp.get(k) ?? "") !== "").length;
  const nada = !ativos && (sp.get(paramBusca) ?? "") === "" && !menu.abertos.length;
  const limpar = () => {
    menu.fecharTodos();
    navegar(Object.fromEntries([...filtros.flatMap((f) => f.params), ...rapidos.map((f) => f.param), ...paramsGaveta, paramBusca].map((k) => [k, null])));
  };

  const botaoLimpar = (
    <button
      type="button" onClick={limpar} disabled={nada} data-limpar-filtros
      // desabilitado, diz por quê (varredura da OS: nenhum botão apagado sem o motivo)
      title={nada ? "Nenhum filtro aplicado" : undefined}
      className={cn("inline-flex items-center gap-1.5 max-lg:min-h-11 text-sm font-medium text-primary-700 hover:underline disabled:opacity-40 disabled:no-underline", enxuta && (nada ? "max-sm:hidden" : "max-sm:order-2 max-sm:basis-full"))}
    >
      <Trash2 className="w-4 h-4" aria-hidden /> Limpar filtros
    </button>
  );

  return (
    <div className={cn(compacto ? "space-y-2" : "card p-2.5 sm:p-3", className)} data-barra-filtros data-compacto={compacto || undefined}>
      {/* Linha 1: período · busca · Mais filtros · extras (cada um com o rótulo em cima) */}
      <div className={cn("flex sm:flex-row flex-wrap sm:items-end gap-2.5", enxuta ? cn(CELULAR_ENXUTO, campos ? "max-sm:[&>[data-busca-caixa]]:basis-full" : "max-sm:[&>[data-busca-caixa]]:basis-40 max-sm:[&>[data-busca-caixa]]:grow") : "flex-col max-sm:flex-nowrap")}>
        {periodo}
        {/* sem campo de busca (a tela não tem o que pesquisar), nem o rótulo aparece: rótulo sozinho é poluição */}
        {busca && <CaixaPesquisa rotulo={periodo ? "Pesquisar no período selecionado" : undefined} className="max-sm:flex-none">{busca}</CaixaPesquisa>}
        {campos}
        {unico && <FiltroUnico filtro={unico} comRotulo className="sm:w-52" />}
        <div className={cn("flex items-center gap-2 flex-wrap", enxuta && "max-sm:contents")}>
          {rapidos.filter((f) => f.quantidade > 0 || rapidoLigado(f)).map((f) => {
            const ligado = rapidoLigado(f);
            return (
              <button key={f.param} type="button" aria-pressed={ligado} title={f.dica} data-filtro-rapido={f.param} data-ligado={ligado || undefined}
                onClick={() => navegar({ [f.param]: ligado ? null : f.valor, pagina: null })}
                className={cn("inline-flex items-center gap-1.5 h-9 max-lg:min-h-11 px-3 rounded-lg text-sm font-semibold border transition-colors tabular-nums", enxuta && "max-sm:order-1",
                  ligado ? "bg-atencao-claro border-atencao/40 text-atencao-texto" : "bg-white border-surface-border text-ink hover:bg-surface-alt")}>
                {f.rotulo}
                <span className="font-bold" data-filtro-rapido-qtd>{f.quantidade}</span>
                {f.total != null && <span className="font-normal text-ink-muted" data-filtro-rapido-total>· {reaisCurto(f.total)}</span>}
              </button>
            );
          })}
          {filtros.length > 1 && <BotaoMaisFiltros filtros={filtros} menu={menu} ativos={ativos} />}
          {extras}
          {enxuta && botaoLimpar}
        </div>
      </div>
      {/* Linha 2, como no Conta Azul: uma etiqueta por filtro com valor (o × tira e o nome reabre o campo) e, à esquerda ou
          depois delas, Limpar filtros (zera os filtros e a busca; o período fica). No celular, só quando há o que limpar */}
      <div className={cn("mt-2 flex flex-wrap items-center gap-1.5", enxuta ? !menu.ligados.length && "hidden" : nada && "max-sm:hidden")}>
        {!unico && menu.ligados.length > 0 && (
          <div className="contents" data-filtros-selecionados>
            <span className="text-xs font-medium text-ink-muted mr-1">Mais filtros selecionados</span>
            {menu.ligados.map((f) => {
              const texto = f.etiqueta?.() ?? f.label;
              return (
                <span key={f.id} className="inline-flex items-center gap-1 max-w-full h-7 pl-2.5 pr-1 rounded-full bg-primary-50 border border-primary-200 text-xs font-medium text-primary-700" data-etiqueta-filtro={f.id}>
                  <button type="button" onClick={() => menu.alternar(f.id)} aria-expanded={menu.abertos.includes(f)} title="Editar este filtro" className="truncate hover:underline">{texto}</button>
                  <button type="button" onClick={() => menu.tirar(f)} aria-label={`Tirar o filtro ${texto}`} title="Tirar este filtro" data-tirar-etiqueta={f.id} className="alvo-44 p-0.5 rounded-full hover:bg-primary-100 shrink-0">
                    <X className="w-3.5 h-3.5" aria-hidden />
                  </button>
                </span>
              );
            })}
          </div>
        )}
        {!enxuta && botaoLimpar}
      </div>
      {/* Os campos escolhidos no menu, cada um com rótulo e × */}
      {!unico && <CamposDosFiltros menu={menu} className="mt-3 pt-3 border-t border-surface-border" />}
    </div>
  );
}

/** Checkbox "Mostrar cancelados" (padrão da casa, compartilhado) ligado a `?cancelados=1` na URL. */
export function FiltroCanceladosUrl({ navegar, rotulo = "Mostrar cancelados", param = "cancelados" }: { navegar: Navegar; rotulo?: string; param?: string }) {
  const sp = useSearchParams();
  const marcado = sp.get(param) === "1";
  return (
    <label className="inline-flex items-center gap-2 px-3 py-1.5 max-lg:min-h-11 text-sm text-ink-muted bg-white border border-surface-border rounded-lg cursor-pointer select-none" data-filtro-cancelados>
      <input type="checkbox" checked={marcado} onChange={(e) => navegar({ [param]: e.target.checked ? "1" : null })} className="accent-primary-600" data-check-cancelados />
      {rotulo}
    </label>
  );
}

/** O texto da etiqueta: "Cliente: Hospital Central"; sem o nome do valor, só o rótulo do filtro */
export const textoEtiqueta = (rotulo: string, valor: string | null | undefined) => (valor ? `${rotulo}: ${valor}` : rotulo);
/** A etiqueta de um intervalo (datas ou valores): "de X até Y", "a partir de X" ou "até Y" */
export const textoIntervalo = (rotulo: string, de: string | null | undefined, ate: string | null | undefined, formatar: (v: string) => string) =>
  textoEtiqueta(rotulo, de && ate ? `${formatar(de)} a ${formatar(ate)}` : de ? `a partir de ${formatar(de)}` : ate ? `até ${formatar(ate)}` : null);

/** FiltroDef pronto de "Mostrar cancelados" para o menu "Mais filtros" (Receber, Pagar, Notas, Orçamentos…). */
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

/** As opções com o valor da URL que não é uma delas ("sem categoria", mais de uma), para o campo dizer o que está filtrado */
export const comOValorAtual = (opcoes: { value: string; label: string }[], valor: string, nome: string | undefined) =>
  (valor && nome && !opcoes.some((o) => o.value === valor) ? [{ value: valor, label: nome }, ...opcoes] : opcoes);

/** Texto ou número livre que vai para a URL com atraso (sem Enter) — "Banco", "Valor de", "Número da OS"… */
export function FiltroTextoUrl({ param, navegar, placeholder, tipo = "text", rotulo }: {
  param: string; navegar: Navegar; placeholder?: string; tipo?: "text" | "number"; rotulo?: string;
}) {
  const sp = useSearchParams();
  const naUrl = sp.get(param) ?? "";
  const [valor, setValor] = useState(naUrl);
  useEffect(() => { setValor(naUrl); }, [naUrl]);
  useEffect(() => {
    if (valor.trim() === naUrl) return;
    const t = setTimeout(() => navegar({ [param]: valor.trim() || null }), DEBOUNCE_BUSCA_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return (
    <input
      type={tipo} value={valor} onChange={(e) => setValor(e.target.value)} placeholder={placeholder} aria-label={rotulo ?? placeholder} data-filtro={param}
      className={inputFiltro(naUrl)}
    />
  );
}

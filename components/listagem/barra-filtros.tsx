"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ChevronDown, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BuscaSelect } from "@/components/ui/busca-select";
import { registrarVoltar } from "@/components/ui/camadas";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";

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
 *   [‹ | Novembro de 2026 ⌄ | ›]   [Pesquisar…]   [Mais filtros ⌄] [extras]
 *   Limpar filtros
 *   [os filtros escolhidos, cada um com o rótulo em cima e um × para tirar]
 * "Mais filtros" abre a LISTA DOS NOMES dos filtros; escolher um faz o campo dele aparecer embaixo.
 * Um filtro com valor na URL aparece sozinho (já marcado). "Limpar filtros" zera todos e a busca; o
 * período fica (é navegação, não filtro). No celular tudo empilha.
 */
export function BarraFiltros({ periodo, busca, campos, filtros = [], paramBusca = "q", navegar, extras, className, compacto = false, rapidos = [], paramsGaveta = [], etiquetas = false }: {
  /**
   * Como no Conta Azul: o filtro com valor vira uma etiqueta em "Mais filtros selecionados" ("Cliente: Hospital
   * Central ×") e o campo dele fecha; clicar na etiqueta reabre o campo. Usa FiltroDef.etiqueta para o texto
   */
  etiquetas?: boolean;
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
  /** Faixa enxuta, sem o card branco: tudo numa linha e "Limpar filtros" discreto ao lado (estilo Conta Azul) */
  compacto?: boolean;
  /** Filtros rápidos (botões liga/desliga com contagem e total), ao lado de "Mais filtros" */
  rapidos?: FiltroRapido[];
}) {
  const sp = useSearchParams();
  const [menu, setMenu] = useState(false);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setMenu(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    // O voltar do Android fecha só a lista, como no menu de ações (antes saía da tela); no computador não está ligado
    const soltarVoltar = registrarVoltar({ fechar: () => setMenu(false) });
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); soltarVoltar(); };
  }, [menu]);

  // Com etiquetas: escolheu o valor, o campo fecha (fica a etiqueta). O de dois campos (de/até) e o largo ficam abertos
  const valorDe = (f: FiltroDef) => f.params.map((k) => sp.get(k) ?? "").join("|");
  const valores = filtros.map((f) => `${f.id}=${valorDe(f)}`).join("&");
  const antes = useRef<Record<string, string> | null>(null);
  useEffect(() => {
    if (!etiquetas) return;
    const agora = Object.fromEntries(filtros.map((f) => [f.id, valorDe(f)]));
    const velhos = antes.current;
    antes.current = agora;
    if (!velhos) return;
    const prontos = filtros.filter((f) => f.params.length === 1 && !f.largo && agora[f.id] && agora[f.id] !== velhos[f.id]).map((f) => f.id);
    if (prontos.length) setEscolhidos((e) => e.filter((id) => !prontos.includes(id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valores, etiquetas]);

  const ativo = (f: FiltroDef) => f.params.some((k) => (sp.get(k) ?? "") !== "");
  const rapidoLigado = (f: FiltroRapido) => sp.get(f.param) === f.valor;
  const ativos = filtros.filter(ativo).length + rapidos.filter(rapidoLigado).length + paramsGaveta.filter((k) => (sp.get(k) ?? "") !== "").length;
  const temBusca = (sp.get(paramBusca) ?? "") !== "";
  // Visíveis: os com valor na URL + os escolhidos no menu (na ordem do menu)
  const marcados = filtros.filter((f) => ativo(f) || escolhidos.includes(f.id));
  // Os campos abertos embaixo: com etiquetas, só os que a pessoa abriu (o valor já está na etiqueta)
  const visiveis = etiquetas ? marcados.filter((f) => escolhidos.includes(f.id)) : marcados;
  const comEtiqueta = etiquetas ? filtros.filter(ativo) : [];
  const escolher = (f: FiltroDef) => {
    setMenu(false);
    setEscolhidos((e) => [...e, f.id]); // repetido não duplica na tela: `visiveis` filtra pela lista dos filtros
  };
  const tirar = (f: FiltroDef) => {
    setEscolhidos((e) => e.filter((id) => id !== f.id));
    if (ativo(f)) navegar(Object.fromEntries(f.params.map((k) => [k, null])));
  };
  const limpar = () => {
    setEscolhidos([]);
    navegar(Object.fromEntries([...filtros.flatMap((f) => f.params), ...rapidos.map((f) => f.param), ...paramsGaveta, paramBusca].map((k) => [k, null])));
  };

  const botaoLimpar = (
    <button
      type="button" onClick={limpar} disabled={!ativos && !temBusca && !escolhidos.length} data-limpar-filtros
      // desabilitado, diz por quê (varredura da OS: nenhum botão apagado sem o motivo)
      title={!ativos && !temBusca && !escolhidos.length ? "Nenhum filtro aplicado" : undefined}
      className="inline-flex items-center gap-1.5 max-lg:min-h-11 text-sm font-medium text-primary-700 hover:underline disabled:opacity-40 disabled:no-underline"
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
        <div className="flex items-center gap-2 flex-wrap">
          {rapidos.filter((f) => f.quantidade > 0 || rapidoLigado(f)).map((f) => {
            const ligado = rapidoLigado(f);
            return (
              <button key={f.param} type="button" aria-pressed={ligado} title={f.dica} data-filtro-rapido={f.param} data-ligado={ligado || undefined}
                onClick={() => navegar({ [f.param]: ligado ? null : f.valor, pagina: null })}
                className={cn("inline-flex items-center gap-1.5 h-9 max-lg:min-h-11 px-3 rounded-lg text-sm font-semibold border transition-colors tabular-nums",
                  ligado ? "bg-atencao-claro border-atencao/40 text-atencao-texto" : "bg-white border-surface-border text-ink hover:bg-surface-alt")}>
                {f.rotulo}
                <span className="font-bold" data-filtro-rapido-qtd>{f.quantidade}</span>
                {f.total != null && <span className="font-normal text-ink-muted" data-filtro-rapido-total>· {reaisCurto(f.total)}</span>}
              </button>
            );
          })}
          {filtros.length > 0 && (
            <div ref={ref} className="relative">
              <button
                type="button" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} data-mais-filtros
                className={cn("inline-flex items-center gap-2 h-9 max-lg:min-h-11 px-4 rounded-lg text-sm font-semibold border transition-colors",
                  menu || ativos ? "bg-primary-50 border-primary-200 text-primary-700" : "bg-white border-surface-border text-primary-700 hover:bg-primary-50")}
              >
                Mais filtros
                {ativos > 0 && <span className="text-[10px] font-bold bg-primary-500 text-white rounded-full min-w-4 h-4 px-1 flex items-center justify-center" data-filtros-ativos>{ativos}</span>}
                <ChevronDown className={cn("w-4 h-4 transition-transform", menu && "rotate-180")} aria-hidden />
              </button>
              {menu && (
                // No celular a lista abre presa embaixo, logo acima da barra de baixo (Início, OS...): solta abaixo do botão ela
                // passava da tela e os últimos filtros ("Mostrar cancelados") ficavam sob a barra. Do sm para cima, igual.
                <ul role="menu" aria-label="Mais filtros" className="absolute z-40 left-0 sm:left-auto sm:right-0 mt-1 w-64 max-h-[70vh] overflow-y-auto bg-white border border-surface-border rounded-lg shadow-elevated py-1 max-sm:fixed max-sm:inset-x-3 max-sm:w-auto max-sm:mt-0 max-sm:bottom-[calc(4.5rem+var(--area-segura-baixo))] max-sm:max-h-[55dvh]" data-menu-filtros>
                  {filtros.map((f) => {
                    const v = marcados.includes(f);
                    return (
                      <li key={f.id} role="none">
                        <button type="button" role="menuitem" onClick={() => escolher(f)} data-filtro-opcao={f.id}
                          className={cn("w-full flex items-center justify-between gap-2 px-4 py-2.5 max-lg:min-h-11 text-sm text-left hover:bg-surface-alt", v ? "text-primary-700 font-semibold" : "text-ink")}>
                          {f.label}
                          {v && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          {extras}
          {/* Compacto: "Limpar filtros" discreto na mesma linha (sem ocupar uma linha só) */}
          {compacto && botaoLimpar}
        </div>
      </div>
      {/* Linha 2 (só no modo normal): Limpar filtros (zera os filtros e a busca; o período fica) */}
      {!compacto && <div className="mt-2">{botaoLimpar}</div>}
      {/* Como no Conta Azul: uma etiqueta por filtro com valor; o × tira e o nome reabre o campo */}
      {comEtiqueta.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1" data-filtros-selecionados>
          <span className="text-xs font-medium text-ink-muted mr-1">Mais filtros selecionados</span>
          {comEtiqueta.map((f) => {
            const texto = f.etiqueta?.() ?? f.label;
            const aberto = escolhidos.includes(f.id);
            return (
              <span key={f.id} className="inline-flex items-center gap-1 max-w-full h-7 pl-2.5 pr-1 rounded-full bg-primary-50 border border-primary-200 text-xs font-medium text-primary-700" data-etiqueta-filtro={f.id}>
                <button type="button" onClick={() => setEscolhidos((e) => (aberto ? e.filter((id) => id !== f.id) : [...e, f.id]))} aria-expanded={aberto} title="Editar este filtro" className="truncate hover:underline">{texto}</button>
                <button type="button" onClick={() => tirar(f)} aria-label={`Tirar o filtro ${texto}`} title="Tirar este filtro" data-tirar-etiqueta={f.id} className="alvo-44 p-0.5 rounded-full hover:bg-primary-100 shrink-0">
                  <X className="w-3.5 h-3.5" aria-hidden />
                </button>
              </span>
            );
          })}
        </div>
      )}
      {/* Os filtros escolhidos (e os que já têm valor), cada um com rótulo e × */}
      {visiveis.length > 0 && (
        <div className="mt-3 pt-3 border-t border-surface-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" data-painel-filtros>
          {visiveis.map((f) => (
            <div key={f.id} className={cn("flex flex-col gap-1 min-w-0", f.largo && "sm:col-span-2 lg:col-span-4")} data-filtro-caixa={f.id} data-filtro-ativo={ativo(f) || undefined}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">{f.label}</span>
                <button type="button" data-fechar-filtro={f.id}
                  // Com etiquetas, o × do campo só fecha: quem tira o filtro com valor é o × da etiqueta
                  {...(etiquetas && ativo(f)
                    ? { onClick: () => setEscolhidos((e) => e.filter((id) => id !== f.id)), "aria-label": `Fechar o campo ${f.label}`, title: "Fechar" }
                    : { onClick: () => tirar(f), "aria-label": `Tirar o filtro ${f.label}`, title: "Tirar este filtro" })}
                  className="alvo-44 text-ink-subtle hover:text-ink rounded p-0.5"><X className="w-3.5 h-3.5" /></button>
              </div>
              {f.render()}
            </div>
          ))}
        </div>
      )}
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

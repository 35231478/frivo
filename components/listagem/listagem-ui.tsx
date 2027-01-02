"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, LayoutGrid, Loader2, Rows3, Search, SearchX, X,
  type LucideIcon,
} from "lucide-react";
import { useTeclasDaLista } from "@/components/listagem/teclas-da-lista";
import { cn } from "@/lib/utils";
import { useTextoNaHora } from "@/lib/ui/texto-na-hora";
import { CHAVE_TAMANHO_PAGINA, faixa, MAX_SUGESTOES, paginasVisiveis, TAMANHO_PADRAO, TAMANHOS_PAGINA, type Sugestao } from "@/lib/listagem";
import type { Visao } from "@/components/listagem/use-listagem-url";

/**
 * Peças visuais comuns às listagens (Equipamentos, Veículos…), para as telas
 * ficarem com a mesma cara: chips de resumo, filtros, cabeçalho ordenável,
 * alternância lista/cards e paginação.
 */

export type Opcao = { value: string; label: string };

/** Atalho de filtro com contador ("12 Ativos", "3 Documento vencendo"). */
export function ChipResumo({ ativo, onClick, icone: Icone, cor, rotulo, valor, id }: {
  ativo: boolean; onClick: () => void; icone: LucideIcon; cor: string; rotulo: string; valor: number; id?: string;
}) {
  return (
    <button
      onClick={onClick} data-chip={id} aria-pressed={ativo}
      className={cn(
        "shrink-0 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
        ativo ? "bg-primary-50 border-primary-300" : "bg-white border-surface-border hover:border-primary-200",
      )}
    >
      <Icone className={cn("w-4 h-4", cor)} />
      <span className="font-semibold text-ink tabular-nums">{valor.toLocaleString("pt-BR")}</span>
      <span className="text-ink-muted">{rotulo}</span>
    </button>
  );
}

export function SelectFiltro({ valor, onChange, vazio, opcoes, rotulo, className }: { valor: string; onChange: (v: string) => void; vazio: string; opcoes: Opcao[]; rotulo?: string; className?: string }) {
  return (
    <select
      value={valor} onChange={(e) => onChange(e.target.value)} aria-label={rotulo ?? vazio}
      className={cn(
        "bg-white border rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:border-primary-500",
        valor ? "border-primary-300 text-primary-700 bg-primary-50/50" : "border-surface-border text-ink",
        className ?? "max-w-[200px]",
      )}
    >
      <option value="">{vazio}</option>
      {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Seleção múltipla em lista suspensa (ex.: tipos). `icone` desenha o ícone de cada opção. */
export function MultiSelect({ titulo, opcoes, selecionados, onChange, icone }: {
  titulo: string; opcoes: Opcao[]; selecionados: string[]; onChange: (v: string[]) => void;
  icone?: (value: string) => React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onDoc(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  function toggle(id: string) {
    onChange(selecionados.includes(id) ? selecionados.filter((s) => s !== id) : [...selecionados, id]);
  }
  return (
    <div ref={ref} className="relative" data-multiselect={titulo}>
      <button
        type="button" onClick={() => setAberto((v) => !v)}
        className={cn(
          "inline-flex items-center gap-1.5 bg-white border rounded-lg px-2.5 py-1.5 text-sm focus:outline-none",
          selecionados.length ? "border-primary-300 text-primary-700 bg-primary-50/50" : "border-surface-border text-ink",
        )}
      >
        {selecionados.length === 0 ? `${titulo}: todos` : `${titulo} (${selecionados.length})`}
        <ChevronDown className="w-3.5 h-3.5 text-ink-muted" />
      </button>
      {aberto && (
        <div className="absolute z-30 mt-1 w-64 bg-white border border-surface-border rounded-lg shadow-elevated max-h-72 overflow-y-auto py-1">
          {opcoes.map((o) => (
            <label key={o.value} className="flex items-center gap-2 px-3 py-1.5 hover:bg-surface-alt cursor-pointer text-sm">
              <input type="checkbox" checked={selecionados.includes(o.value)} onChange={() => toggle(o.value)} className="accent-primary-600" />
              {icone?.(o.value)}
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** Cabeçalho de coluna ordenável (asc/desc). */
export function ThOrd<K extends string>({ label, k, ordem, dir, onOrdenar, className }: {
  label: string; k: K; ordem: K | null | ""; dir: "asc" | "desc"; onOrdenar: (k: K) => void; className?: string;
}) {
  const ativo = ordem === k;
  return (
    <th className={cn("text-left px-3 py-2.5 font-semibold whitespace-nowrap", className)} aria-sort={ativo ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => onOrdenar(k)} data-ordenar={k} className={cn("flex w-full items-center gap-1 hover:text-ink transition-colors uppercase", ativo && "text-ink")}>
        {label}
        {ativo ? (dir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />) : <ArrowUpDown className="w-3 h-3 opacity-40" />}
      </button>
    </th>
  );
}

/** Alternância Lista / Cards (desktop; no celular a lista compacta é sempre usada). */
export function AlternarVisao({ visao, onTrocar }: { visao: Visao; onTrocar: (v: Visao) => void }) {
  return (
    <div className="hidden md:flex items-center bg-surface-alt border border-surface-border rounded-lg p-0.5" data-alternar-visao>
      <button onClick={() => onTrocar("lista")} title="Lista" aria-pressed={visao === "lista"} className={cn("p-1.5 rounded-md transition-colors", visao === "lista" ? "bg-white text-primary-600 shadow-sm" : "text-ink-muted hover:text-ink")}>
        <Rows3 className="w-4 h-4" />
      </button>
      <button onClick={() => onTrocar("cards")} title="Cards" aria-pressed={visao === "cards"} className={cn("p-1.5 rounded-md transition-colors", visao === "cards" ? "bg-white text-primary-600 shadow-sm" : "text-ink-muted hover:text-ink")}>
        <LayoutGrid className="w-4 h-4" />
      </button>
    </div>
  );
}

/** Nas telas do financeiro e do comercial (CaixaPesquisa, components/listagem/linha-pesquisa) a lupa é um botão à direita */
export const LupaEmBotao = createContext(false);

/**
 * Campo de busca das listas: lupa, "x" para limpar, atalho "/" (desktop) e — se a tela passar
 * `sugerir` — uma sugestão compacta com as ~5 que mais combinam (não um dropdown gigante).
 * Escolher uma sugestão: `onEscolher` (abre o registro) ou, sem ele, aplica o nome como filtro.
 * Quem chama faz o debounce do filtro da lista; as sugestões têm o próprio debounce (300 ms).
 */
export function CampoBusca({ valor: daTela, onChange: avisarTela, placeholder, rotulo, sugerir, onEscolher, carregando, atalho = true, botaoLupa = false, aoConfirmar = false }: {
  valor: string; onChange: (v: string) => void; placeholder: string; rotulo?: string;
  sugerir?: (q: string) => Promise<Sugestao[]>; onEscolher?: (s: Sugestao) => void; carregando?: boolean; atalho?: boolean;
  /** Como no Conta Azul: a lupa é um botão à direita do campo (a lista já filtra enquanto a pessoa digita) */
  botaoLupa?: boolean;
  /** Como no Conta Azul: a lupa é um botão e a pesquisa roda no clique dela ou no Enter (não ao digitar) */
  aoConfirmar?: boolean;
}) {
  useTeclasDaLista();
  const [valor, onChange] = useTextoNaHora(daTela, avisarTela);
  const ref = useRef<HTMLInputElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const [focado, setFocado] = useState(false);
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [destaque, setDestaque] = useState(-1);
  const digitou = useRef(false);
  // Com a lupa de botão, o que se digita fica aqui até o Enter ou o clique; o valor mudando por fora (Limpar filtros,
  // a outra pesquisa da tela) vale
  const [rascunho, setRascunho] = useState(valor);
  useEffect(() => { setRascunho(valor); }, [valor]);
  const texto = aoConfirmar ? rascunho : valor, lupaDaTela = useContext(LupaEmBotao), comLupa = botaoLupa || aoConfirmar || lupaDaTela;
  // Pesquisou: a lista fica à vista, sem as sugestões por cima
  const pesquisar = () => { digitou.current = false; setSugestoes([]); if (rascunho !== valor) onChange(rascunho); };

  // Atalho "/": foca a busca (fora de campos de texto)
  useEffect(() => {
    if (!atalho) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      e.preventDefault();
      ref.current?.focus();
      ref.current?.select();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [atalho]);

  // Sugestões com debounce (só enquanto a pessoa digita; 2+ letras)
  useEffect(() => {
    if (!sugerir || !digitou.current) return;
    const q = texto.trim();
    if (q.length < 2) { setSugestoes([]); return; }
    let vivo = true;
    const t = setTimeout(() => {
      sugerir(q).then((r) => { if (vivo && digitou.current) { setSugestoes(r.slice(0, MAX_SUGESTOES)); setDestaque(-1); } }).catch(() => { if (vivo) setSugestoes([]); });
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [texto, sugerir]);

  useEffect(() => {
    function onDoc(e: MouseEvent) { if (caixa.current && !caixa.current.contains(e.target as Node)) setFocado(false); }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function escolher(sug: Sugestao) {
    digitou.current = false;
    setSugestoes([]); setFocado(false);
    if (onEscolher) onEscolher(sug); else { setRascunho(sug.rotulo); onChange(sug.rotulo); }
  }
  function limpar() { digitou.current = false; setSugestoes([]); setRascunho(""); onChange(""); ref.current?.focus(); }

  const aberto = focado && sugestoes.length > 0 && texto.trim().length >= 2;
  return (
    <div className="relative" ref={caixa} data-campo-busca>
      {!comLupa && <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />}
      <input
        ref={ref} type="search" value={texto} placeholder={placeholder} aria-label={rotulo ?? placeholder}
        role="combobox" aria-expanded={aberto} aria-autocomplete="list" autoComplete="off" data-busca
        onChange={(e) => { digitou.current = true; if (aoConfirmar) setRascunho(e.target.value); else onChange(e.target.value); }}
        onFocus={() => setFocado(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setFocado(false); return; }
          if (aoConfirmar && e.key === "Enter" && !(aberto && destaque >= 0)) { e.preventDefault(); pesquisar(); return; }
          if (!aberto) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setDestaque((i) => Math.min(i + 1, sugestoes.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setDestaque((i) => Math.max(i - 1, -1)); }
          else if (e.key === "Enter" && destaque >= 0) { e.preventDefault(); escolher(sugestoes[destaque]); }
        }}
        className={cn("w-full bg-white border border-surface-campo rounded-lg py-2 text-sm text-ellipsis text-ink placeholder:text-ink-subtle focus:outline-none focus:border-acento focus:ring-4 focus:ring-acento/15 [&::-webkit-search-cancel-button]:hidden",
          comLupa ? "pl-3" : "pl-9",
          // No celular não há o atalho "/": a reserva à direita só entra com o que mostrar ali (o Limpar, o Buscando)
          comLupa ? (valor || carregando ? "pr-[4.75rem]" : "pr-12 md:pr-[4.75rem]") : (valor || carregando ? "pr-12 md:pr-16" : "pr-2 md:pr-16"))}
      />
      <span className={cn("absolute top-1/2 -translate-y-1/2 flex items-center gap-1.5", comLupa ? "right-12" : "right-2.5")}>
        {carregando && <Loader2 className="w-3.5 h-3.5 text-ink-subtle animate-spin" aria-label="Buscando" />}
        {texto ? (
          <button type="button" onClick={limpar} className="text-ink-subtle hover:text-ink p-0.5" title="Limpar busca" aria-label="Limpar busca" data-limpar-busca>
            <X className="w-4 h-4" />
          </button>
        ) : atalho ? (
          <kbd className="hidden md:inline-block text-[10px] font-medium text-ink-subtle border border-surface-border rounded px-1.5 py-0.5" title="Atalho: / foca a busca">/</kbd>
        ) : null}
      </span>
      {comLupa && (
        <button type="button" onClick={() => { if (aoConfirmar) pesquisar(); else { onChange(valor); ref.current?.focus(); } }} title="Pesquisar" aria-label="Pesquisar" data-pesquisar={aoConfirmar || undefined} data-botao-lupa
          className="absolute right-px inset-y-px w-10 max-lg:w-11 max-lg:before:absolute max-lg:before:inset-x-0 max-lg:before:-inset-y-px max-lg:before:content-[''] inline-flex items-center justify-center rounded-r-[7px] border-l border-surface-border bg-white text-primary-600 hover:bg-primary-50">
          <Search className="w-4 h-4" aria-hidden />
        </button>
      )}
      {aberto && (
        <ul role="listbox" className="absolute z-40 left-0 right-0 mt-1 bg-white border border-surface-border rounded-lg shadow-elevated py-1 text-sm" data-sugestoes>
          {sugestoes.map((sug, i) => (
            <li key={sug.id} role="option" aria-selected={i === destaque}>
              <button
                type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(sug)} onMouseEnter={() => setDestaque(i)}
                className={cn("w-full text-left px-3 py-1.5 flex items-center gap-2 min-w-0", i === destaque ? "bg-primary-50" : "hover:bg-surface-alt")}
                data-sugestao={sug.id}
              >
                <Search className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
                <span className="truncate text-ink"><Destacar texto={sug.rotulo} termo={valor.trim()} /></span>
                {sug.detalhe && <span className="ml-auto pl-2 text-xs text-ink-subtle truncate shrink-0 max-w-[45%]">{sug.detalhe}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Negrito no trecho que combina com a busca (sem acento/maiúsculas). */
export function Destacar({ texto, termo }: { texto: string; termo: string }) {
  const norm = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const i = termo ? norm(texto).indexOf(norm(termo)) : -1;
  if (i < 0) return <>{texto}</>;
  return <>{texto.slice(0, i)}<strong className="font-semibold">{texto.slice(i, i + termo.length)}</strong>{texto.slice(i + termo.length)}</>;
}

/** Busca as sugestões numa URL que responde { sugestoes } (q é acrescentado no fim). */
export function sugerirPorUrl(base: string) {
  return async (q: string): Promise<Sugestao[]> => {
    const r = await fetch(`${base}${base.includes("?") ? "&" : "?"}q=${encodeURIComponent(q)}`, { cache: "no-store" });
    if (!r.ok) return [];
    const d = await r.json().catch(() => null);
    return Array.isArray(d?.sugestoes) ? d.sugestoes : [];
  };
}

/** Lembra o tamanho de página escolhido (todas as listas, neste navegador). */
export function gravarTamanhoPreferido(n: number) {
  try { window.localStorage.setItem(CHAVE_TAMANHO_PAGINA, String(n)); } catch { /* modo privado */ }
}
export function lerTamanhoPreferido(): number | null {
  try { const v = Number(window.localStorage.getItem(CHAVE_TAMANHO_PAGINA)); return (TAMANHOS_PAGINA as readonly number[]).includes(v) ? v : null; } catch { return null; }
}

/**
 * Rodapé da lista: "Mostrando 26–50 de 312 clientes" + itens por página (25/50/100, lembrado) +
 * anterior / números / próxima. A página fica na URL (ou no estado, para quem passa `onNavegar` próprio).
 */
export function Paginacao({ total, pagina, porPagina, onNavegar, rotulo, estilo, estreita, padrao = TAMANHO_PADRAO, irPara = false }: {
  total: number; pagina: number; porPagina: number; rotulo?: string;
  /** O campo "Ir para página", como no Conta Azul (só com mais de uma página) */
  irPara?: boolean;
  /** O tamanho com que a lista abre (sem ?por= na URL): 25 no operacional, 50 no resto. */
  padrao?: number;
  onNavegar: (mudancas: Record<string, string | null>, manterPagina?: boolean) => void;
  /** "field": o rodapé das listas do operacional, como no Field (o financeiro segue o Conta Azul). */
  estilo?: "field";
  /** Com "field", numa coluna estreita: o texto "Itens por página" fica só para leitor de tela e no title, e o rodapé cabe numa linha */
  estreita?: boolean;
}) {
  if (total <= 0) return null;
  if (estilo === "field") return <PaginacaoField total={total} pagina={pagina} porPagina={porPagina} onNavegar={onNavegar} padrao={padrao} estreita={estreita} />;
  const { de, ate } = faixa(pagina, porPagina, total);
  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
  const ir = (p: number) => onNavegar({ pagina: p <= 1 ? null : String(p) }, true);
  const btn = "min-w-[2.25rem] h-9 px-2 rounded-lg border text-sm tabular-nums disabled:opacity-40 disabled:pointer-events-none";
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap text-sm" data-paginacao>
      <p className="text-ink-muted" data-faixa>
        Mostrando <span className="font-medium text-ink">{de.toLocaleString("pt-BR")}–{ate.toLocaleString("pt-BR")}</span> de{" "}
        <span className="font-medium text-ink">{total.toLocaleString("pt-BR")}</span>{rotulo ? ` ${rotulo}` : ""}
      </p>
      <div className="flex items-center gap-1.5 flex-wrap">
        <label className="flex items-center gap-1.5 text-ink-muted whitespace-nowrap mr-1">
          <span><span className="max-sm:sr-only">Registros </span><span className="max-sm:capitalize">por</span> página</span>
          <select
            value={porPagina} aria-label="Registros por página" data-por-pagina
            onChange={(e) => { const n = Number(e.target.value); gravarTamanhoPreferido(n); onNavegar({ por: n === padrao ? null : String(n) }); }}
            className="bg-white border border-surface-border rounded-lg px-2 h-9 text-sm text-ink focus:outline-none focus:border-primary-500"
          >
            {TAMANHOS_PAGINA.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button type="button" disabled={pagina <= 1} onClick={() => ir(pagina - 1)} className={cn(btn, "border-surface-border bg-white text-ink-muted hover:text-primary-600")} title="Página anterior" aria-label="Página anterior" data-pagina-anterior>
          <span className="flex items-center gap-1"><ChevronLeft className="w-4 h-4" /><span className="max-sm:sr-only">Anterior</span></span>
        </button>
        {/* Números: no celular só "3 / 12" */}
        <span className="sm:hidden text-ink-muted tabular-nums px-1">{pagina} / {totalPaginas}</span>
        {paginasVisiveis(pagina, totalPaginas).map((n, i) => n === null
          ? <span key={`r${i}`} className="hidden sm:inline px-1 text-ink-subtle">…</span>
          : (
            <button
              key={n} type="button" onClick={() => ir(n)} aria-current={n === pagina ? "page" : undefined} data-pagina={n}
              className={cn(btn, "hidden sm:inline-block", n === pagina ? "bg-primary-500 border-primary-500 text-white font-semibold" : "border-surface-border bg-white text-ink hover:border-primary-300")}
            >{n}</button>
          ))}
        <button type="button" disabled={pagina >= totalPaginas} onClick={() => ir(pagina + 1)} className={cn(btn, "border-surface-border bg-white text-ink-muted hover:text-primary-600")} title="Próxima página" aria-label="Próxima página" data-pagina-proxima>
          <span className="flex items-center gap-1"><span className="max-sm:sr-only">Próximo</span><ChevronRight className="w-4 h-4" /></span>
        </button>
        {irPara && totalPaginas > 1 && <IrParaPagina totalPaginas={totalPaginas} onIr={ir} />}
      </div>
    </div>
  );
}

/** "Ir para página [__] Ir": o Enter também vai; fora da faixa, vai para a primeira ou a última */
function IrParaPagina({ totalPaginas, onIr }: { totalPaginas: number; onIr: (pagina: number) => void }) {
  const [texto, setTexto] = useState("");
  const n = Number(texto);
  const valida = texto.trim() !== "" && Number.isInteger(n) && n >= 1;
  return (
    <form className="flex items-center gap-1.5 ml-2 print:hidden" data-ir-para data-ir-para-pagina data-sem-aviso
      onSubmit={(e) => { e.preventDefault(); if (!valida) return; onIr(Math.min(n, totalPaginas)); setTexto(""); }}>
      <label className="flex items-center gap-1.5 text-ink-muted whitespace-nowrap">
        Ir para página
        <input type="text" inputMode="numeric" value={texto} onChange={(e) => setTexto(e.target.value.replace(/\D/g, "").slice(0, 5))}
          className="w-14 h-9 px-2 rounded-lg border border-surface-border bg-white text-sm text-ink text-center tabular-nums focus:outline-none focus:border-primary-500" />
      </label>
      <button type="submit" disabled={!valida} className="h-9 px-3 rounded-lg border border-surface-border bg-white text-sm font-semibold text-primary-700 hover:border-primary-300 disabled:opacity-40 disabled:pointer-events-none">Ir</button>
    </form>
  );
}

/**
 * Rodapé no padrão do Field: "Itens por página [25]" e "1 - 25 de 312", com primeira, anterior, próxima e última.
 * Sem números de página: quem quer ir longe usa a última ou a busca.
 */
function PaginacaoField({ total, pagina, porPagina, onNavegar, padrao, estreita }: {
  total: number; pagina: number; porPagina: number; padrao: number; estreita?: boolean;
  onNavegar: (mudancas: Record<string, string | null>, manterPagina?: boolean) => void;
}) {
  const { de, ate } = faixa(pagina, porPagina, total);
  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
  const ir = (p: number) => onNavegar({ pagina: p <= 1 ? null : String(p) }, true);
  const btn = "w-9 h-9 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-primary-600 hover:border-primary-300 disabled:opacity-40 disabled:pointer-events-none";
  const botoes = [
    { rotulo: "Primeira página", icone: ChevronsLeft, alvo: 1, desligado: pagina <= 1, dado: "primeira" },
    { rotulo: "Página anterior", icone: ChevronLeft, alvo: pagina - 1, desligado: pagina <= 1, dado: "anterior" },
    { rotulo: "Próxima página", icone: ChevronRight, alvo: pagina + 1, desligado: pagina >= totalPaginas, dado: "proxima" },
    { rotulo: "Última página", icone: ChevronsRight, alvo: totalPaginas, desligado: pagina >= totalPaginas, dado: "ultima" },
  ];
  return (
    <div className={cn("flex items-center gap-y-2 flex-wrap text-sm", estreita ? "justify-between gap-x-2" : "justify-end gap-x-6")} data-paginacao data-paginacao-field>
      <label className="flex items-center gap-2 text-ink-muted">
        <span className={cn(estreita && "sr-only")}>Itens por página</span>
        <select
          value={porPagina} data-por-pagina title={estreita ? "Itens por página" : undefined}
          onChange={(e) => { const n = Number(e.target.value); gravarTamanhoPreferido(n); onNavegar({ por: n === padrao ? null : String(n) }); }}
          className="bg-white border border-surface-border rounded-lg px-2 h-9 text-sm text-ink focus:outline-none focus:border-primary-500"
        >
          {TAMANHOS_PAGINA.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <p className="text-ink-muted tabular-nums" data-faixa>
        {de.toLocaleString("pt-BR")} - {ate.toLocaleString("pt-BR")} de {total.toLocaleString("pt-BR")}
      </p>
      <div className={cn("flex items-center", estreita ? "gap-1" : "gap-1.5")}>
        {botoes.map((b) => (
          <button
            key={b.dado} type="button" disabled={b.desligado} onClick={() => ir(b.alvo)}
            className={btn} title={b.rotulo} aria-label={b.rotulo} data-pagina-ir={b.dado}
          >
            <b.icone className="w-4 h-4 mx-auto" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Estado vazio claro: "Nenhum cliente encontrado" (com a busca) ou a mensagem da tela. */
/** `acao`: o primeiro passo (AcaoVazio), só sem busca. */
export function ListaVazia({ mensagem, busca, onLimpar, acao }: { mensagem: string; busca?: string; onLimpar?: () => void; acao?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
      <SearchX className="w-8 h-8 text-ink-subtle" />
      <p className="text-sm font-medium text-ink">{mensagem}</p>
      {busca && <p className="text-xs text-ink-muted">Nada combina com “{busca}”.</p>}
      {busca && onLimpar && <button type="button" onClick={onLimpar} className="text-sm text-primary-600 hover:underline">Limpar busca</button>}
      {!busca && acao}
    </div>
  );
}

/** Esqueleto enquanto a lista carrega (mantém a altura: nada "pula"). */
export function SkeletonLista({ linhas = 6 }: { linhas?: number }) {
  return (
    <div className="divide-y divide-surface-linha" aria-busy="true" aria-label="Carregando" data-skeleton>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3.5 animate-pulse">
          <div className="h-3.5 rounded bg-surface-linha flex-1 max-w-[40%]" />
          <div className="h-3.5 rounded bg-surface-linha w-24 hidden sm:block" />
          <div className="h-3.5 rounded bg-surface-linha w-16 hidden sm:block" />
          <div className="h-3.5 rounded bg-surface-linha w-10 ml-auto" />
        </div>
      ))}
    </div>
  );
}

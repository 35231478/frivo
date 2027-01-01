"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { filtrarPorBusca } from "@/lib/locais/busca";
import { cn } from "@/lib/utils";
import { useCaberNaTela } from "@/components/ui/caber-na-tela";
import { useCampo } from "@/components/ui/campo-contexto";
import { Search, X, ChevronDown, Plus } from "lucide-react";
import { TELA_SEM_MOUSE } from "@/lib/layout/menu-lateral";
import { cursorNoFim, ehDigitacao, seguirParaOProximo } from "@/components/ui/proximo-campo";

export interface OpcaoBusca {
  value: string;
  label: string;
  /** Outro texto que acha a opção e não aparece (ex.: o CNAE só com os números) */
  busca?: string;
  /** Marcado como inativo (fica na lista porque é o valor atual do registro) */
  inativo?: boolean;
  /** Texto do `title` (o rótulo inteiro quando a linha é cortada) */
  titulo?: string;
  /** `data-*` extras da opção (os testes de cada tela usam) */
  atributos?: Record<string, string | undefined>;
  /** Título da seção da opção (ex.: o grupo "3.01 Receitas de Vendas…" no seletor de categoria): aparece uma vez,
   *  acima da primeira opção visível da seção. As opções já vêm na ordem das seções. */
  secao?: string;
  /** Um ícone antes do rótulo, na lista e no campo (o selo do banco no seletor de banco) */
  icone?: ReactNode;
}

/** O rótulo da opção, com o ícone antes quando a opção tem um */
const ComIcone = ({ o }: { o: OpcaoBusca }) => (o.icone
  ? <span className="flex items-center gap-2 min-w-0">{o.icone}<span className="truncate">{o.label}</span></span>
  : <>{o.label}</>);

interface BuscaSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: OpcaoBusca[];
  /** Texto quando nada está escolhido ("Selecione…", "Sem categoria", "Manual / digitar") */
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  /** Rótulo para o leitor de tela (o <label> da tela, quando existe, já basta) */
  rotulo?: string;
  /** Ação no pé da lista ("＋ Novo produto…"): o chamador abre o cadastro rápido, com o que foi pesquisado sem achar */
  acao?: { rotulo: string; onClick: (pesquisado: string) => void };
  /** `data-*` do campo (os testes de cada tela usam) */
  atributos?: Record<string, string | boolean | undefined>;
  id?: string;
  nome?: string;
  /** As opções ainda estão vindo: a lista aberta diz isso em vez de "Nenhum resultado" */
  carregando?: boolean;
  /** Algo dentro do campo, antes do × (o raio da sugestão, a seta que traz a sugestão de volta) */
  selo?: ReactNode;
}

/** Até aqui, a lista cabe na tela do celular: abre sem o teclado por cima. A pesquisa continua a um toque */
export const LISTA_CURTA = 6;

/** Quantas opções a lista desenha de uma vez (o resto espera a busca apertar) */
const TETO = 60;

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * O seletor de escolha única COM BUSCA da casa: o mesmo componente em todo lugar que escolhe um
 * item de um cadastro que cresce (produto, cliente, equipamento, unidade, fornecedor, OS…).
 *
 * - digitar filtra a lista (sem acento e sem caixa: "jose" acha "José");
 * - teclado inteiro: a primeira letra (ou ↓) abre, ↑ ↓ andam até o "＋ Novo …", Enter escolhe e segue para o próximo
 *   campo, Esc fecha e devolve o foco ao campo, Tab sai, Delete limpa;
 * - celular: a lista ocupa a largura do campo; com mais de 6 opções, o campo de busca já vem com o foco. Com até 6, a
 *   lista abre sem o teclado, que tapava as opções;
 * - `acao` põe "＋ Novo …" no pé da lista, para criar sem sair da tela;
 * - lista grande desenha as primeiras 60 e diz quantas ficaram de fora (a busca aperta).
 *
 * Onde a lista é FIXA e curta (status, frequência, periodicidade, meses, UF) o `<select>` nativo
 * continua: busca ali não ajuda, e o nativo é melhor no celular.
 */
export function BuscaSelect({
  value, onChange, options, placeholder = "Selecione…", className, disabled,
  rotulo, acao, atributos, id, nome, carregando, selo,
}: BuscaSelectProps) {
  const [aberto, setAberto] = useState(false);
  const [query, setQuery] = useState("");
  const [ativo, setAtivo] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const caixaRef = useRef<HTMLDivElement>(null);
  useCaberNaTela(caixaRef, aberto);
  const reactId = useId();
  const idLista = `busca-${reactId}`;

  // Com mouse, lista longa ou letra já escrita, a pesquisa abre com o foco
  const semTeclado = aberto && !carregando && !query && options.length <= LISTA_CURTA
    && typeof window !== "undefined" && !!window.matchMedia?.(TELA_SEM_MOUSE).matches;

  const fechar = useCallback((devolverFoco = false) => {
    setAberto(false); setQuery(""); setAtivo(0);
    if (devolverFoco) botaoRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!aberto) return;
    function onClick(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) fechar(); }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [aberto, fechar]);

  const selecionada = options.find((o) => o.value === value);
  const q = semAcento(query.trim());
  // Cadastro de milhares: o texto sem acento é feito uma vez, ao pesquisar, e não a cada letra
  const pesquisando = aberto && !!q;
  const semAcentos = useMemo(() => (pesquisando ? options.map((o) => semAcento(o.busca ? `${o.label} ${o.busca}` : o.label)) : null), [options, pesquisando]);
  const filtradas = useMemo(() => (q && semAcentos ? filtrarPorBusca(options, (_, i) => semAcentos[i], q) : options), [options, semAcentos, q]);
  const visiveis = filtradas.slice(0, TETO);
  const escondidas = filtradas.length - visiveis.length;

  // A última posição do teclado: o "＋ Novo …" no pé, quando há; senão a última opção
  const ultimo = Math.max(0, visiveis.length - (acao ? 0 : 1));
  const naAcao = !!acao && !carregando && ativo === visiveis.length;
  // a opção em foco nunca fica fora da lista nem fora da janela rolável
  useEffect(() => { if (ativo > ultimo) setAtivo(ultimo); }, [ativo, ultimo]);
  useEffect(() => {
    if (!aberto) return;
    listaRef.current?.querySelector<HTMLElement>(`[data-opcao-ativa="true"]`)?.scrollIntoView({ block: "nearest" });
  }, [aberto, ativo]);

  // Pelo Enter, o foco segue para o próximo campo; pelo mouse e pelo toque, fica neste
  const escolher = (v: string, peloTeclado = false) => { onChange(v); fechar(true); if (peloTeclado) seguirParaOProximo(ref.current); };
  // O foco volta ao campo antes de a janela abrir: é para ele que ela devolve ao fechar
  const abrirAcao = () => { const pesquisado = visiveis.length ? "" : query.trim(); fechar(true); acao?.onClick(pesquisado); };
  // Dentro de um FormField com erro: borda vermelha + aria-invalid + aria-describedby
  const campo = useCampo();
  // Dentro de um Controller o id do rótulo não chega como prop: vem do FormField (o rótulo vira o nome do seletor)
  const idDoBotao = id ?? campo?.idDoRotulo;

  function teclado(e: React.KeyboardEvent) {
    if (disabled) return;
    if (!aberto) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); setAberto(true); }
      else if (ehDigitacao(e)) { e.preventDefault(); setQuery(e.key); setAberto(true); }
      else if (e.key === "Delete" && value) { e.preventDefault(); onChange(""); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(true); return; }
    // O foco volta ao botão antes de sair: o Tab segue dele, para a frente ou para trás, na ordem da tela
    if (e.key === "Tab") { fechar(true); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((i) => Math.min(i + 1, ultimo)); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((i) => Math.max(i - 1, 0)); return; }
    if (e.key === "Home") { e.preventDefault(); setAtivo(0); return; }
    if (e.key === "End") { e.preventDefault(); setAtivo(Math.max(0, visiveis.length - 1)); return; }
    if (e.key === "Enter") {
      e.preventDefault();
      const o = visiveis[ativo];
      if (o) escolher(o.value, true);
      else if (naAcao) abrirAcao();
    }
  }

  return (
    <div className={cn("relative", className)} ref={ref} onKeyDown={teclado} {...atributos}>
      <button
        ref={botaoRef} type="button" id={idDoBotao} name={nome} disabled={disabled}
        onClick={() => (aberto ? fechar() : setAberto(true))}
        role="combobox" aria-expanded={aberto} aria-haspopup="listbox"
        aria-controls={aberto ? idLista : undefined} aria-label={rotulo}
        aria-invalid={campo?.invalido || undefined} aria-describedby={campo?.descricaoId}
        data-busca-select
        className={cn(
          "w-full flex items-center justify-between gap-2 bg-white border rounded-lg px-3 py-2.5 text-sm text-left transition-all",
          campo?.invalido
            ? "border-atrasado focus:outline-none focus:border-atrasado focus:ring-4 focus:ring-atrasado/15"
            : "border-surface-campo focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10",
          disabled && "opacity-60 cursor-not-allowed bg-surface-alt",
        )}
      >
        <span className={cn("truncate", selecionada ? "text-ink" : "text-ink-subtle")} data-valor-escolhido={selecionada?.value}>
          {selecionada ? <ComIcone o={selecionada} /> : placeholder || "\u00a0" /* em branco: a mesma altura dos outros campos */}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {selo}
          {value && !disabled && (
            <span role="button" tabIndex={-1} aria-label="Limpar" data-limpar-busca
              className="p-0.5 -m-0.5 rounded text-ink-subtle hover:text-ink"
              onClick={(e) => { e.stopPropagation(); onChange(""); }}>
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className={cn("w-4 h-4 text-ink-subtle transition-transform", aberto && "rotate-180")} />
        </span>
      </button>

      {aberto && !disabled && (
        <div className="absolute z-30 left-0 right-0 top-full mt-1 bg-white border border-surface-border rounded-lg shadow-card-hover" data-lista-busca ref={caixaRef}>
          <div className="p-2 border-b border-surface-border relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-subtle pointer-events-none" />
            <input
              autoFocus={!semTeclado} onFocus={cursorNoFim} value={query} onChange={(e) => { setQuery(e.target.value); setAtivo(0); }}
              placeholder="Pesquisar…" aria-label="Pesquisar na lista" data-campo-busca
              className="w-full bg-surface-alt rounded-md pl-8 pr-2 py-1.5 text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
            />
          </div>
          <div className="max-h-56 overflow-y-auto" role="listbox" id={idLista} aria-label={rotulo} ref={listaRef}>
            {/* Diz o que foi procurado: sem isso, "Nenhum resultado" não ajuda a corrigir o termo */}
            {carregando && <p className="px-3 py-3 text-xs text-ink-subtle italic" role="status" data-busca-carregando>Carregando…</p>}
            {visiveis.length === 0 && !carregando && (
              <p className="px-3 py-3 text-xs text-ink-subtle italic" data-busca-vazia>
                Nenhum resultado{query.trim() ? ` para “${query.trim()}”` : ""}.
              </p>
            )}
            {visiveis.map((o, i) => (
              <div key={o.value} className="contents" role="presentation">
              {o.secao && o.secao !== visiveis[i - 1]?.secao && (
                <p role="presentation" className="px-3 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle bg-surface-alt/60 border-b border-surface-border" data-secao-busca>
                  {o.secao}
                </p>
              )}
              <button
                type="button" role="option" aria-selected={o.value === value}
                data-opcao={o.value} data-opcao-ativa={i === ativo} data-inativo={o.inativo || undefined}
                title={o.titulo ?? o.label}
                onMouseEnter={() => setAtivo(i)}
                onClick={() => escolher(o.value)}
                {...o.atributos}
                className={cn(
                  "w-full text-left px-3 py-2 text-sm border-b border-surface-border last:border-0 truncate",
                  i === ativo && "bg-primary-50",
                  o.value === value ? "text-primary-700 font-medium" : "text-ink",
                  o.inativo && "text-ink-muted",
                )}
              >
                <ComIcone o={o} />
              </button>
              </div>
            ))}
            {escondidas > 0 && (
              <p className="px-3 py-2 text-xs text-ink-subtle" data-busca-teto>
                e mais {escondidas} — pesquise para afinar.
              </p>
            )}
          </div>
          {acao && (
            <button type="button" onClick={abrirAcao} data-acao-busca data-opcao-ativa={naAcao || undefined}
              className={cn("w-full flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-acento border-t border-surface-border hover:bg-primary-50/50", naAcao && "bg-primary-50")}>
              <Plus className="w-3.5 h-3.5" /> {acao.rotulo}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
(BuscaSelect as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;

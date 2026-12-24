"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Destacar } from "@/components/listagem/listagem-ui";
import { MIN_LETRAS_BUSCA } from "@/lib/listagem";
import type { GrupoResultado, RespostaBusca } from "@/lib/busca/global";
import { SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

/** Espera depois da última tecla antes de perguntar ao servidor (a mesma das sugestões das listas) */
const ESPERA_MS = 300;

/**
 * Busca do topo (auditoria 05/12, D1): telas, clientes, OS, equipamentos, orçamentos, contas e fornecedores numa caixa só, agrupados.
 * O servidor (/api/busca) decide o que cada pessoa vê (permissão, módulo ligado, escopo "Ver só os próprios").
 * Teclado: setas sobem e descem, Enter abre o escolhido, Esc fecha, Ctrl+K abre. No celular, a lupa abre o campo por cima do topo.
 */
export function BuscaGlobal() {
  const router = useRouter();
  const [valor, setValor] = useState("");
  const [aberto, setAberto] = useState(false);
  /** Celular: o campo fica escondido atrás da lupa e abre por cima do topo */
  const [noCelular, setNoCelular] = useState(false);
  const [grupos, setGrupos] = useState<GrupoResultado[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [destaque, setDestaque] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const termo = valor.trim();

  useEffect(() => {
    if (termo.length < MIN_LETRAS_BUSCA) { setGrupos(null); setCarregando(false); setErro(false); return; }
    let vivo = true;
    setCarregando(true);
    const t = setTimeout(() => {
      fetch(`/api/busca?q=${encodeURIComponent(termo)}`, { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw new Error(String(r.status));
          return (await r.json()) as RespostaBusca;
        })
        .then((d) => { if (vivo) { setGrupos(Array.isArray(d?.grupos) ? d.grupos : []); setErro(false); setDestaque(0); } })
        .catch(() => { if (vivo) { setGrupos(null); setErro(true); } })
        .finally(() => { if (vivo) setCarregando(false); });
    }, ESPERA_MS);
    return () => { vivo = false; clearTimeout(t); };
  }, [termo, tentativa]);

  // Clique fora fecha
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (caixa.current && !caixa.current.contains(e.target as Node)) { setAberto(false); setNoCelular(false); }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  // Ctrl+K (⌘K no Mac), como no Field: o cursor na busca de qualquer tela, sem janela aberta por cima
  useEffect(() => {
    function onAtalho(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "k") return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      setAberto(true);
      if (window.matchMedia?.("(max-width: 767px)").matches) setNoCelular(true);
      campo.current?.focus();
      campo.current?.select();
    }
    window.addEventListener("keydown", onAtalho);
    return () => window.removeEventListener("keydown", onAtalho);
  }, []);

  // A lupa do celular abre o campo já com o cursor
  useEffect(() => { if (noCelular) campo.current?.focus(); }, [noCelular]);

  const itens = (grupos ?? []).flatMap((g) => g.itens);
  const fechar = () => { setAberto(false); setNoCelular(false); };
  const abrirItem = (href: string) => { fechar(); setValor(""); router.push(href); };

  function onTecla(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setAberto(true);
      if (!itens.length) return;
      setDestaque((i) => (e.key === "ArrowDown" ? Math.min(i + 1, itens.length - 1) : Math.max(i - 1, 0)));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      // enquanto busca o termo novo, a lista na tela é a do termo anterior: o Enter espera
      const escolhido = itens[destaque];
      if (escolhido && aberto && !carregando) abrirItem(escolhido.href);
    }
  }

  const mostrarPainel = aberto && termo.length > 0;
  let posicao = -1;

  return (
    // Esc fecha de qualquer ponto da busca (campo ou resultado com o foco)
    <div ref={caixa} className="relative md:basis-64 md:min-w-[4.5rem] min-[1100px]:min-w-[9rem] md:shrink md:focus-within:min-w-[16rem]" data-busca-global
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); fechar(); campo.current?.blur(); } }}>
      {/* Celular: só a lupa; o campo abre por cima do topo */}
      <button
        type="button" onClick={() => { setNoCelular(true); setAberto(true); }}
        className="md:hidden p-2 touch-target inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt transition-colors"
        aria-label="Pesquisar" title="Pesquisar" data-busca-global-lupa
      >
        <Search className="w-5 h-5" />
      </button>

      {noCelular && <div className="md:hidden fixed inset-0 z-30 bg-ink/40" aria-hidden onClick={fechar} />}

      <div
        className={cn(noCelular ? "fixed inset-x-4 max-md:top-[calc(0.75rem+var(--area-segura-topo))] z-30" : "hidden", "md:block md:relative md:inset-auto md:top-auto md:z-auto")}
        data-busca-global-caixa
      >
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />
        <input
          ref={campo} type="search" value={valor} placeholder="Pesquisar..." autoComplete="off"
          aria-label="Pesquisar telas e registros"
          role="combobox" aria-expanded={mostrarPainel} aria-controls="busca-global-resultados" aria-autocomplete="list"
          onChange={(e) => { setValor(e.target.value); setAberto(true); }}
          onFocus={() => setAberto(true)}
          onKeyDown={onTecla}
          data-busca-global-campo
          className="w-full bg-surface-page border border-surface-border rounded-lg pl-9 pr-9 placeholder-shown:pr-2 py-2.5 md:py-2 text-base md:text-sm text-ink placeholder:text-ink-subtle shadow-elevated md:shadow-none focus:outline-none focus:bg-white focus:border-acento focus:ring-4 focus:ring-acento/15 transition-colors [&::-webkit-search-cancel-button]:hidden"
        />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
          {carregando ? (
            <Loader2 className="w-4 h-4 text-ink-subtle animate-spin" aria-label="Buscando" />
          ) : valor ? (
            <button type="button" onClick={() => { setValor(""); campo.current?.focus(); }} className="text-ink-subtle hover:text-ink p-0.5 max-md:p-3.5 max-md:-mr-2.5" aria-label="Limpar busca" title="Limpar busca">
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </span>

        {mostrarPainel && (
          <div
            id="busca-global-resultados"
            className="absolute left-0 right-0 md:left-auto md:w-[26rem] top-full mt-2 max-h-[calc(100dvh-6rem-var(--area-segura-topo))] overflow-y-auto bg-white border border-surface-border rounded-card shadow-elevated z-30 text-sm"
            data-busca-global-painel
          >
            {termo.length < MIN_LETRAS_BUSCA ? (
              <p className="px-4 py-3 text-ink-muted" data-busca-global-aviso>Digite ao menos {MIN_LETRAS_BUSCA} letras.</p>
            ) : erro ? (
              <ErroAoCarregar compacto mensagem="Não foi possível pesquisar. Tente de novo." onTentar={() => setTentativa((n) => n + 1)} data-busca-global-erro />
            ) : grupos === null ? (
              <p className="px-4 py-3 text-ink-muted" data-busca-global-buscando>Buscando...</p>
            ) : grupos.length === 0 ? (
              <SemResultado compacto busca={termo} rotulo="Limpar pesquisa" onLimpar={() => setValor("")} data-busca-global-vazio />
            ) : (
              <div role="listbox" aria-label="Resultados da pesquisa" className="py-1">
                {grupos.map((g) => (
                  <div key={g.id} role="group" aria-label={g.titulo} data-busca-global-grupo={g.id}>
                    <div className="flex items-center gap-3 px-4 pt-2 pb-1 text-xs font-semibold">
                      <span className="flex-1 min-w-0 text-ink-subtle">{g.titulo}</span>
                      {g.verTudo && (
                        <Link href={g.verTudo} onClick={() => { fechar(); setValor(""); }} className="shrink-0 py-1 text-acento hover:underline" data-busca-global-ver-tudo={g.id}>Ver tudo</Link>
                      )}
                    </div>
                    {g.itens.map((item) => {
                      posicao += 1;
                      const i = posicao;
                      return (
                        <Link
                          key={`${g.id}-${item.id}`} href={item.href} role="option" aria-selected={i === destaque}
                          onClick={() => { fechar(); setValor(""); }} onMouseEnter={() => setDestaque(i)}
                          className={cn("flex items-center gap-2 px-4 py-2.5 md:py-2 min-w-0", i === destaque ? "bg-primary-50" : "hover:bg-surface-alt")}
                          data-busca-global-item={item.id}
                        >
                          {/* Com a situação à direita (OS e contas a receber), de quem é vai na linha de baixo */}
                          <span className={cn("truncate text-ink", item.nota && "flex-1 min-w-0")}>
                            <Destacar texto={item.rotulo} termo={termo} />
                            {item.nota && item.detalhe && <span className="block text-xs text-ink-subtle truncate">{item.detalhe}</span>}
                          </span>
                          {!item.nota && item.detalhe && <span className="ml-auto pl-2 text-xs text-ink-subtle truncate shrink-0 max-w-[45%]">{item.detalhe}</span>}
                          {item.nota && <span className="ml-auto pl-2 text-xs text-ink-muted tabular-nums whitespace-nowrap shrink-0" data-busca-global-nota>{item.nota}</span>}
                        </Link>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

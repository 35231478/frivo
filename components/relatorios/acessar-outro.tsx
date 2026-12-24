"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import type { GrupoRelatorios } from "@/lib/financeiro/relatorios";
import { rolagemMoveAncora } from "@/lib/ui/flutuante";

const simples = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const LARGURA = 336;

/**
 * "Acessar outro relatório" (diferenças do Conta Azul, linha 117): a lista dos relatórios que a pessoa abre, com a
 * pesquisa, para trocar de relatório sem voltar à página inicial. A lista só é buscada quando abre.
 */
export function AcessarOutroRelatorio({ atual }: { atual: string }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [grupos, setGrupos] = useState<GrupoRelatorios[] | null>(null);
  const [erro, setErro] = useState(false);
  const [busca, setBusca] = useState("");
  const caixa = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const aberto = !!pos;

  useEffect(() => {
    if (!aberto) return;
    const fechar = () => setPos(null);
    const fora = (e: Event) => { if (!caixa.current?.contains(e.target as Node)) fechar(); };
    // O Esc fecha só a lista, e não a tela cheia de trás
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(); botao.current?.focus(); } };
    document.addEventListener("mousedown", fora);
    const rolar = (e: Event) => { if (rolagemMoveAncora(e, botao.current)) fechar(); };
    window.addEventListener("scroll", rolar, true);
    window.addEventListener("resize", fechar);
    window.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("mousedown", fora); window.removeEventListener("scroll", rolar, true);
      window.removeEventListener("resize", fechar); window.removeEventListener("keydown", tecla, true);
    };
  }, [aberto]);

  const abrir = () => {
    const r = botao.current?.getBoundingClientRect();
    setBusca("");
    setPos({ top: (r?.bottom ?? 0) + 4, left: Math.max(8, Math.min(r?.left ?? 8, window.innerWidth - LARGURA - 8)) });
    if (grupos) return;
    setErro(false);
    fetch("/api/financeiro/relatorios/catalogo")
      .then(async (r2) => { if (!r2.ok) throw new Error(); setGrupos((await r2.json()).grupos as GrupoRelatorios[]); })
      .catch(() => setErro(true));
  };

  const achados = (grupos ?? [])
    .map((g) => ({ ...g, relatorios: g.relatorios.filter((r) => simples(`${g.nome} ${r.nome}`).includes(simples(busca.trim()))) }))
    .filter((g) => g.relatorios.length);
  return (
    <span ref={caixa} className="relative inline-flex">
      <button ref={botao} type="button" onClick={() => (aberto ? setPos(null) : abrir())} aria-expanded={aberto} aria-haspopup="dialog"
        className="max-lg:min-h-11 inline-flex items-center gap-1 text-primary-700 hover:underline" data-acessar-outro>
        <ArrowLeftRight className="w-4 h-4" aria-hidden /> Acessar outro relatório
      </button>
      {pos && (
        <div role="dialog" aria-label="Acessar outro relatório" data-lista-relatorios
          className={cn("fixed flex flex-col max-w-[calc(100vw-1rem)] rounded-lg border border-surface-border bg-white shadow-card-hover", CAMADA.flutuante)}
          style={{ top: pos.top, left: pos.left, width: LARGURA, maxHeight: `min(26rem, calc(100dvh - ${pos.top + 12}px))` }}>
          <div className="flex items-center gap-2 px-3 py-2 border-b border-surface-border">
            <Search className="w-4 h-4 text-ink-muted shrink-0" aria-hidden />
            <input type="search" autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar relatório"
              className="w-full bg-transparent text-sm outline-none" data-pesquisar-relatorio />
          </div>
          <div className="overflow-y-auto py-1">
            {erro ? <p className="px-3 py-3 text-sm text-ink-muted" role="alert">Lista não carregada. Verifique a conexão.</p>
              : !grupos ? <p className="px-3 py-3 text-sm text-ink-muted">Carregando…</p>
                : !achados.length ? <p className="px-3 py-3 text-sm text-ink-muted">Nenhum relatório encontrado.</p>
                  : achados.map((g) => (
                    <div key={g.id} className="py-1">
                      <p className="px-3 py-1 text-xs font-semibold text-ink-muted">{g.nome}</p>
                      {g.relatorios.map((r) => {
                        const classe = cn("block px-3 py-1.5 max-md:py-2.5 text-sm hover:bg-surface-alt", r.id === atual ? "text-ink-muted" : "text-ink");
                        if (r.id === atual) return <span key={r.id} aria-current="page" className={cn(classe, "font-semibold")}>{r.nome}</span>;
                        return r.modo === "pagina"
                          ? <Link key={r.id} prefetch={false} href={r.href} onClick={() => setPos(null)} className={classe} data-ir-relatorio={r.id}>{r.nome}</Link>
                          : <a key={r.id} href={r.href} target={r.modo === "aba" ? "_blank" : undefined} rel="noreferrer" onClick={() => setPos(null)} className={classe} data-ir-relatorio={r.id}>{r.nome}</a>;
                      })}
                    </div>
                  ))}
          </div>
        </div>
      )}
    </span>
  );
}

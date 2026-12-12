"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown, Filter, Info, Search, Star, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Drawer } from "@/components/ui/drawer";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { chaveFiltros, lerFiltrosFavoritos } from "@/lib/preferencias";
import type { FiltroDef } from "@/components/listagem/barra-filtros";

type Navegar = (m: Record<string, string | null>) => void;

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Os filtros favoritos da pessoa nesta lista (a estrela): o navegador responde na hora e o servidor vem por trás
 * (a mesma rota das preferências das tabelas, chave "filtros:<tela>"); cada mudança grava nos dois.
 */
export function useFiltrosFavoritos(tela: string) {
  const { usuarioId } = usePermissoes();
  const chave = chaveFiltros(tela);
  const local = usuarioId ? `frivo:${chave}:${usuarioId}` : `frivo:${chave}`;
  const [favoritos, setFavoritos] = useState<string[]>([]);
  useEffect(() => {
    try { const raw = localStorage.getItem(local); if (raw) setFavoritos(lerFiltrosFavoritos(JSON.parse(raw)).favoritos); } catch { /* sem storage */ }
    let vivo = true;
    fetch(`/api/preferencias/${chave}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j: { valor?: unknown } | null) => {
      if (!vivo || !j?.valor) return;
      const f = lerFiltrosFavoritos(j.valor).favoritos;
      setFavoritos(f);
      try { localStorage.setItem(local, JSON.stringify({ favoritos: f })); } catch { /* sem storage */ }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [chave, local]);
  const alternar = useCallback((id: string) => {
    setFavoritos((atual) => {
      const prox = atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id];
      try { localStorage.setItem(local, JSON.stringify({ favoritos: prox })); } catch { /* sem storage */ }
      fetch(`/api/preferencias/${chave}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favoritos: prox }) }).catch(() => {});
      return prox;
    });
  }, [chave, local]);
  return { favoritos, alternar };
}

/**
 * A GAVETA "Filtros" (como no Field): o botão "Filtrar" no alto da lista abre, à direita, a gaveta com a aba Todos (e
 * Favoritos, quando há estrela), um aviso do que a lista mostra, "Pesquisar filtros…" e um cartão por filtro, com a
 * estrela (favorito, fica guardado para a pessoa) e a seta que recolhe. O filtro vale na hora (vai ao endereço); o
 * número no botão diz quantos estão ligados. "Limpar filtros", no rodapé, tira todos.
 */
export function GavetaFiltros({ tela, filtros, navegar, aviso, paramsExtras = [], rotulo = "Filtrar" }: {
  /** O texto do botão ("Filtros" no cabeçalho padrão das listas, components/listagem/cabecalho-lista) */
  rotulo?: string;
  /** A lista (a chave dos favoritos) */
  tela: string;
  filtros: FiltroDef[];
  navegar: Navegar;
  /** O aviso no alto da gaveta (o que a lista mostra por padrão) */
  aviso?: ReactNode;
  /** Outros parâmetros que "Limpar filtros" também tira (a busca, os filtros rápidos) */
  paramsExtras?: string[];
}) {
  const sp = useSearchParams();
  const [aberta, setAberta] = useState(false);
  const [aba, setAba] = useState<"todos" | "favoritos">("todos");
  const [pesquisa, setPesquisa] = useState("");
  const [recolhidos, setRecolhidos] = useState<string[]>([]);
  const { favoritos, alternar } = useFiltrosFavoritos(tela);

  const ativo = (f: FiltroDef) => f.params.some((k) => (sp.get(k) ?? "") !== "");
  const ativos = filtros.filter(ativo).length;
  const algumExtra = paramsExtras.some((k) => (sp.get(k) ?? "") !== "");
  const temFavorito = favoritos.some((id) => filtros.some((f) => f.id === id));
  useEffect(() => { if (!temFavorito && aba === "favoritos") setAba("todos"); }, [temFavorito, aba]);

  const mostrados = useMemo(() => {
    const base = aba === "favoritos"
      ? favoritos.map((id) => filtros.find((f) => f.id === id)).filter((f): f is FiltroDef => !!f)
      : filtros;
    const p = semAcento(pesquisa.trim());
    return p ? base.filter((f) => semAcento(f.label).includes(p)) : base;
  }, [aba, favoritos, filtros, pesquisa]);

  const limparUm = (f: FiltroDef) => navegar(Object.fromEntries(f.params.map((k) => [k, null])));
  const limparTodos = () => navegar(Object.fromEntries([...filtros.flatMap((f) => f.params), ...paramsExtras].map((k) => [k, null])));
  const nadaLigado = !ativos && !algumExtra;

  return (
    <>
      <button
        type="button" onClick={() => setAberta(true)} aria-haspopup="dialog" aria-expanded={aberta} data-abrir-filtros
        className={cn("inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border transition-colors",
          ativos ? "bg-primary-50 border-primary-200 text-primary-700" : "bg-white border-primary-200 text-primary-700 hover:bg-primary-50")}
      >
        <Filter className="w-4 h-4" aria-hidden /> {rotulo}
        {ativos > 0 && <span className="text-[10px] font-bold bg-primary-500 text-white rounded-full min-w-4 h-4 px-1 flex items-center justify-center" data-filtros-ativos>{ativos}</span>}
      </button>
      <Drawer
        aberto={aberta} onFechar={() => setAberta(false)} titulo="Filtros" largura="w-full sm:w-[400px]"
        abas={[{ id: "todos", label: "Todos" }, ...(temFavorito ? [{ id: "favoritos", label: "Favoritos" }] : [])]}
        abaAtiva={aba} onAbaChange={(id) => setAba(id === "favoritos" ? "favoritos" : "todos")}
        rodape={
          <div className="flex items-center justify-between gap-2 w-full">
            <button type="button" onClick={limparTodos} disabled={nadaLigado} title={nadaLigado ? "Nenhum filtro aplicado" : undefined} data-limpar-gaveta
              className="text-sm font-medium text-primary-700 hover:underline disabled:opacity-40 disabled:no-underline">
              Limpar filtros
            </button>
            <button type="button" onClick={() => setAberta(false)} className="btn-primary" data-fechar-gaveta-filtros>Ver a lista</button>
          </div>
        }
      >
        <div className="space-y-3" data-gaveta-filtros={tela}>
          {aviso && (
            <div className="flex gap-2.5 rounded-lg bg-primary-50 px-3 py-2.5 text-sm text-ink" data-aviso-filtros>
              <Info className="w-4 h-4 mt-0.5 shrink-0 text-primary-600" aria-hidden />
              <div>{aviso}</div>
            </div>
          )}
          <label className="relative block">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-primary-600" aria-hidden />
            <input
              type="search" value={pesquisa} onChange={(e) => setPesquisa(e.target.value)} placeholder="Pesquisar filtros…"
              aria-label="Pesquisar filtros" data-pesquisar-filtros
              className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-surface-border bg-white focus:outline-none focus:ring-2 focus:ring-primary-200"
            />
          </label>
          {!mostrados.length && <p className="text-sm text-ink-muted px-1" data-sem-filtro>Nenhum filtro com “{pesquisa}”.</p>}
          {mostrados.map((f) => {
            const fav = favoritos.includes(f.id);
            const recolhido = recolhidos.includes(f.id);
            const ligado = ativo(f);
            return (
              <section key={f.id} className={cn("rounded-xl border bg-white", ligado ? "border-primary-200" : "border-surface-border")} data-cartao-filtro={f.id} data-ligado={ligado || undefined}>
                <div className="flex items-center gap-1 pl-4 pr-2 py-2.5">
                  <h3 className="flex-1 min-w-0 text-sm font-semibold text-ink truncate">{f.label}</h3>
                  {ligado && (
                    <button type="button" onClick={() => limparUm(f)} aria-label={`Tirar o filtro ${f.label}`} title="Tirar este filtro" data-tirar-filtro={f.id}
                      className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt">
                      <X className="w-4 h-4" aria-hidden />
                    </button>
                  )}
                  <button type="button" onClick={() => alternar(f.id)} aria-pressed={fav} data-favoritar-filtro={f.id}
                    aria-label={fav ? `Tirar ${f.label} dos favoritos` : `Marcar ${f.label} como favorito`}
                    title={fav ? "Tirar dos favoritos" : "Favorito: fica na aba Favoritos"}
                    className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt">
                    <Star className={cn("w-4 h-4", fav && "fill-atencao text-atencao")} aria-hidden />
                  </button>
                  <button type="button" onClick={() => setRecolhidos((r) => (recolhido ? r.filter((x) => x !== f.id) : [...r, f.id]))}
                    aria-expanded={!recolhido} aria-label={recolhido ? `Abrir ${f.label}` : `Recolher ${f.label}`} data-recolher-filtro={f.id}
                    className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt">
                    <ChevronDown className={cn("w-4 h-4 transition-transform", !recolhido && "rotate-180")} aria-hidden />
                  </button>
                </div>
                {!recolhido && <div className="px-4 pb-4" data-corpo-filtro={f.id}>{f.render()}</div>}
              </section>
            );
          })}
        </div>
      </Drawer>
    </>
  );
}

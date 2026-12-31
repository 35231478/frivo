"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { BookmarkPlus, ChevronDown, Filter, Info, Pin, Search, Star, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Drawer } from "@/components/ui/drawer";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { chaveFiltros, chaveLocalFiltros, lerFiltrosFavoritos, MAX_FILTROS_SALVOS, type FiltroSalvo, type FiltrosFavoritos } from "@/lib/preferencias";
import { doFiltroSalvo, periodoParaSalvar } from "@/lib/periodo";
import { toast } from "@/components/ui/avisos";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

type Navegar = (m: Record<string, string | null>) => void;
const MSG_NAO_GUARDOU = "Filtro guardado só neste navegador. Tente de novo com conexão.";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** As leituras a caminho: o menu existe duas vezes na página (o lateral e o do celular) e pedia a mesma preferência duas vezes */
const lendo = new Map<string, Promise<{ valor?: unknown } | null>>();
function lerPreferencia(chave: string, dono: string): Promise<{ valor?: unknown } | null> {
  const ja = lendo.get(dono);
  if (ja) return ja;
  const p = fetch(`/api/preferencias/${chave}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).finally(() => { if (lendo.get(dono) === p) lendo.delete(dono); });
  lendo.set(dono, p);
  return p;
}

/**
 * O que a pessoa guardou dos filtros desta lista (a estrela e os Salvos): o navegador responde na hora e o servidor vem
 * por trás (a mesma rota das preferências das tabelas, chave "filtros:<tela>"); cada mudança grava nos dois.
 */
export function useFiltrosFavoritos(tela: string) {
  const { usuarioId } = usePermissoes();
  const chave = chaveFiltros(tela);
  const local = chaveLocalFiltros(tela, usuarioId);
  const [guardado, setGuardado] = useState<FiltrosFavoritos>({ favoritos: [] });
  const agora = useRef(guardado);
  const por = useCallback((v: FiltrosFavoritos) => {
    agora.current = v;
    setGuardado(v);
    try { localStorage.setItem(local, JSON.stringify(v)); } catch { /* sem storage */ }
  }, [local]);
  useEffect(() => {
    let vivo = true;
    let lido: FiltrosFavoritos = { favoritos: [] };
    try { const raw = localStorage.getItem(local); if (raw) lido = lerFiltrosFavoritos(JSON.parse(raw)); } catch { /* sem storage */ }
    agora.current = lido;
    setGuardado(lido);
    lerPreferencia(chave, local).then((j) => {
      // A pessoa já mexeu antes de o servidor responder: vale o que ela fez
      if (vivo && j?.valor && agora.current === lido) por(lerFiltrosFavoritos(j.valor));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [chave, local, por]);
  const gravar = useCallback((v: FiltrosFavoritos) => {
    por(v);
    // Quem abrir depois desta gravação lê de novo
    lendo.delete(local);
    fetch(`/api/preferencias/${chave}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) })
      .then((r) => { if (!r.ok) toast(MSG_NAO_GUARDOU, "erro"); }).catch(() => toast(MSG_NAO_GUARDOU, "erro"));
  }, [chave, local, por]);
  const alternar = useCallback((id: string) => {
    const { favoritos } = agora.current;
    gravar({ ...agora.current, favoritos: favoritos.includes(id) ? favoritos.filter((x) => x !== id) : [...favoritos, id] });
  }, [gravar]);
  /** O mesmo nome (sem ligar para acento e maiúscula) troca a combinação que existia */
  const salvar = useCallback((novo: FiltroSalvo) => {
    const outros = (agora.current.salvos ?? []).filter((s) => semAcento(s.nome) !== semAcento(novo.nome));
    const { abrirCom, ...resto } = agora.current;
    gravar({ ...resto, salvos: [...outros, novo], ...(abrirCom && { abrirCom: semAcento(abrirCom) === semAcento(novo.nome) ? novo.nome : abrirCom }) });
  }, [gravar]);
  const removerSalvo = useCallback((nome: string) => {
    const { abrirCom, ...resto } = agora.current;
    gravar({ ...resto, salvos: (resto.salvos ?? []).filter((s) => s.nome !== nome), ...(abrirCom && abrirCom !== nome && { abrirCom }) });
  }, [gravar]);
  /** O filtro salvo com que a lista abre; o mesmo de novo = volta a abrir no padrão */
  const alternarAbrirCom = useCallback((nome: string) => {
    const { abrirCom, ...resto } = agora.current;
    gravar({ ...resto, ...(abrirCom !== nome && { abrirCom: nome }) });
  }, [gravar]);
  return { favoritos: guardado.favoritos, salvos: guardado.salvos ?? [], abrirCom: guardado.abrirCom, alternar, salvar, removerSalvo, alternarAbrirCom };
}

/**
 * A GAVETA "Filtros", o jeito do Field, uma só para todo o OPERACIONAL (OS, Atividades, Agenda, Contratos, Equipamentos,
 * Veículos, Colaboradores, Ocorrências, Mapa, Linha do tempo…): o botão "Filtrar" abre, à direita, a gaveta com as abas
 * Todos e Salvos, "Pesquisar filtros…" e um cartão por filtro, com a estrela (favorito: sobe para o topo e fica guardado
 * para a pessoa) e a seta que recolhe. O marcador no alto guarda com um nome os filtros ligados; na aba Salvos, um
 * toque aplica. O filtro vale na hora; o número no botão diz quantos estão ligados. "Limpar filtros", no rodapé, tira
 * todos. Financeiro, Vendas, Compras e os cadastros usam o MaisFiltros (components/listagem/mais-filtros).
 */
export function GavetaFiltros({ tela, filtros, navegar, aviso, paramsExtras = [], paramsPeriodo = [], abreCom = false, valores, className }: {
  /** A lista (a chave da estrela e dos Salvos) */
  tela: string;
  filtros: FiltroDef[];
  navegar: Navegar;
  /** O aviso no alto da gaveta (o que a lista mostra por padrão) */
  aviso?: ReactNode;
  /** Outros parâmetros que "Limpar filtros" também tira (a busca, os filtros rápidos) */
  paramsExtras?: string[];
  /** Os parâmetros do período da lista: vão no filtro salvo, mas não contam como filtro nem saem no "Limpar filtros" */
  paramsPeriodo?: string[];
  /** A lista lembra os filtros (useFiltrosLembrados): o filtro salvo pode ser o de abertura */
  abreCom?: boolean;
  /** Os valores de agora, nas telas que guardam o filtro nelas mesmas (Mapa, Linha do tempo, Agenda). Sem: o endereço */
  valores?: Record<string, string>;
  className?: string;
}) {
  const sp = useSearchParams();
  const valor = (k: string) => (valores ? valores[k] : sp.get(k)) ?? "";
  const [aberta, setAberta] = useState(false);
  const [aba, setAba] = useState<"todos" | "salvos">("todos");
  const [pesquisa, setPesquisa] = useState("");
  const [recolhidos, setRecolhidos] = useState<string[]>([]);
  const [nome, setNome] = useState<string | null>(null);
  const { favoritos, salvos, abrirCom, alternar, salvar, removerSalvo, alternarAbrirCom } = useFiltrosFavoritos(tela);

  const ativo = (f: FiltroDef) => f.params.some((k) => valor(k) !== "") && f.etiqueta?.() !== null;
  const ativos = filtros.filter(ativo).length;
  const params = [...new Set([...filtros.flatMap((f) => f.params), ...paramsExtras])];
  const ligados = Object.fromEntries(params.map((k) => [k, valor(k)]).filter(([, v]) => v !== ""));
  const nadaLigado = !Object.keys(ligados).length;
  const cheio = salvos.length >= MAX_FILTROS_SALVOS;

  // Os favoritos primeiro, na ordem em que a pessoa marcou; depois os outros, na ordem da tela
  const mostrados = useMemo(() => {
    const base = [
      ...favoritos.map((id) => filtros.find((f) => f.id === id)).filter((f): f is FiltroDef => !!f),
      ...filtros.filter((f) => !favoritos.includes(f.id)),
    ];
    const p = semAcento(pesquisa.trim());
    return p ? base.filter((f) => semAcento(f.label).includes(p)) : base;
  }, [favoritos, filtros, pesquisa]);

  const limparUm = (f: FiltroDef) => navegar(Object.fromEntries(f.params.map((k) => [k, null])));
  const limparTodos = () => navegar(Object.fromEntries(params.map((k) => [k, null])));
  function guardar(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    const n = (nome ?? "").trim();
    if (!n || nadaLigado) return;
    salvar({ nome: n, params: { ...ligados, ...periodoParaSalvar(Object.fromEntries(paramsPeriodo.map((k) => [k, valor(k)]))) } });
    setNome(null);
    setAba("salvos");
  }
  function aplicarSalvo(s: FiltroSalvo) {
    // O salvo sem período (guardado no padrão, ou de antes do período entrar) volta ao período padrão da lista
    const p = doFiltroSalvo(s.params);
    navegar(Object.fromEntries([...params, ...paramsPeriodo].map((k) => [k, p[k] ?? null])));
    setAberta(false);
  }
  const porQueNaoSalva = nadaLigado ? "Nenhum filtro aplicado" : cheio ? `Limite de ${MAX_FILTROS_SALVOS} filtros salvos` : null;
  const botaoDoCartao = "p-1.5 max-lg:p-3.5 max-lg:-my-2 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt";

  return (
    <>
      <button
        type="button" onClick={() => setAberta(true)} aria-haspopup="dialog" aria-expanded={aberta} data-abrir-filtros
        className={cn("shrink-0 inline-flex items-center gap-1.5 h-9 max-lg:min-h-11 px-3 rounded-lg text-sm font-semibold border transition-colors whitespace-nowrap",
          ativos ? "bg-primary-50 border-primary-200 text-primary-700" : "bg-white border-primary-200 text-primary-700 hover:bg-primary-50", className)}
      >
        <Filter className="w-4 h-4" aria-hidden /> Filtrar
        {ativos > 0 && <span className="text-[10px] font-bold bg-primary-500 text-white rounded-full min-w-4 h-4 px-1 flex items-center justify-center" data-filtros-ativos>{ativos}</span>}
      </button>
      <Drawer
        aberto={aberta} onFechar={() => { setAberta(false); setNome(null); }} titulo="Filtros" largura="w-full sm:w-[400px]"
        // O filtro vale na hora: não há o que perder ao fechar
        alteracoesNaoSalvas={false}
        acoes={
          <button type="button" onClick={() => setNome("")} disabled={!!porQueNaoSalva} aria-label="Salvar filtros" title={porQueNaoSalva ?? "Salvar filtros"} data-salvar-filtros
            className={cn(botaoDoCartao, "disabled:opacity-40")}>
            <BookmarkPlus className="w-5 h-5" aria-hidden />
          </button>
        }
        abas={[{ id: "todos", label: "Todos" }, { id: "salvos", label: "Salvos" }]}
        abaAtiva={aba} onAbaChange={(id) => setAba(id === "salvos" ? "salvos" : "todos")}
        rodape={
          <div className="flex items-center justify-between gap-2 w-full">
            <button type="button" onClick={limparTodos} disabled={nadaLigado} title={nadaLigado ? "Nenhum filtro aplicado" : undefined} data-limpar-gaveta
              className="max-lg:min-h-11 text-sm font-medium text-primary-700 hover:underline disabled:opacity-40 disabled:no-underline">
              Limpar filtros
            </button>
            <button type="button" onClick={() => setAberta(false)} className="btn-primary" data-fechar-gaveta-filtros>Ver a lista</button>
          </div>
        }
      >
        <div className="space-y-3" data-gaveta-filtros={tela}>
          {nome !== null && (
            <form onSubmit={guardar} className="flex items-end gap-2 rounded-xl border border-primary-200 bg-primary-50/50 p-3" data-nome-filtros>
              <label className="flex-1 min-w-0 flex flex-col gap-1">
                <span className="text-xs font-medium text-ink-muted">Nome</span>
                <input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} className="input-base h-9" data-campo-nome-filtros />
              </label>
              <button type="button" onClick={() => setNome(null)} className="btn-secondary h-9">Cancelar</button>
              <button type="submit" disabled={!nome.trim() || nadaLigado} className="btn-primary h-9" data-confirmar-salvar-filtros>Salvar</button>
            </form>
          )}
          {aba === "salvos" ? (
            salvos.length === 0 ? <PrimeiraVez compacto frase="Nenhum filtro salvo." data-sem-salvos /> : (
              <ul className="space-y-2" data-filtros-salvos>
                {salvos.map((s) => (
                  <li key={s.nome} className="flex items-center gap-1 rounded-xl border border-surface-border bg-white pr-2" data-filtro-salvo={s.nome}>
                    <button type="button" onClick={() => aplicarSalvo(s)} className="flex-1 min-w-0 truncate px-4 py-3 text-left text-sm font-semibold text-ink hover:text-primary-700" data-aplicar-salvo>
                      {s.nome}
                    </button>
                    {abreCom && (
                      <button type="button" onClick={() => alternarAbrirCom(s.nome)} aria-pressed={abrirCom === s.nome} data-abrir-com
                        aria-label={abrirCom === s.nome ? `Não abrir mais a lista com ${s.nome}` : `Abrir a lista com ${s.nome}`}
                        title={abrirCom === s.nome ? "A lista abre com este filtro" : "Abrir a lista com este filtro"} className={botaoDoCartao}>
                        <Pin className={cn("w-4 h-4", abrirCom === s.nome && "fill-primary-500 text-primary-600")} aria-hidden />
                      </button>
                    )}
                    <button type="button" onClick={() => removerSalvo(s.nome)} aria-label={`Remover o filtro ${s.nome}`} title="Remover" className={botaoDoCartao} data-remover-salvo>
                      <Trash2 className="w-4 h-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <>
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
              {!mostrados.length && <SemResultado compacto busca={pesquisa} rotulo="Limpar pesquisa" onLimpar={() => setPesquisa("")} data-sem-filtro />}
              {mostrados.map((f) => {
                const fav = favoritos.includes(f.id);
                const recolhido = recolhidos.includes(f.id);
                const ligado = ativo(f);
                return (
                  <section key={f.id} className={cn("rounded-xl border bg-white", ligado ? "border-primary-200" : "border-surface-border")} data-cartao-filtro={f.id} data-ligado={ligado || undefined}>
                    <div className="flex items-center gap-1 pl-4 pr-2 py-2.5">
                      <h3 className="flex-1 min-w-0 text-sm font-semibold text-ink truncate">{f.label}</h3>
                      {ligado && (
                        <button type="button" onClick={() => limparUm(f)} aria-label={`Remover o filtro ${f.label}`} title="Remover o filtro" data-tirar-filtro={f.id} className={botaoDoCartao}>
                          <X className="w-4 h-4" aria-hidden />
                        </button>
                      )}
                      <button type="button" onClick={() => alternar(f.id)} aria-pressed={fav} data-favoritar-filtro={f.id}
                        aria-label={fav ? `Desmarcar ${f.label} como favorito` : `Marcar ${f.label} como favorito`}
                        title={fav ? "Desmarcar favorito" : "Marcar como favorito: sobe para o topo"} className={botaoDoCartao}>
                        <Star className={cn("w-4 h-4", fav && "fill-atencao text-atencao")} aria-hidden />
                      </button>
                      <button type="button" onClick={() => setRecolhidos((r) => (recolhido ? r.filter((x) => x !== f.id) : [...r, f.id]))}
                        aria-expanded={!recolhido} aria-label={recolhido ? `Abrir ${f.label}` : `Recolher ${f.label}`} data-recolher-filtro={f.id} className={botaoDoCartao}>
                        <ChevronDown className={cn("w-4 h-4 transition-transform", !recolhido && "rotate-180")} aria-hidden />
                      </button>
                    </div>
                    {!recolhido && <div className="px-4 pb-4" data-corpo-filtro={f.id}>{f.render()}</div>}
                  </section>
                );
              })}
            </>
          )}
        </div>
      </Drawer>
    </>
  );
}

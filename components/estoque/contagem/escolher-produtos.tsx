"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { Button } from "@/components/ui/button";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";

export interface ProdutoEscolhido { id: string; nome: string; codigo: number | null; sku: string | null; unidade: string; categoria: string | null }
interface Resposta { itens: ProdutoEscolhido[]; total: number; pagina: number; porPagina: number }

const n = (v: number) => v.toLocaleString("pt-BR");
const adicionados = (q: number) => `${n(q)} ${q === 1 ? "produto adicionado" : "produtos adicionados"}`;

/** Os produtos do inventário: pesquisar, filtrar por categoria e marcar um a um, ou adicionar todos os do filtro de uma vez */
export function EscolherProdutos({ categorias, escolhidos, onEscolher }: {
  categorias: { id: string; nome: string }[]; escolhidos: Map<string, ProdutoEscolhido>; onEscolher: (m: Map<string, ProdutoEscolhido>) => void;
}) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState({ q: "", categoria: "", pagina: 1, soEscolhidos: false });
  const [lista, setLista] = useState<Resposta | null>(null);
  const [falha, setFalha] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [todos, setTodos] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const vez = useRef(0);

  useEffect(() => { const t = setTimeout(() => setFiltro((f) => (f.q === busca.trim() ? f : { ...f, q: busca.trim(), pagina: 1 })), 300); return () => clearTimeout(t); }, [busca]);
  const url = (extra: Record<string, string>) => `/api/estoque/contagens/produtos?${new URLSearchParams({ q: filtro.q, categoria: filtro.categoria, ...extra })}`;
  async function ler(endereco: string): Promise<Resposta | null> {
    const r = await fetch(endereco, { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setFalha(j.erro ?? "Não foi possível carregar os produtos. Tente de novo."); return null; }
    setFalha("");
    return j;
  }
  useEffect(() => {
    const minha = ++vez.current;
    setCarregando(true);
    void ler(url({ pagina: String(filtro.pagina) })).then((r) => { if (minha !== vez.current) return; if (r) setLista(r); setCarregando(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtro.q, filtro.categoria, filtro.pagina, tentativa]);

  const marcar = (p: ProdutoEscolhido) => { const m = new Map(escolhidos); if (m.has(p.id)) m.delete(p.id); else m.set(p.id, p); onEscolher(m); };
  async function adicionarTodos() {
    setTodos(true);
    const r = await ler(url({ todos: "1" }));
    setTodos(false);
    if (!r) return;
    const m = new Map(escolhidos);
    for (const p of r.itens) m.set(p.id, p);
    onEscolher(m);
    if (r.itens.length < r.total) toast(`Entraram os primeiros ${n(r.itens.length)} de ${n(r.total)}. Crie outro inventário para os demais.`, "erro");
  }
  const POR = lista?.porPagina ?? 50;
  const daBusca = [...escolhidos.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const paginaEscolhidos = Math.min(filtro.pagina, Math.max(1, Math.ceil(daBusca.length / POR)));
  const visiveis = filtro.soEscolhidos ? daBusca.slice((paginaEscolhidos - 1) * POR, paginaEscolhidos * POR) : lista?.itens ?? [];
  const total = filtro.soEscolhidos ? daBusca.length : lista?.total ?? 0;

  return (
    <div className="space-y-3" data-escolher-produtos>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
          <Input value={busca} onChange={(e) => { setBusca(e.target.value); setFiltro((f) => ({ ...f, soEscolhidos: false })); }} className="pl-9" placeholder="Pesquisar produtos" aria-label="Pesquisar por nome, SKU ou código" data-busca-produtos />
        </div>
        <div className="w-full sm:w-56">
          <Select value={filtro.categoria} onChange={(e) => setFiltro((f) => ({ ...f, categoria: e.target.value, pagina: 1, soEscolhidos: false }))} aria-label="Categoria" data-filtro-categoria>
            <option value="">Todas as categorias</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            <option value="sem">Sem categoria</option>
          </Select>
        </div>
        <Button type="button" variant="secondary" onClick={() => void adicionarTodos()} loading={todos} disabled={!lista?.total} data-adicionar-todos>
          Adicionar todos{lista?.total ? ` (${n(lista.total)})` : ""}
        </Button>
        {carregando && <Loader2 className="w-4 h-4 animate-spin text-ink-muted" aria-label="Carregando" />}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-surface-alt px-3 py-2 text-sm" data-barra-produtos>
        <span className="font-semibold text-ink" role="status" data-total-escolhidos>{adicionados(escolhidos.size)}</span>
        {escolhidos.size > 0 && (
          <>
            <button type="button" className="text-primary-600 hover:underline" onClick={() => setFiltro((f) => ({ ...f, soEscolhidos: !f.soEscolhidos, pagina: 1 }))} data-ver-escolhidos>
              {filtro.soEscolhidos ? "Ver todos os produtos" : "Ver adicionados"}
            </button>
            <button type="button" className="text-primary-600 hover:underline" onClick={() => { onEscolher(new Map()); setFiltro((f) => ({ ...f, soEscolhidos: false, pagina: 1 })); }} data-limpar-escolhidos>Remover todos</button>
          </>
        )}
      </div>
      {falha && lista && <p role="alert" className="text-sm text-atrasado">{falha}</p>}
      <div className="border border-surface-border rounded-card overflow-hidden">
        <div className="hidden sm:grid grid-cols-[2.5rem_7rem_minmax(0,1fr)_12rem_4rem] gap-3 px-3 py-2 bg-surface-alt text-xs font-semibold text-ink-muted" aria-hidden>
          <span /><span>SKU</span><span>Produto</span><span>Categoria</span><span>U.M</span>
        </div>
        {falha && !lista && !carregando && <ErroAoCarregar compacto oque="os produtos" motivo={falha} onTentar={() => { setFalha(""); setTentativa((v) => v + 1); }} />}
        <ul className="divide-y divide-surface-border" data-lista-produtos>
          {visiveis.map((p) => (
            <li key={p.id}>
              <label className="grid grid-cols-[2.5rem_minmax(0,1fr)] sm:grid-cols-[2.5rem_7rem_minmax(0,1fr)_12rem_4rem] gap-x-3 items-center px-3 py-2 min-h-11 text-sm cursor-pointer hover:bg-surface-alt">
                <input type="checkbox" className="w-5 h-5 row-span-2 sm:row-span-1" checked={escolhidos.has(p.id)} onChange={() => marcar(p)} data-produto-inventario={p.id} />
                <span className="hidden sm:block truncate text-ink-muted">{p.sku || p.codigo || "—"}</span>
                <span className="min-w-0 truncate text-ink" title={p.nome}>{p.nome}</span>
                <span className="col-start-2 sm:col-start-auto truncate text-xs sm:text-sm text-ink-muted"><span className="sm:hidden">{p.sku || p.codigo ? `${p.sku || p.codigo} · ` : ""}{p.unidade} · </span>{p.categoria ?? "Sem categoria"}</span>
                <span className="hidden sm:block text-ink-muted">{p.unidade}</span>
              </label>
            </li>
          ))}
          {lista && visiveis.length === 0 && <li data-sem-produtos>{busca || filtro.categoria || filtro.soEscolhidos
            ? <SemResultado busca={busca} onLimpar={() => { setBusca(""); setFiltro((f) => ({ ...f, categoria: "", soEscolhidos: false, pagina: 1 })); }} />
            : <PrimeiraVez frase="Nenhum produto controla estoque." acao={<AcaoVazio rotulo="Novo produto" href="/estoque/produtos?novo=1" />} />}</li>}
        </ul>
        {total > POR && (
          <div className="px-3 py-2 border-t border-surface-border bg-surface-alt/40 flex items-center justify-between gap-3 text-sm text-ink-muted" data-paginas-produtos>
            <span>{n(total)} produtos</span>
            <span className="flex items-center gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={filtro.pagina <= 1} onClick={() => setFiltro((f) => ({ ...f, pagina: f.pagina - 1 }))} data-pagina-anterior>Anterior</Button>
              <span className="tabular-nums">{filtro.soEscolhidos ? paginaEscolhidos : lista?.pagina ?? 1} de {Math.ceil(total / POR)}</span>
              <Button type="button" size="sm" variant="secondary" disabled={filtro.pagina >= Math.ceil(total / POR)} onClick={() => setFiltro((f) => ({ ...f, pagina: f.pagina + 1 }))} data-pagina-seguinte>Seguinte</Button>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

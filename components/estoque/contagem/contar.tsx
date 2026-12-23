"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, CloudOff, Loader2, Plus, ScanLine, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { confirmar as confirmarCasa, toast } from "@/components/ui/avisos";
import { formatarQtd } from "@/lib/estoque/regras";
import {
  chaveDados, chaveFila, confirmar, enfileirar, filtrarItens, itemDoCodigo, lerQuantidade, loteDaFila, progresso, proximoAContar, quantidadeVista,
  type Fila, type ItemParaContar,
} from "@/lib/estoque/contagem-fila";
import { LeitorCodigo } from "@/components/estoque/contagem/leitor-codigo";
import { CancelarContagem } from "@/components/estoque/contagem/acoes-contagem";
import { SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

interface Dados { numero: string; local: string; categoria: string | null; situacao: string; recontagem: boolean; itens: ItemParaContar[] }
interface ProdutoBusca { id: string; nome: string; codigo: number | null; gtin: string | null; unidade: string }

const ler = <T,>(k: string, padrao: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : padrao; } catch { return padrao; } };
const gravar = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem espaço: segue só na memória */ } };

/**
 * CONTAR (celular, às cegas): busca por nome/código ou lê o código de barras, digita a quantidade e vai para o próximo.
 * Cada item vai para a fila do aparelho e sobe sozinho (sem sinal, espera); pode parar e continuar depois. Produto fora
 * da lista: "Incluir". Nunca mostra o saldo do sistema.
 */
/** `podeCancelar`: quem aprova contagem cancela daqui também, com o motivo (anotações 01/12, F) */
export function Contar({ contagemId, voltar, podeCancelar = false }: { contagemId: string; voltar: string; podeCancelar?: boolean }) {
  const router = useRouter();
  const [dados, setDados] = useState<Dados | null>(null);
  const [fila, setFila] = useState<Fila>({});
  const [busca, setBusca] = useState("");
  const [atual, setAtual] = useState<ItemParaContar | null>(null);
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState("");
  const [online, setOnline] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [leitor, setLeitor] = useState(false);
  const [paraIncluir, setParaIncluir] = useState<ProdutoBusca[] | null>(null);
  const [soFaltam, setSoFaltam] = useState(true);
  const [falhaCarga, setFalhaCarga] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const entrada = useRef<HTMLInputElement>(null);
  const filaRef = useRef(fila);
  filaRef.current = fila;

  // Abre: a fila do aparelho primeiro; os dados do servidor (ou a cópia guardada, sem sinal)
  useEffect(() => {
    setFila(ler<Fila>(chaveFila(contagemId), {}));
    const copia = ler<Dados | null>(chaveDados(contagemId), null);
    if (copia) setDados(copia);
    fetch(`/api/estoque/contagens/${contagemId}?para=contar`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { if (r.status !== 0) setFalhaCarga(j.erro ?? "Não foi possível abrir a contagem. Tente de novo."); return; }
        setDados(j); gravar(chaveDados(contagemId), j);
      })
      .catch(() => { if (!copia) setFalhaCarga("Sem sinal e sem cópia desta contagem no aparelho."); });
  }, [contagemId, tentativa]);

  const mudarFila = useCallback((f: Fila) => { setFila(f); gravar(chaveFila(contagemId), f); }, [contagemId]);

  /** Sobe a fila (em lote). Confirmado sai do aparelho; o que foi recontado no meio fica para a próxima. */
  const sincronizar = useCallback(async () => {
    const lote = loteDaFila(filaRef.current);
    if (!lote.length || !navigator.onLine) return true;
    setEnviando(true);
    try {
      const r = await fetch(`/api/estoque/contagens/${contagemId}/itens`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens: lote }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        // A contagem foi concluída/cancelada por outro caminho: não adianta insistir
        if (r.status === 409 || r.status === 404) { setErro(j.erro ?? "A contagem não aceita mais contagem."); }
        return false;
      }
      const f = confirmar(filaRef.current, lote);
      mudarFila(f);
      setDados((d) => {
        if (!d) return d;
        const enviados = new Map(lote.map((l) => [l.produtoId, l.quantidade]));
        const nd = { ...d, itens: d.itens.map((i) => (enviados.has(i.produtoId) ? { ...i, quantidade: enviados.get(i.produtoId)!, recontar: false } : i)) };
        gravar(chaveDados(contagemId), nd);
        return nd;
      });
      return Object.keys(f).length === 0;
    } catch { return false; } finally { setEnviando(false); }
  }, [contagemId, mudarFila]);

  useEffect(() => {
    const on = () => { setOnline(true); void sincronizar(); };
    const off = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    const t = setInterval(() => { if (Object.keys(filaRef.current).length) void sincronizar(); }, 15_000);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); clearInterval(t); };
  }, [sincronizar]);

  const itens = dados?.itens ?? [];
  const prog = progresso(itens, fila);
  const pendentes = Object.keys(fila).length;
  const lista = useMemo(() => {
    const achados = filtrarItens(itens, busca);
    return busca || !soFaltam ? achados : achados.filter((i) => quantidadeVista(i, fila) == null);
  }, [itens, busca, soFaltam, fila]);

  function abrirItem(i: ItemParaContar) {
    setAtual(i); setErro(""); setParaIncluir(null);
    const q = quantidadeVista(i, fila);
    setValor(q == null ? "" : String(q).replace(".", ","));
    setTimeout(() => entrada.current?.focus(), 30);
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!atual) return;
    const q = lerQuantidade(valor);
    if (q == null) { setErro("Quantidade inválida. Confira o campo."); return; }
    const f = enfileirar(fila, { produtoId: atual.produtoId, quantidade: q, contadoEm: new Date().toISOString() });
    mudarFila(f);
    if (!itens.some((i) => i.produtoId === atual.produtoId)) setDados((d) => (d ? { ...d, itens: [...d.itens, atual] } : d));
    filaRef.current = f;
    void sincronizar();
    setBusca("");
    const prox = proximoAContar(itens, f, atual.produtoId);
    if (prox) abrirItem(prox); else { setAtual(null); toast("Todos contados."); }
  }

  async function procurar(q: string) {
    const t = q.trim();
    if (!t) return;
    const achado = itemDoCodigo(itens, t);
    if (achado) { setBusca(""); abrirItem(achado); return; }
    if (filtrarItens(itens, t).length) { setBusca(t); return; }
    if (!navigator.onLine) { setBusca(t); setParaIncluir([]); return; }
    const r = await fetch(`/api/estoque/contagens/${contagemId}/itens?q=${encodeURIComponent(t)}`).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => ({})) : {};
    setBusca(t); setParaIncluir(j.produtos ?? []);
  }

  async function concluir() {
    if (pendentes && !(await sincronizar())) { toast(online ? "Ainda há itens para enviar. Tente de novo." : "Sem sinal: os itens contados estão no aparelho. Conclua com sinal.", "erro"); return; }
    const faltam = prog.faltam === 1 ? "1 produto não contado fica" : `${prog.faltam} produtos não contados ficam`;
    const msg = prog.faltam ? `${faltam} fora do ajuste. Concluir?` : "Concluir a contagem?";
    if (!(await confirmarCasa({ mensagem: msg, confirmarTexto: "Concluir" }))) return;
    const r = await fetch(`/api/estoque/contagens/${contagemId}/concluir`, { method: "POST" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { toast(j.erro ?? "Sem sinal. Tente de novo.", "erro"); return; }
    try { localStorage.removeItem(chaveFila(contagemId)); localStorage.removeItem(chaveDados(contagemId)); } catch { /* nada */ }
    toast("Contagem concluída.");
    router.push(voltar);
    router.refresh();
  }

  if (falhaCarga && !dados) return <ErroAoCarregar onde="app" oque="a contagem" motivo={falhaCarga} onTentar={() => { setFalhaCarga(""); setTentativa((n) => n + 1); }} />;
  if (!dados) return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ink-muted" /></div>;
  const aberta = dados.situacao === "ABERTA";

  return (
    <div className="max-w-lg mx-auto space-y-3 pb-28" data-contar data-situacao={dados.situacao}>
      <div className="flex items-center gap-2">
        <a href={voltar} aria-label="Voltar" className="touch-target inline-flex items-center justify-center text-ink-muted"><ArrowLeft className="w-5 h-5" /></a>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink truncate">{dados.numero} · {dados.local}{dados.categoria ? ` · ${dados.categoria}` : ""}</p>
          <p className="text-xs text-ink-muted" data-progresso>{prog.contados}/{prog.total} contados{dados.recontagem ? " · recontagem" : ""}</p>
        </div>
        {(!online || pendentes > 0) && (
          <span className="inline-flex items-center gap-1 text-xs text-atencao-texto" data-fila={pendentes}>
            {!online ? <CloudOff className="w-4 h-4" /> : enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {pendentes} a enviar
          </span>
        )}
      </div>

      {!aberta && <p className="rounded-card bg-surface-alt px-3 py-2 text-sm text-ink-muted">Esta contagem não está mais aberta.</p>}

      {aberta && podeCancelar && (
        <div className="flex justify-end" data-cancelar-contar>
          <CancelarContagem id={contagemId} numero={dados.numero} depois={voltar} compacto />
        </div>
      )}

      {aberta && atual && (
        <form onSubmit={salvar} className="card p-4 space-y-3 sticky top-0 z-10" data-item-atual={atual.produtoId}>
          <div>
            <p className="font-semibold text-ink leading-snug">{atual.nome}</p>
            <p className="text-xs text-ink-muted">{[atual.codigo != null && `SKU ${atual.codigo}`, atual.gtin, atual.unidade].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex gap-2">
            <input ref={entrada} inputMode="decimal" enterKeyHint="next" value={valor} onChange={(e) => { setValor(e.target.value); setErro(""); }}
              aria-label={`Quantidade (${atual.unidade})`} placeholder={atual.unidade} data-quantidade
              className={cn("min-w-0 flex-1 rounded-lg border px-3 text-2xl font-semibold text-ink h-14 focus:outline-none focus:ring-4 focus:ring-acento/15", erro ? "border-atrasado" : "border-surface-campo")} />
            <button type="submit" className="rounded-lg bg-primary-500 text-white px-4 h-14 font-semibold inline-flex items-center gap-1" data-salvar>
              <Check className="w-5 h-5" /> Próximo
            </button>
          </div>
          {erro && <p role="alert" className="text-sm text-atrasado">{erro}</p>}
          <button type="button" onClick={() => setAtual(null)} className="text-xs text-ink-muted underline">Fechar</button>
        </form>
      )}

      {aberta && (
        <form onSubmit={(e) => { e.preventDefault(); void procurar(busca); }} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={busca} onChange={(e) => { setBusca(e.target.value); setParaIncluir(null); }} enterKeyHint="search" placeholder="Nome ou código" aria-label="Pesquisar produto" data-busca
              className="w-full h-12 rounded-lg border border-surface-campo pl-9 pr-3 text-base focus:outline-none focus:ring-4 focus:ring-acento/15" />
          </div>
          <button type="button" onClick={() => setLeitor(true)} aria-label="Ler código de barras" className="h-12 w-12 rounded-lg border border-surface-border inline-flex items-center justify-center" data-abrir-leitor>
            <ScanLine className="w-5 h-5" />
          </button>
        </form>
      )}

      {aberta && !busca && (
        <div className="flex gap-1 p-1 bg-surface-alt rounded-lg text-sm font-semibold" role="tablist">
          <button type="button" role="tab" aria-selected={soFaltam} onClick={() => setSoFaltam(true)} className={cn("flex-1 py-1.5 rounded-md", soFaltam ? "bg-white shadow-sm text-ink" : "text-ink-muted")}>Faltam {prog.faltam}</button>
          <button type="button" role="tab" aria-selected={!soFaltam} onClick={() => setSoFaltam(false)} className={cn("flex-1 py-1.5 rounded-md", !soFaltam ? "bg-white shadow-sm text-ink" : "text-ink-muted")}>Todos {prog.total}</button>
        </div>
      )}

      <ul className="card divide-y divide-surface-border overflow-hidden" data-lista-contar>
        {lista.map((i) => {
          const q = quantidadeVista(i, fila);
          return (
            <li key={i.produtoId}>
              <button type="button" disabled={!aberta} onClick={() => abrirItem(i)} data-item={i.produtoId}
                className={cn("w-full flex items-center gap-3 px-4 py-3 text-left touch-target", atual?.produtoId === i.produtoId && "bg-acento/5")}>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink truncate">{i.nome}</span>
                  <span className="block text-xs text-ink-muted">{[i.codigo != null && `SKU ${i.codigo}`, i.recontar && "recontar", i.incluido && "incluído"].filter(Boolean).join(" · ") || i.unidade}</span>
                </span>
                <span className={cn("text-sm font-semibold tabular-nums", q == null ? "text-ink-subtle" : "text-ink")} data-contado={q ?? ""}>
                  {q == null ? "—" : `${formatarQtd(q)} ${i.unidade}`}{fila[i.produtoId] && <span className="sr-only"> (a enviar)</span>}
                </span>
              </button>
            </li>
          );
        })}
        {lista.length === 0 && !paraIncluir && <li className="px-4 py-6 text-center text-sm text-ink-muted">{busca ? "Nada na lista. Toque em buscar para incluir." : "Todos contados."}</li>}
      </ul>

      {paraIncluir && (
        <div className="card p-3 space-y-2" data-incluir>
          <p className="text-xs font-semibold text-ink-muted">Fora da lista</p>
          {paraIncluir.length === 0 && ((online
            ? <SemResultado compacto busca={busca} rotulo="Limpar pesquisa" onLimpar={() => { setBusca(""); setParaIncluir(null); }} />
            : <p className="px-4 py-3 text-sm text-ink-muted">Sem sinal para buscar fora da lista.</p>))}
          {paraIncluir.map((p) => (
            <button key={p.id} type="button" data-incluir-produto={p.id}
              onClick={() => abrirItem({ produtoId: p.id, nome: p.nome, codigo: p.codigo, gtin: p.gtin, unidade: p.unidade, quantidade: null, incluido: true })}
              className="w-full flex items-center gap-2 rounded-lg border border-surface-border px-3 py-2 text-left text-sm touch-target">
              <Plus className="w-4 h-4 text-ink-muted" /> <span className="flex-1 truncate">{p.nome}</span><span className="text-xs text-ink-muted">{p.unidade}</span>
            </button>
          ))}
        </div>
      )}

      {aberta && (
        <div className="fixed bottom-[calc(4rem+var(--area-segura-baixo))] lg:bottom-0 inset-x-0 z-20 bg-white border-t border-surface-border p-3 lg:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={concluir} className="w-full max-w-lg mx-auto block rounded-lg bg-primary-500 text-white h-12 font-semibold" data-concluir>
            Concluir contagem
          </button>
        </div>
      )}

      {leitor && <LeitorCodigo onFechar={() => setLeitor(false)} onLer={(c) => { setLeitor(false); void procurar(c); }} />}
    </div>
  );
}

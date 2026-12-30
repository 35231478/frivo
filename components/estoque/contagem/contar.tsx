"use client";

import type { CodigoVisto } from "@/lib/produtos/codigo";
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
import { TabelaContar } from "@/components/estoque/contagem/tabela-contar";
import { CancelarContagem } from "@/components/estoque/contagem/acoes-contagem";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export interface Dados { nome?: string; numero: string; local: string; categoria: string | null; situacao: string; recontagem: boolean; comAprovacao?: boolean; itens: ItemParaContar[] }
export interface ProdutoBusca { id: string; nome: string; codigo: CodigoVisto; gtin: string | null; unidade: string }

const ler = <T,>(k: string, padrao: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : padrao; } catch { return padrao; } };
const gravar = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem espaço: segue só na memória */ } };

/**
 * CONTAR (celular, às cegas): busca por nome/código ou lê o código de barras, digita a quantidade e vai para o próximo.
 * Cada item vai para a fila do aparelho e sobe sozinho (sem sinal, espera); pode parar e continuar depois. Produto fora
 * da lista: "Incluir". Nunca mostra o saldo do sistema.
 */
/** O inventário aberto neste aparelho: os produtos, a fila do que falta enviar e o envio. O mesmo no celular e no computador */
function useContagem(contagemId: string) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [fila, setFila] = useState<Fila>({});
  const [erro, setErro] = useState("");
  const [online, setOnline] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [falhaCarga, setFalhaCarga] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const filaRef = useRef(fila);
  filaRef.current = fila;
  const itensRef = useRef<ItemParaContar[]>([]);
  itensRef.current = dados?.itens ?? [];

  // Abre: a fila do aparelho primeiro; os dados do servidor (ou a cópia guardada, sem sinal)
  useEffect(() => {
    setFila(ler<Fila>(chaveFila(contagemId), {}));
    const copia = ler<Dados | null>(chaveDados(contagemId), null);
    if (copia) setDados(copia);
    fetch(`/api/estoque/contagens/${contagemId}?para=contar`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { if (r.status !== 0) setFalhaCarga(j.erro ?? "Não foi possível abrir o inventário. Tente de novo."); return; }
        setDados(j); gravar(chaveDados(contagemId), j);
      })
      .catch(() => { if (!copia) setFalhaCarga("Sem sinal e sem cópia deste inventário no aparelho."); });
  }, [contagemId, tentativa]);

  const mudarFila = useCallback((f: Fila) => { setFila(f); gravar(chaveFila(contagemId), f); }, [contagemId]);

  /** Sobe a fila (em lote). Confirmado sai do aparelho; o que foi recontado no meio fica para a próxima. */
  const sincronizar = useCallback(async () => {
    const lote = loteDaFila(filaRef.current);
    if (!lote.length || !navigator.onLine) return true;
    setEnviando(true);
    try {
      const r = await fetch(`/api/estoque/contagens/${contagemId}/itens`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens: lote, agora: new Date().toISOString() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        // A contagem foi concluída/cancelada por outro caminho: não adianta insistir
        if (r.status === 409 || r.status === 404) { setErro(j.erro ?? "O inventário não aceita mais quantidades."); }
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

  /** Guarda a quantidade no aparelho e manda para o servidor */
  function lancar(item: ItemParaContar, quantidade: number) {
    const f = enfileirar(filaRef.current, { produtoId: item.produtoId, quantidade, contadoEm: new Date().toISOString() });
    mudarFila(f);
    if (!itens.some((i) => i.produtoId === item.produtoId)) setDados((d) => (d ? { ...d, itens: [...d.itens, item] } : d));
    filaRef.current = f;
    void sincronizar();
    return f;
  }
  const incluir = (item: ItemParaContar) => setDados((d) => (d && !d.itens.some((i) => i.produtoId === item.produtoId) ? { ...d, itens: [...d.itens, item] } : d));
  /** Envia tudo o que está na fila; false = ainda ficou algo no aparelho, com o aviso */
  async function enviarTudo() {
    for (let antes = Infinity; ;) {
      const faltam = Object.keys(filaRef.current).length;
      if (!faltam) return true;
      if (faltam >= antes) break;
      antes = faltam;
      if (await sincronizar()) return true;
      await new Promise((r) => setTimeout(r, 0));
    }
    toast(online ? "Ainda há itens para enviar. Tente de novo." : "Sem sinal: os itens contados estão no aparelho. Conclua quando houver sinal.", "erro");
    return false;
  }
  const esquecer = () => { try { localStorage.removeItem(chaveFila(contagemId)); localStorage.removeItem(chaveDados(contagemId)); } catch { /* nada */ } };
  /** Pergunta e conclui. Sem a aprovação de outra pessoa, o saldo é ajustado na hora */
  async function concluir(aoConcluir: () => void) {
    if (!(await enviarTudo())) return;
    // O que acabou de ser digitado e enviado já conta: o número vem do estado de agora, não do da hora do clique
    await new Promise((r) => setTimeout(r, 0));
    const { faltam: q } = progresso(itensRef.current, filaRef.current);
    const faltam = q === 1 ? "1 produto não contado fica" : `${q} produtos não contados ficam`;
    const pergunta = dados?.comAprovacao ? "Concluir?" : "Concluir e ajustar o saldo?";
    if (!(await confirmarCasa({ titulo: "Concluir o inventário?", mensagem: q ? `${faltam} fora do ajuste. ${pergunta}` : pergunta, confirmarTexto: "Concluir" }))) return;
    const r = await fetch(`/api/estoque/contagens/${contagemId}/concluir`, { method: "POST" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { toast(j.erro ?? "Sem sinal. Tente de novo.", "erro"); return; }
    esquecer();
    toast(j.situacao === "CONFERENCIA" ? "Inventário concluído. Aguarda a aprovação." : "Inventário concluído. Saldo ajustado.");
    aoConcluir();
  }
  /** Produtos fora da lista, para incluir */
  async function buscarFora(t: string): Promise<ProdutoBusca[]> {
    if (!navigator.onLine) return [];
    const r = await fetch(`/api/estoque/contagens/${contagemId}/itens?q=${encodeURIComponent(t)}`).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => ({})) : {};
    return j.produtos ?? [];
  }
  const recarregar = () => { setFalhaCarga(""); setTentativa((n) => n + 1); };
  return { dados, itens, fila, erro, setErro, online, enviando, falhaCarga, recarregar, prog, pendentes, lancar, incluir, enviarTudo, concluir, buscarFora };
}
export type Contagem = ReturnType<typeof useContagem>;

/** A tabela com todos os produtos é do computador; no celular, um produto por vez */
const LARGO = "(min-width: 1024px)";
function useTelaLarga() {
  const [larga, setLarga] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.(LARGO);
    if (!mq) return;
    const ver = () => setLarga(mq.matches);
    ver();
    mq.addEventListener?.("change", ver);
    return () => mq.removeEventListener?.("change", ver);
  }, []);
  return larga;
}

/** `podeCancelar`: quem aprova contagem cancela daqui também, com o motivo (anotações 01/12, F), e vê o resumo antes de concluir */
export function Contar({ contagemId, voltar, podeCancelar = false }: { contagemId: string; voltar: string; podeCancelar?: boolean }) {
  const contagem = useContagem(contagemId);
  const larga = useTelaLarga();
  if (contagem.falhaCarga && !contagem.dados) return <ErroAoCarregar onde="app" oque="o inventário" motivo={contagem.falhaCarga} onTentar={contagem.recarregar} />;
  if (!contagem.dados) return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ink-muted" /></div>;
  return larga
    ? <TabelaContar contagemId={contagemId} contagem={contagem} dados={contagem.dados} lista={voltar} gestor={podeCancelar} />
    : <ContarNoCelular contagemId={contagemId} contagem={contagem} dados={contagem.dados} voltar={voltar} podeCancelar={podeCancelar} />;
}

function ContarNoCelular({ contagemId, contagem, dados, voltar, podeCancelar }: { contagemId: string; contagem: Contagem; dados: Dados; voltar: string; podeCancelar: boolean }) {
  const router = useRouter();
  const { itens, fila, erro, setErro, online, enviando, prog, pendentes } = contagem;
  const [busca, setBusca] = useState("");
  const [atual, setAtual] = useState<ItemParaContar | null>(null);
  const [valor, setValor] = useState("");
  const [leitor, setLeitor] = useState(false);
  const [paraIncluir, setParaIncluir] = useState<ProdutoBusca[] | null>(null);
  const [soFaltam, setSoFaltam] = useState(true);
  const entrada = useRef<HTMLInputElement>(null);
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
    const f = contagem.lancar(atual, q);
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
    setBusca(t); setParaIncluir(await contagem.buscarFora(t));
  }

  const concluir = () => void contagem.concluir(() => { router.push(voltar); router.refresh(); });
  const aberta = dados.situacao === "ABERTA";
  /** Pular: o não contado seguinte; este continua em Faltam */
  const proximo = atual && proximoAContar(itens, fila, atual.produtoId);

  return (
    <div className="max-w-lg mx-auto space-y-3 pb-28" data-contar data-situacao={dados.situacao}>
      <div className="flex items-center gap-2">
        <a href={voltar} aria-label="Voltar" className="touch-target inline-flex items-center justify-center text-ink-muted"><ArrowLeft className="w-5 h-5" /></a>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink truncate">{dados.nome ?? dados.numero}</p>
          <p className="text-xs text-ink-muted truncate">{dados.numero} · {dados.local}{dados.categoria ? ` · ${dados.categoria}` : ""}</p>
          <p className="text-xs text-ink-muted" data-progresso>{prog.contados}/{prog.total} contados{dados.recontagem ? " · recontagem" : ""}</p>
        </div>
        {(!online || pendentes > 0) && (
          <span className="inline-flex items-center gap-1 text-xs text-atencao-texto" data-fila={pendentes}>
            {!online ? <CloudOff className="w-4 h-4" /> : enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {pendentes} a enviar
          </span>
        )}
      </div>

      {!aberta && <p className="rounded-card bg-surface-alt px-3 py-2 text-sm text-ink-muted">Este inventário não está mais em andamento. Atualize a página.</p>}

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
            {atual.onde && <p className="text-sm font-medium text-ink" data-onde>{atual.onde}</p>}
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
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setAtual(null)} className="touch-target text-sm text-ink-muted underline">Fechar</button>
            {proximo && !valor.trim() && <button type="button" onClick={() => abrirItem(proximo)} className="touch-target text-sm text-ink-muted underline" data-pular>Pular</button>}
          </div>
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
                  <span className="block text-xs text-ink-muted">{[i.onde, i.codigo != null && `SKU ${i.codigo}`, i.recontar && "recontar", i.incluido && "incluído"].filter(Boolean).join(" · ") || i.unidade}</span>
                </span>
                <span className={cn("text-sm font-semibold tabular-nums", q == null ? "text-ink-subtle" : "text-ink")} data-contado={q ?? ""}>
                  {q == null ? "—" : `${formatarQtd(q)} ${i.unidade}`}{fila[i.produtoId] && <span className="sr-only"> (a enviar)</span>}
                </span>
              </button>
            </li>
          );
        })}
        {lista.length === 0 && !paraIncluir && <li>{busca
          ? <SemResultado busca={busca} texto="Toque em buscar para incluir." rotulo="Limpar pesquisa" onLimpar={() => { setBusca(""); setParaIncluir(null); }} />
          : <PrimeiraVez frase="Todos contados." />}</li>}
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
            Concluir inventário
          </button>
        </div>
      )}

      {leitor && <LeitorCodigo onFechar={() => setLeitor(false)} onLer={(c) => { setLeitor(false); void procurar(c); }} />}
    </div>
  );
}

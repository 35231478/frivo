"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCheck, PackageCheck, Pencil, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dica } from "@/components/ui/dica";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ListaVazia } from "@/components/listagem/listagem-ui";
import { toast } from "@/components/ui/avisos";
import { cn, formatarData, formatarDataHora } from "@/lib/utils";
import { formatarQtd } from "@/lib/estoque/regras";
import { ROTULO_DESTAQUE, type TipoDestaque } from "@/lib/materiais/regras";
import type { ItemFila, SituacaoFila } from "@/lib/materiais/conferencia-server";
import { rotuloDaOs } from "@/lib/os/rotulo";

const TOM_DESTAQUE: Record<TipoDestaque, TomStatus> = { ESTOQUE_NEGATIVO: "atrasado", FORA_DO_PREVISTO: "atencao", SEM_MATERIAL: "previsto" };
const qtdUn = (q: number, u: string) => `${formatarQtd(q)} ${u}`;

interface Resposta { itens: ItemFila[]; total: number; pagina: number; porPagina: number; toleranciaPct: number }

/**
 * A17: a fila "Conferir materiais". Abas A conferir / Conferidas, busca, seleção e aprovação em lote; em cada OS o
 * lançado (com quem lançou e "corrigido"), o previsto e os destaques; corrigir a quantidade de uma linha (a correção
 * de sempre, com histórico na OS). Conferidas mostram quem conferiu e quando.
 */
export function ConferirMateriaisClient({ ligada, toleranciaPct, podeCorrigir, podeConfigurar }: {
  ligada: boolean; toleranciaPct: number; podeCorrigir: boolean; podeConfigurar: boolean;
}) {
  const [situacao, setSituacao] = useState<SituacaoFila>("pendentes");
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Resposta | null>(null);
  const [carregando, setCarregando] = useState(ligada);
  const [erro, setErro] = useState("");
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const [aprovando, setAprovando] = useState(false);

  const carregar = useCallback(async () => {
    if (!ligada) return;
    setCarregando(true); setErro("");
    try {
      const q = new URLSearchParams({ situacao, pagina: String(pagina), ...(buscaAplicada && { busca: buscaAplicada }) });
      const r = await fetch(`/api/materiais/conferencia?${q}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar a fila."); return; }
      setDados(d); setSelecao(new Set());
    } catch { setErro("Erro de conexão."); } finally { setCarregando(false); }
  }, [ligada, situacao, pagina, buscaAplicada]);

  useEffect(() => { void carregar(); }, [carregar]);

  async function aprovar(ids: string[]) {
    if (!ids.length) return;
    setAprovando(true);
    try {
      const r = await fetch("/api/materiais/conferencia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ osIds: ids }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível aprovar.", "erro"); return; }
      toast(d.conferidas === 1 ? "1 OS conferida." : `${d.conferidas} OS conferidas.`);
      await carregar();
    } finally { setAprovando(false); }
  }

  if (!ligada) {
    return (
      <div className="space-y-6" data-conferir-materiais data-desligada>
        <Cabecalho total={null} />
        <div className="card p-6 text-sm text-ink-muted">
          A conferência de materiais está desligada.{" "}
          {podeConfigurar ? <Link href="/configuracoes?secao=preferencias" className="text-primary-600 hover:underline">Ligar em Configurações › Preferências</Link> : "Quem gerencia as configurações pode ligar em Preferências."}
        </div>
      </div>
    );
  }

  const itens = dados?.itens ?? [];
  const todasMarcadas = itens.length > 0 && itens.every((i) => selecao.has(i.id));
  const paginas = dados ? Math.max(1, Math.ceil(dados.total / dados.porPagina)) : 1;

  return (
    <div className="space-y-4" data-conferir-materiais>
      <Cabecalho total={situacao === "pendentes" ? dados?.total ?? null : null} toleranciaPct={dados?.toleranciaPct ?? toleranciaPct} />

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="inline-flex rounded-lg border border-surface-border p-0.5 bg-surface-alt">
          {(["pendentes", "conferidas"] as const).map((s) => (
            <button key={s} type="button" role="tab" aria-selected={situacao === s} data-aba={s}
              onClick={() => { setSituacao(s); setPagina(1); }}
              className={cn("px-3 py-1.5 text-sm rounded-md", situacao === s ? "bg-white text-primary-700 shadow-sm font-medium" : "text-ink-muted hover:text-ink")}>
              {s === "pendentes" ? "A conferir" : "Conferidas"}
            </button>
          ))}
        </div>
        <form className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md" onSubmit={(e) => { e.preventDefault(); setPagina(1); setBuscaAplicada(busca.trim()); }}>
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="OS ou cliente" aria-label="Pesquisar OS ou cliente" data-busca-conferencia />
          <Button type="submit" variant="outline" size="sm"><Search className="w-4 h-4" /> Pesquisar</Button>
        </form>
      </div>

      {situacao === "pendentes" && itens.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 card px-4 py-2" data-barra-lote>
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={todasMarcadas} onChange={() => setSelecao(todasMarcadas ? new Set() : new Set(itens.map((i) => i.id)))} data-marcar-todas />
            Todas desta página
          </label>
          <Button size="sm" disabled={!selecao.size} loading={aprovando} onClick={() => aprovar([...selecao])} data-acao="aprovar-lote">
            <CheckCheck className="w-4 h-4" /> Aprovar {selecao.size ? `(${selecao.size})` : "selecionadas"}
          </Button>
        </div>
      )}

      {erro && <p role="alert" className="text-sm bg-atrasado-claro border border-atrasado/20 text-atrasado-texto rounded-lg px-3 py-2">{erro}</p>}
      {carregando && !dados && <p className="text-sm text-ink-subtle">Carregando…</p>}

      {dados && itens.length === 0 ? (
        <div className="card"><ListaVazia mensagem={situacao === "pendentes" ? "Nada a conferir. As OS concluídas com material do campo aparecem aqui." : "Nenhuma OS conferida ainda."} /></div>
      ) : (
        <ul className="space-y-3" data-lista-conferencia>
          {itens.map((i) => (
            <CartaoOs key={i.id} item={i} situacao={situacao} marcada={selecao.has(i.id)} podeCorrigir={podeCorrigir}
              onMarcar={() => setSelecao((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })}
              onAprovar={() => aprovar([i.id])} aprovando={aprovando} onCorrigido={carregar} />
          ))}
        </ul>
      )}

      {paginas > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm" data-paginacao>
          <Button variant="outline" size="sm" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>Anterior</Button>
          <span className="text-ink-muted">Página {pagina} de {paginas}</span>
          <Button variant="outline" size="sm" disabled={pagina >= paginas} onClick={() => setPagina((p) => p + 1)}>Próxima</Button>
        </div>
      )}
    </div>
  );
}

function Cabecalho({ total, toleranciaPct }: { total: number | null; toleranciaPct?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="p-2 bg-surface-alt rounded-lg"><PackageCheck className="w-5 h-5 text-ink-muted" /></div>
      <h1 className="page-title">Conferir materiais</h1>
      {total != null && <span className="text-xs font-semibold text-ink-muted bg-surface-alt border border-surface-border px-2.5 py-1 rounded-full" data-total-fila>{total}</span>}
      <Dica rotulo="Conferir materiais" texto={`As OS concluídas com material lançado em campo, ou sem material quando o tipo de OS é Obrigatório ou o serviço tem material previsto. Destaques: estoque negativo, lançado fora do previsto (mais de ${toleranciaPct ?? 50}% acima ou abaixo) e concluída sem material. Aprovar marca quem conferiu e quando; corrigir uma quantidade acerta o estoque pela diferença e fica no histórico da OS.`} />
    </div>
  );
}

function CartaoOs({ item: i, situacao, marcada, podeCorrigir, onMarcar, onAprovar, aprovando, onCorrigido }: {
  item: ItemFila; situacao: SituacaoFila; marcada: boolean; podeCorrigir: boolean;
  onMarcar: () => void; onAprovar: () => void; aprovando: boolean; onCorrigido: () => Promise<void> | void;
}) {
  return (
    <li className="card p-4 space-y-3" data-os-conferencia={i.id}>
      <div className="flex flex-wrap items-start gap-3">
        {situacao === "pendentes" && <input type="checkbox" className="mt-1" checked={marcada} onChange={onMarcar} aria-label={`Selecionar ${rotuloDaOs(i.numero)}`} data-marcar-os />}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">
            <Link href={`/ordens/${i.id}`} className="hover:text-primary-600">{i.numero}</Link>
            <span className="font-normal text-ink-muted"> · {i.cliente}</span>
          </p>
          <p className="text-xs text-ink-subtle">
            {[i.concluidaEm ? `concluída em ${formatarData(i.concluidaEm)}` : null, i.tipos.join(", ") || null, i.tecnicos.join(", ") || null].filter(Boolean).join(" · ")}
          </p>
          {i.destaques.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5" data-destaques>
              {i.destaques.map((d, k) => <StatusPill key={k} tom={TOM_DESTAQUE[d.tipo]} tamanho="sm" className="whitespace-normal max-w-full rounded-lg" data-destaque={d.tipo}>{ROTULO_DESTAQUE[d.tipo]}: {d.texto}</StatusPill>)}
            </div>
          )}
        </div>
        {situacao === "pendentes"
          ? <Button size="sm" variant="outline" loading={aprovando} onClick={onAprovar} data-acao="aprovar-os"><CheckCheck className="w-4 h-4" /> Aprovar</Button>
          : <p className="text-xs text-ink-muted text-right" data-conferido>Conferido{ i.conferidoPor ? ` por ${i.conferidoPor}` : ""}<br />{formatarDataHora(i.conferidoEm)}</p>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-1">Lançado em campo</p>
          {i.lancados.length === 0
            ? <p className="text-sm text-ink-subtle" data-sem-lancado>Nenhum material lançado.</p>
            : <ul className="divide-y divide-surface-linha" data-lancados>{i.lancados.map((l) => <LinhaLancada key={l.id} osId={i.id} linha={l} podeCorrigir={podeCorrigir && situacao === "pendentes"} onCorrigido={onCorrigido} />)}</ul>}
        </div>
        <div>
          <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-1">Previsto</p>
          {i.previstos.length === 0
            ? <p className="text-sm text-ink-subtle" data-sem-previsto>Sem material previsto no serviço.</p>
            : <ul className="text-sm text-ink space-y-0.5" data-previstos>{i.previstos.map((p) => <li key={p.produtoId}>{p.nome} <span className="text-ink-muted">{qtdUn(p.quantidade, p.unidade)}</span></li>)}</ul>}
        </div>
      </div>
    </li>
  );
}

function LinhaLancada({ osId, linha: l, podeCorrigir, onCorrigido }: {
  osId: string; linha: ItemFila["lancados"][number]; podeCorrigir: boolean; onCorrigido: () => Promise<void> | void;
}) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(String(l.quantidade).replace(".", ","));
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    const q = Number(valor.trim().replace(",", "."));
    if (!Number.isFinite(q) || q <= 0) { toast("Quantidade maior que zero.", "erro"); return; }
    setSalvando(true);
    try {
      const r = await fetch(`/api/ordens/${osId}/materiais-campo/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quantidade: q }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível corrigir.", "erro"); return; }
      toast("Quantidade corrigida.");
      setEditando(false);
      await onCorrigido();
    } finally { setSalvando(false); }
  }
  return (
    <li className="py-1.5 flex flex-wrap items-center gap-2 text-sm" data-linha-lancada={l.id}>
      <span className="text-ink min-w-0 flex-1">
        {l.descricao}
        {l.tecnico && <span className="text-xs text-ink-subtle"> · {l.tecnico}</span>}
        {l.corrigido && <span className="ml-1 text-[10px] font-semibold bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded" data-corrigido>corrigido</span>}
      </span>
      {editando ? (
        <span className="inline-flex items-center gap-1.5">
          <Input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" className="w-24 h-8" aria-label={`Quantidade de ${l.descricao}`} data-quantidade-correcao />
          <span className="text-ink-muted">{l.unidade}</span>
          <Button size="sm" loading={salvando} onClick={salvar} data-acao="salvar-correcao">Salvar</Button>
          <Button size="sm" variant="ghost" onClick={() => setEditando(false)}>Cancelar</Button>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5">
          <span className="text-ink-muted tabular-nums">{qtdUn(l.quantidade, l.unidade)}</span>
          {podeCorrigir && (
            <button type="button" onClick={() => setEditando(true)} className="p-1 text-ink-muted hover:text-primary-700" aria-label={`Corrigir ${l.descricao}`} data-acao="corrigir-linha">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
        </span>
      )}
    </li>
  );
}

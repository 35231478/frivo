"use client";

import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Pause, Pencil, Play, Plus, Repeat, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { toast, confirmar } from "@/components/ui/avisos";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { textoFrequencia } from "@/lib/compras/recorrencia";
import type { RecorrenciaTela } from "@/lib/compras/recorrencia-server";
import { EditorRecorrencia } from "@/components/compras/editor-recorrencia";

const br = (d: string) => d.split("-").reverse().join("/");
const estimado = (r: RecorrenciaTela) => r.itens.reduce((s, i) => s + (i.valorEstimado ?? 0) * i.quantidade, 0);

/**
 * Frente F, item 3: a lista dos PEDIDOS RECORRENTES. Cada linha: nome, itens, frequência, próximo pedido, último
 * gerado e a situação. Quem gerencia Compras cria, edita, pausa/retoma e gera um pedido agora.
 */
export function RecorrentesLista({ inicial, podeGerenciar, hoje }: { inicial: RecorrenciaTela[]; podeGerenciar: boolean; hoje: string }) {
  const router = useRouter();
  const [regras, setRegras] = useState(inicial);
  const [editando, setEditando] = useState<RecorrenciaTela | "nova" | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function acao(r: RecorrenciaTela, tipo: "pausar" | "retomar" | "gerar") {
    if (tipo === "gerar") {
      const qtd = `${r.itens.length} ${r.itens.length === 1 ? "item" : "itens"}`;
      const mensagem = `Cria um pedido Solicitado com ${qtd}. A próxima data (${br(r.proximaEm)}) continua a mesma.`;
      const ok = await confirmar({ titulo: `Gerar um pedido de “${r.nome}” agora?`, mensagem, confirmarTexto: "Gerar pedido" });
      if (!ok) return;
    }
    setOcupado(`${tipo}-${r.id}`);
    try {
      const url = `/api/compras/recorrentes/${r.id}/${tipo}`;
      const resp = tipo === "gerar" ? await enviarConferindoRepetida(url, {}) : await fetch(url, { method: "POST" });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      if (tipo === "gerar") {
        toast(`Pedido ${d.numero} criado.`);
        router.push(`/compras/pedidos/${d.id}`);
        return;
      }
      setRegras((l) => l.map((x) => (x.id === r.id ? { ...x, ativo: tipo === "retomar" } : x)));
      toast(tipo === "pausar" ? "Pedido recorrente pausado." : "Pedido recorrente retomado.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }

  function salvo(r: RecorrenciaTela) {
    setRegras((l) => (l.some((x) => x.id === r.id) ? l.map((x) => (x.id === r.id ? r : x)) : [r, ...l]));
    toast(editando === "nova" ? "Pedido recorrente criado." : "Pedido recorrente salvo.");
    setEditando(null);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-ink flex items-center gap-2"><Repeat className="w-5 h-5 text-ink-subtle" aria-hidden /> Pedidos recorrentes <span className="text-ink-muted font-normal text-sm">({regras.length})</span></h1>
          <p className="text-sm text-ink-muted">O Frivo cria o pedido de compra sozinho na data, com os itens de sempre.</p>
        </div>
        {podeGerenciar && <Button onClick={() => setEditando("nova")} data-novo-recorrente><Plus className="w-4 h-4" aria-hidden /> Novo pedido recorrente</Button>}
      </div>

      <div className="card overflow-hidden">
        {regras.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center px-4" data-lista-vazia>
            <p className="text-sm font-medium text-ink">Nenhum pedido recorrente</p>
            <p className="text-xs text-ink-muted">Ex.: fluido refrigerante, filtros e material de limpeza, comprados todo mês.</p>
          </div>
        ) : (
          <ul className="divide-y divide-surface-border" data-lista-recorrentes>
            {regras.map((r) => {
              const encerrada = !!r.fimEm && r.proximaEm > r.fimEm;
              return (
                <li key={r.id} className={cn("px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3", !r.ativo && "bg-surface-alt/50")} data-recorrente={r.id} data-ativo={r.ativo}>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-semibold text-ink flex flex-wrap items-center gap-2">
                      {r.nome}
                      {!r.ativo ? <StatusPill tom="previsto" tamanho="sm">Pausado</StatusPill> : encerrada ? <StatusPill tom="previsto" tamanho="sm">Encerrado</StatusPill> : null}
                    </p>
                    <p className="text-xs text-ink-muted truncate">{r.itens.map((i) => `${i.descricao} (${i.quantidade.toLocaleString("pt-BR")} ${i.unidade})`).join(", ")}</p>
                    <p className="text-xs text-ink-muted flex flex-wrap gap-x-3 gap-y-0.5">
                      <span className="inline-flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" aria-hidden />{textoFrequencia(r.frequencia, r.intervalo)}</span>
                      {r.ativo && !encerrada && <span data-proxima-recorrente>Próximo: <span className={cn("font-medium", r.proximaEm <= hoje ? "text-atencao-texto" : "text-ink")}>{r.proximaEm === hoje ? "hoje" : br(r.proximaEm)}</span></span>}
                      {r.fornecedor && <span>{r.fornecedor.nome}</span>}
                      {estimado(r) > 0 && <span>≈ {formatarMoeda(estimado(r))}</span>}
                      {r.fimEm && <span>até {br(r.fimEm)}</span>}
                    </p>
                    {r.ultimoPedido && (
                      <p className="text-xs text-ink-muted">
                        Último: <Link href={`/compras/pedidos/${r.ultimoPedido.id}`} className="text-primary-700 hover:underline" data-ultimo-pedido>{r.ultimoPedido.numero}</Link> em {formatarData(r.ultimoPedido.criadoEm)}
                        {r.pedidos > 1 && <> · {r.pedidos} pedidos gerados</>}
                      </p>
                    )}
                  </div>
                  {podeGerenciar && (
                    <div className="flex flex-wrap gap-1.5" data-acoes-recorrente>
                      <Button size="sm" variant="secondary" onClick={() => acao(r, "gerar")} loading={ocupado === `gerar-${r.id}`} data-gerar-agora><Zap className="w-4 h-4" aria-hidden /> Gerar agora</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditando(r)} data-editar-recorrente><Pencil className="w-4 h-4" aria-hidden /> Editar</Button>
                      {r.ativo
                        ? <Button size="sm" variant="ghost" onClick={() => acao(r, "pausar")} loading={ocupado === `pausar-${r.id}`} data-pausar-recorrente><Pause className="w-4 h-4" aria-hidden /> Pausar</Button>
                        : <Button size="sm" variant="ghost" onClick={() => acao(r, "retomar")} loading={ocupado === `retomar-${r.id}`} data-retomar-recorrente><Play className="w-4 h-4" aria-hidden /> Retomar</Button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal aberto={!!editando} onFechar={() => setEditando(null)} titulo={editando === "nova" ? "Novo pedido recorrente" : "Editar pedido recorrente"} tamanho="xl">
        {editando && <EditorRecorrencia key={editando === "nova" ? "nova" : editando.id} regra={editando === "nova" ? undefined : editando} hoje={hoje} onSalvo={salvo} onCancelar={() => setEditando(null)} />}
      </Modal>
    </div>
  );
}

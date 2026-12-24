"use client";

import { useEffect, useState } from "react";
import { ArrowRightLeft, MessageSquareText, Pencil, Check, X, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn, formatarData, formatarDataHora } from "@/lib/utils";
import { RECADO_MAX } from "@/lib/os/continuidade";
import { textoTecnicosAtividade } from "@/lib/atividade-equipe";

/**
 * A26: CONTINUIDADE ENTRE EQUIPES NA MESMA OS, no escritório. As regras moram em lib/os/continuidade.ts.
 *  - `CartaoContinuacao`: no formulário da nova atividade, a anterior (quem fez, o resumo e o recado) e os equipamentos
 *    pendentes, já marcados;
 *  - `RecadoAtividade`: o "Recado para a próxima equipe" da atividade (ver e corrigir);
 *  - `LinhaDoTempoAtividades`: as atividades da OS na ordem em que aconteceram (com 2 ou mais).
 */

export interface Anterior {
  id: string; titulo: string; concluidaEm: string | null; executores: string | null; resumo: string | null;
  recado: string | null; recadoPor: string | null; recadoEm: string | null;
}
export interface Pendente { equipamentoId: string; nome: string; motivo: string | null; atividade: string | null }
export interface EscolhaContinuacao { atividadeAnteriorId: string | null; equipamentoIds: string[] }

/** O que a nova atividade traz da anterior: a carga (uma vez ao abrir) e os pendentes marcados */
export function CartaoContinuacao({ osId, onEscolha }: { osId: string; onEscolha: (e: EscolhaContinuacao) => void }) {
  const [dados, setDados] = useState<{ anterior: Anterior | null; pendentes: Pendente[] } | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ligada, setLigada] = useState(true);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/ordens/${osId}/continuidade`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!vivo || !d) return;
      const pendentes: Pendente[] = Array.isArray(d.pendentes) ? d.pendentes : [];
      setDados({ anterior: d.anterior ?? null, pendentes });
      setMarcados(new Set(pendentes.map((p) => p.equipamentoId)));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [osId]);

  useEffect(() => {
    onEscolha({ atividadeAnteriorId: ligada && dados?.anterior ? dados.anterior.id : null, equipamentoIds: [...marcados] });
  }, [dados, marcados, ligada, onEscolha]);

  if (!dados || (!dados.anterior && !dados.pendentes.length)) return null;
  const { anterior, pendentes } = dados;
  const alternar = (id: string) => setMarcados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="rounded-lg border border-surface-border bg-white p-3 space-y-3" data-cartao-continuacao>
      {anterior && (
        <div className="space-y-1.5" data-continuacao-anterior>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5" checked={ligada} onChange={(e) => setLigada(e.target.checked)} data-continuacao-de />
            <span className="min-w-0">
              <span className="font-semibold inline-flex items-center gap-1.5"><ArrowRightLeft className="w-3.5 h-3.5 text-frivo-600" aria-hidden /> Continuação de {anterior.titulo}</span>
              <span className="block text-xs text-ink-muted">
                {[anterior.executores, anterior.concluidaEm && `concluída em ${formatarDataHora(anterior.concluidaEm)}`].filter(Boolean).join(" · ")}
              </span>
            </span>
          </label>
          {anterior.resumo && (
            <p className="text-xs text-ink whitespace-pre-wrap bg-surface-page rounded-md px-2.5 py-2 border border-surface-linha" data-continuacao-resumo>
              <span className="font-semibold text-ink-muted">Resumo: </span>{anterior.resumo}
            </p>
          )}
          {anterior.recado && (
            <p className="text-xs text-ink whitespace-pre-wrap bg-atencao-claro rounded-md px-2.5 py-2 border border-atencao/20" data-continuacao-recado>
              <span className="font-semibold text-atencao-texto">Recado para a próxima equipe{anterior.recadoPor ? ` (${anterior.recadoPor})` : ""}: </span>{anterior.recado}
            </p>
          )}
        </div>
      )}
      {pendentes.length > 0 && (
        <fieldset className="space-y-1" data-continuacao-pendentes>
          <legend className="text-xs font-semibold text-ink-muted mb-1">Equipamentos pendentes da OS ({pendentes.length})</legend>
          {pendentes.map((p) => (
            <label key={p.equipamentoId} className="flex items-start gap-2 text-sm text-ink py-1" data-pendente={p.equipamentoId}>
              <input type="checkbox" className="mt-0.5" checked={marcados.has(p.equipamentoId)} onChange={() => alternar(p.equipamentoId)} />
              <span className="min-w-0">
                <span className="block">{p.nome}</span>
                {(p.motivo || p.atividade) && <span className="block text-xs text-ink-muted">{[p.motivo, p.atividade && `em ${p.atividade}`].filter(Boolean).join(" · ")}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

/** O "Recado para a próxima equipe" da atividade: quem edita a OS escreve ou corrige; vazio apaga. Não sai no relatório. */
export function RecadoAtividade({ osId, atividade, podeEditar, onSalvo }: {
  osId: string; atividade: { id: string; status: string; recadoProxima?: string | null; recadoProximaEm?: string | null };
  podeEditar: boolean; onSalvo?: (recado: { recadoProxima: string | null; recadoProximaEm: string | null }) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(atividade.recadoProxima ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const recado = atividade.recadoProxima ?? null;
  const pode = podeEditar && atividade.status !== "CANCELADA";
  if (!recado && !pode) return null;

  async function salvar() {
    setSalvando(true); setErro("");
    try {
      const res = await fetch(`/api/ordens/${osId}/atividades/${atividade.id}/recado`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: texto.trim() || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível salvar o recado. Tente de novo."); return; }
      onSalvo?.({ recadoProxima: d.recado ?? null, recadoProximaEm: d.recadoEm ?? null });
      setEditando(false);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-1.5" data-recado-atividade={atividade.id}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink-muted inline-flex items-center gap-1.5"><MessageSquareText className="w-3.5 h-3.5" aria-hidden /> Recado para a próxima equipe</p>
        {pode && !editando && (
          <button type="button" onClick={() => { setTexto(recado ?? ""); setEditando(true); }} className="text-xs text-acento hover:text-acento-hover inline-flex items-center gap-1" data-editar-recado>
            <Pencil className="w-3 h-3" aria-hidden /> {recado ? "Corrigir" : "Escrever"}
          </button>
        )}
      </div>
      {editando ? (
        <div className="space-y-2">
          <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={RECADO_MAX} aria-label="Recado para a próxima equipe"
            placeholder="O que a próxima equipe precisa saber" data-input-recado />
          {erro && <p className="text-xs text-atrasado-texto" role="alert">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditando(false)}><X className="w-3.5 h-3.5" /> Cancelar</Button>
            <Button type="button" size="sm" loading={salvando} onClick={salvar} data-salvar-recado><Check className="w-3.5 h-3.5" /> Salvar recado</Button>
          </div>
        </div>
      ) : recado ? (
        <p className="text-sm text-ink whitespace-pre-wrap bg-atencao-claro rounded-lg px-3 py-2 border border-atencao/20" data-texto-recado>{recado}</p>
      ) : (
        <p className="text-xs text-ink-muted">Sem recado.</p>
      )}
    </div>
  );
}

const ROTULO_STATUS: Record<string, string> = { AGENDADA: "Agendada", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", CANCELADA: "Cancelada" };

/** A data que põe a atividade na linha do tempo: a conclusão, senão o início, a agenda ou a criação */
const quando = (a: any): string | null => a.concluidaEm ?? a.iniciadaEm ?? a.dataAgendada ?? a.criadoEm ?? null;

/** As atividades da OS na ordem em que aconteceram, com quem fez e o recado de cada uma (só com 2 ou mais) */
export function LinhaDoTempoAtividades({ atividades }: { atividades: any[] }) {
  const [aberta, setAberta] = useState(false);
  if (atividades.length < 2) return null;
  const ordem = [...atividades].sort((a, b) => {
    const x = quando(a), y = quando(b);
    return (x ? new Date(x).getTime() : Infinity) - (y ? new Date(y).getTime() : Infinity);
  });
  return (
    <div className="rounded-lg border border-surface-border bg-white" data-linha-do-tempo-atividades>
      <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta} data-abrir-linha-do-tempo
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-semibold text-ink hover:bg-surface-page rounded-lg">
        <span className="inline-flex items-center gap-1.5"><History className="w-4 h-4 text-ink-muted" aria-hidden /> Linha do tempo das atividades</span>
        <span className="text-xs font-normal text-ink-muted">{atividades.length} atividades</span>
      </button>
      {aberta && (
        <ol className="px-3 pb-3 space-y-0">
          {ordem.map((a, i) => {
            const d = quando(a);
            const executores = textoTecnicosAtividade(a);
            return (
              <li key={a.id} className="relative pl-5 pb-3 last:pb-0" data-item-linha-do-tempo={a.id}>
                <span className={cn("absolute left-0 top-1.5 w-2.5 h-2.5 rounded-full",
                  a.status === "CONCLUIDA" ? "bg-ok" : a.status === "CANCELADA" ? "bg-ink-subtle" : "bg-frivo-500")} aria-hidden />
                {i < ordem.length - 1 && <span className="absolute left-[4.5px] top-4 bottom-0 w-px bg-surface-border" aria-hidden />}
                <p className="text-sm text-ink">
                  <span className="font-medium">{a.titulo}</span>
                  <span className="text-xs text-ink-muted"> · {ROTULO_STATUS[a.status] ?? a.status}{d ? ` · ${a.concluidaEm ? formatarDataHora(d) : formatarData(d)}` : ""}</span>
                </p>
                {executores && <p className="text-xs text-ink-muted">{executores}</p>}
                {a.recadoProxima && <p className="text-xs text-atencao-texto mt-0.5 whitespace-pre-wrap" data-recado-linha-do-tempo>Recado: {a.recadoProxima}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { quemPodeReceber, type QuemRecebe } from "@/lib/linha-do-tempo/despacho";
import { horaDe, minutosNoDia } from "@/lib/linha-do-tempo/regras";
import { resumoLote } from "@/lib/despacho/regras";
import { rotuloDaOs } from "@/lib/os/rotulo";
import type { AtividadeDoDia, TecnicoDaOperacao } from "@/lib/operacao/atividades-do-dia-server";

interface Item { id: string; rotulo: string; ok: boolean; motivo?: string; conflito?: boolean }

const plural = (n: number) => `${n} ${n === 1 ? "visita" : "visitas"}`;
function situacaoDe(q: QuemRecebe) {
  if (q.ausencia) return `Ausente: ${q.ausencia}`;
  const dia = q.visitas ? `${plural(q.visitas)} no dia` : "Livre no dia";
  return q.conflitos ? `${dia} · ${q.conflitos} com conflito` : `${dia} · sem conflito`;
}

/**
 * O TÉCNICO QUE FALTA: passa as visitas do dia dele (as que ainda não começaram) para outro, de uma vez. A lista de quem
 * recebe vem do que tem menos choque de horário para o que tem mais. Quem grava é a troca em lote das Atividades
 * (app/api/atividades/lote): a mesma regra, competência conferida, visita por visita, e um aviso só a quem saiu.
 */
export function PassarVisitas({ de, dia, atividades, tecnicos, onFechar }: {
  de: TecnicoDaOperacao; dia: string; atividades: AtividadeDoDia[]; tecnicos: TecnicoDaOperacao[];
  /** `mudou`: alguma visita trocou de técnico */ onFechar: (mudou: boolean) => void;
}) {
  const visitas = useMemo(() => atividades.filter((a) => a.movel && a.tecnicoIds.includes(de.id)), [atividades, de.id]);
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(visitas.map((v) => v.id)));
  const [para, setPara] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [itens, setItens] = useState<Item[] | null>(null);
  const escolhidas = useMemo(() => visitas.filter((v) => marcadas.has(v.id)), [visitas, marcadas]);
  const quem = useMemo(() => quemPodeReceber(escolhidas, de.id, tecnicos, atividades, dia), [escolhidas, de.id, tecnicos, atividades, dia]);
  const comConflito = itens?.filter((i) => !i.ok && i.conflito) ?? [];
  const fechar = () => { if (!enviando) onFechar(!!itens?.some((i) => i.ok)); };

  async function enviar(ids: string[], confirmarConflito = false) {
    setEnviando(true); setErro("");
    try {
      const r = await fetch("/api/atividades/lote", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "trocar-tecnico", ids, de: de.id, para, confirmarConflito, ...(confirmarConflito && { jaTrocadas: (itens ?? []).filter((i) => i.ok).map((i) => i.id) }) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(typeof d.erro === "string" ? d.erro : "Não foi possível passar as visitas."); return; }
      const novos = (d.itens ?? []) as Item[];
      const feitas = novos.filter((i) => i.ok).length;
      if (feitas) toast(`${resumoLote("trocar-tecnico", feitas, novos.length - feitas)}.`);
      const todos = itens ? itens.map((i) => novos.find((n) => n.id === i.id) ?? i) : novos;
      if (todos.every((i) => i.ok)) { onFechar(true); return; }
      setItens(todos);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal aberto onFechar={fechar} titulo={`Passar visitas de ${de.nome}`} tamanho="sm">
      <div className="space-y-3 text-sm" data-passar-visitas={de.id}>
        {!itens && (
          <>
            <fieldset className="space-y-1">
              <legend className="text-xs font-semibold text-ink-muted">Visitas</legend>
              {visitas.map((v) => (
                <label key={v.id} className="flex min-h-11 sm:min-h-8 items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={marcadas.has(v.id)} data-visita-a-passar={v.id}
                    onChange={() => setMarcadas((m) => { const n = new Set(m); if (!n.delete(v.id)) n.add(v.id); return n; })} />
                  <span className="w-12 shrink-0 tabular-nums font-semibold">{v.inicio && !v.semHorario ? horaDe(minutosNoDia(v.inicio, dia)) : "—"}</span>
                  <span className="min-w-0 truncate">{v.cliente} <span className="text-ink-muted">· {rotuloDaOs(v.numero)}</span></span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend className="text-xs font-semibold text-ink-muted">Quem recebe</legend>
              <div className="mt-1 max-h-60 overflow-y-auto rounded-lg border border-surface-border divide-y divide-surface-linha" data-quem-recebe>
                {quem.map((q) => (
                  <label key={q.id} className={cn("flex min-h-11 items-center gap-2 px-3 py-1 cursor-pointer hover:bg-surface-alt", para === q.id && "bg-primary-50")}>
                    <input type="radio" name="quem-recebe" value={q.id} checked={para === q.id} onChange={() => setPara(q.id)} />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-ink">{q.nome}</span>
                      <span className={cn("block text-xs", q.ausencia || q.conflitos ? "text-atencao-texto" : "text-ink-muted")}>{situacaoDe(q)}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {itens && (
          <ul className="space-y-1" data-resultado-passar>
            {itens.map((i) => (
              <li key={i.id} className={cn("flex items-start gap-2", !i.ok && "text-atencao-texto")}>
                {!i.ok && <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />}
                <span><strong>{i.rotulo}</strong>: {i.ok ? "passada." : i.motivo}</span>
              </li>
            ))}
          </ul>
        )}
        {erro && <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert">{erro}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={fechar} disabled={enviando}>{itens ? "Fechar" : "Cancelar"}</Button>
          {!itens && <Button size="sm" disabled={enviando || !para || !escolhidas.length} onClick={() => void enviar(escolhidas.map((v) => v.id))} data-confirmar-passar>{enviando ? "Passando…" : `Passar ${plural(escolhidas.length)}`}</Button>}
          {comConflito.length > 0 && <Button size="sm" disabled={enviando} onClick={() => void enviar(comConflito.map((i) => i.id), true)} data-passar-mesmo-assim>Passar mesmo assim</Button>}
        </div>
      </div>
    </Modal>
  );
}

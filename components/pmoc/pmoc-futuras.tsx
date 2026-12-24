"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarX2, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { toast } from "@/components/ui/avisos";
import { dataBR } from "@/lib/pmoc";
import { motivoSugerido, MOTIVO_MIN, type OsFutura } from "@/lib/pmoc-futuras";

export type ContextoFuturas = "inativado" | "rascunho" | "encurtado";

/**
 * PMOC B-1 (B2): depois de inativar o plano, voltar para rascunho ou encurtar a vigência, mostra o IMPACTO (as OS futuras
 * que ainda não começaram) e oferece cancelar todas de uma vez, com o motivo (fica no histórico de cada OS e no do plano).
 * As iniciadas e as concluídas nunca entram. Sem nenhuma OS a cancelar, não aparece.
 */
export function PmocCancelarFuturas({ pmocId, nomePlano, contexto, apos, onFechar }: {
  pmocId: string; nomePlano: string; contexto: ContextoFuturas;
  /** Encurtar: só as OS depois da nova expiração ("AAAA-MM-DD") */
  apos?: string | null;
  onFechar: (canceladas: number) => void;
}) {
  const [dados, setDados] = useState<{ ordens: (OsFutura & { local: string | null })[]; podeCancelar: boolean } | null>(null);
  const [motivo, setMotivo] = useState(() => motivoSugerido(contexto, nomePlano));
  const [enviando, setEnviando] = useState(false);
  const erros = useErrosDoFormulario();

  useEffect(() => {
    let vivo = true;
    fetch(`/api/pmocs/${pmocId}/futuras${apos ? `?apos=${apos}` : ""}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!vivo) return; if (!d?.ordens?.length) onFechar(0); else setDados(d); })
      .catch(() => vivo && onFechar(0));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pmocId, apos]);

  async function cancelar() {
    if (!erros.validar(motivo.trim().length < MOTIVO_MIN ? { motivo: "Informe o motivo do cancelamento (mín. 3 caracteres)." } : {})) return;
    setEnviando(true);
    try {
      const res = await fetch(`/api/pmocs/${pmocId}/futuras`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo, apos: apos ?? null }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { erros.erroDaApi(d, "Não foi possível cancelar as OS. Tente de novo."); return; }
      const n = d.canceladas?.length ?? 0;
      toast(`${n === 1 ? "1 OS cancelada" : `${n} OS canceladas`}.${d.travadas?.length ? ` ${d.travadas.length} ficaram (${d.travadas[0].motivo}).` : ""}`);
      onFechar(n);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setEnviando(false); }
  }

  if (!dados || typeof document === "undefined") return null;
  const n = dados.ordens.length;
  const titulo = contexto === "encurtado" ? "OS depois da nova vigência" : "OS futuras do plano";
  return createPortal(
    <Modal aberto onFechar={() => onFechar(0)} titulo={titulo} tamanho="md">
      <ErrosDoFormulario valor={erros}>
        <div className="space-y-4" ref={erros.ref} data-modal-futuras={contexto}>
          <ResumoDeErros />
          <p className="text-sm text-ink" data-impacto-futuras>
            <CalendarX2 className="inline w-4 h-4 mr-1 -mt-0.5 text-atencao-texto" aria-hidden />
            {n === 1 ? "1 OS que ainda não começou continua" : `${n} OS que ainda não começaram continuam`} na agenda
            {contexto === "encurtado" ? " depois da nova data de expiração." : "."} As iniciadas e as concluídas não entram.
          </p>
          <ul className="max-h-52 overflow-y-auto divide-y divide-surface-border border border-surface-border rounded-lg text-sm" data-lista-futuras>
            {dados.ordens.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="font-medium text-ink shrink-0 whitespace-nowrap">{o.numero}</span>
                <span className="text-ink-muted text-right">{dataBR(o.data)}{o.local ? ` · ${o.local}` : ""} · {o.equipamentos} equip.</span>
              </li>
            ))}
          </ul>
          {dados.podeCancelar ? (
            <FormField label="Motivo do cancelamento" name="motivo" required hint="Vai para o histórico de cada OS e do plano.">
              <Textarea aria-label="Motivo do cancelamento" value={motivo} rows={2} onChange={(e) => setMotivo(e.target.value)} />
            </FormField>
          ) : (
            <p className="text-sm text-ink-muted" data-sem-permissao-cancelar>Para cancelar em lote, é preciso a permissão Ordens de serviço › Excluir. As OS seguem na agenda.</p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-border">
            <Button type="button" variant="secondary" onClick={() => onFechar(0)} disabled={enviando}>Manter na agenda</Button>
            {dados.podeCancelar && (
              <Button type="button" variant="danger" onClick={cancelar} disabled={enviando} data-cancelar-futuras>
                {enviando && <Loader2 className="w-4 h-4 animate-spin" />} Cancelar {n === 1 ? "1 OS" : `${n} OS`}
              </Button>
            )}
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>,
    document.body,
  );
}

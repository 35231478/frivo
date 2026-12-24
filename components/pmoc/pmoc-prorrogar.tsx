"use client";

import { useEffect, useState } from "react";
import { CalendarPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { dataBR } from "@/lib/pmoc";
import { dataValida, somarMeses } from "@/lib/pmoc-renovacao";
import type { PreviaProrrogacao } from "@/lib/pmoc-prorrogacao-server";
import { plural } from "@/lib/texto/plural";

/** "Prorrogar": leva a expiração do mesmo plano mais à frente (sugestão: 1 mês) e mostra as visitas que entram, antes de confirmar */
export function PmocProrrogar({ pmocId, dataExpiracao, onFechar, onProrrogado }: {
  pmocId: string; dataExpiracao: string; onFechar: () => void; onProrrogado: (nova: string) => void;
}) {
  const [ate, setAte] = useState(() => somarMeses(dataExpiracao, 1));
  const [previa, setPrevia] = useState<PreviaProrrogacao | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    setPrevia(null); setErro("");
    if (!dataValida(ate)) return;
    let vivo = true;
    fetch(`/api/pmocs/${pmocId}/prorrogacao?ate=${ate}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => null) }))
      .then(({ ok, d }) => { if (!vivo) return; if (ok && d?.visitas) setPrevia(d); else setErro(d?.erro ?? "Não foi possível calcular as visitas. Tente de novo."); })
      .catch(() => { if (vivo) setErro("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [pmocId, ate]);

  async function prorrogar() {
    setSalvando(true); setErro("");
    try {
      const r = await fetch(`/api/pmocs/${pmocId}/prorrogacao`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataExpiracao: ate }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível prorrogar. Tente de novo."); return; }
      if (d.osGeradas == null) toast("Plano prorrogado, mas as OS não foram geradas. Abra o Cronograma e use “Reagendar atividades”.", "erro");
      else toast(`Plano prorrogado até ${dataBR(ate)}${d.osGeradas ? `: ${plural(d.osGeradas, "OS gerada", "OS geradas")}` : ""}.`);
      onProrrogado(ate);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Prorrogar PMOC" tamanho="sm">
      <div className="space-y-4 text-sm" data-modal-prorrogar>
        <FormField label="Nova data de expiração" required hint={`Hoje o plano expira em ${dataBR(dataExpiracao)}`}>
          <InputData aria-label="Nova data de expiração" value={ate} onChange={setAte} />
        </FormField>
        {!previa && !erro && dataValida(ate) && <p className="flex items-center gap-2 text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Calculando as visitas…</p>}
        {previa && (
          <div data-visitas-prorrogacao={previa.visitas.length}>
            <p className="font-semibold text-ink">{previa.visitas.length ? `${plural(previa.visitas.length, "visita entra", "visitas entram")} na agenda` : "Nenhuma visita nova até essa data"}</p>
            {previa.visitas.length > 0 && <ul className="mt-1 max-h-40 overflow-y-auto text-ink-muted tabular-nums">{previa.visitas.map((v, i) => <li key={i}>{dataBR(v.data)} · {v.servico}</li>)}</ul>}
          </div>
        )}
        {previa?.avisos.map((a) => <p key={a} className="text-xs text-atencao-texto" data-aviso-prorrogacao>{a}</p>)}
        {erro && <p role="alert" className="text-atrasado-texto" data-erro-prorrogacao>{erro}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" onClick={prorrogar} loading={salvando} disabled={!previa} data-confirmar-prorrogacao><CalendarPlus className="w-4 h-4" aria-hidden /> Prorrogar</Button>
        </div>
      </div>
    </Modal>
  );
}

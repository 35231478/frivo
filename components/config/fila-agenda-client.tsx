"use client";

import { useRouter } from "next/navigation";
import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputHora } from "@/components/ui/input-hora";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { filaDaAgendaSchema, type FilaDaAgenda } from "@/lib/calendario/fila-de-visitas";

/**
 * D-20, ajuste (22/12): a FILA DAS VISITAS que o cronograma do PMOC gera. A folga entre dois locais quando falta a
 * coordenada de um deles (com as duas, conta o deslocamento estimado) e o almoço de quem não tem intervalo na jornada.
 * Sem Configurações › gerenciar: só leitura.
 */
export function FilaAgendaClient({ inicial, podeEditar }: { inicial: FilaDaAgenda; podeEditar: boolean }) {
  const router = useRouter();
  const [folga, setFolga] = useState(String(inicial.folgaMin));
  const [almocoInicio, setAlmocoInicio] = useState(inicial.almocoInicio ?? "");
  const [almocoFim, setAlmocoFim] = useState(inicial.almocoFim ?? "");
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const lido = filaDaAgendaSchema.safeParse({ folgaMin: folga.trim() === "" ? NaN : Number(folga), almocoInicio: almocoInicio || null, almocoFim: almocoFim || null });
  const gravar = useGravarConfig("/api/configuracoes/agenda/fila", lido.data);

  async function salvar() {
    if (!lido.success) { setMsg(lido.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo."); return; }
    setSalvando(true); setMsg(null);
    try {
      const r = await gravar(lido.data);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      toast("Fila da agenda salva. Vale para as próximas visitas geradas.");
      router.refresh();
    } catch {
      setMsg("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <section className="space-y-3 mt-8" data-fila-agenda-config>
      <h2 className="font-display text-base font-semibold text-ink flex items-center gap-1.5">
        Fila das visitas do cronograma
        <Dica texto="O cronograma do PMOC põe as visitas do mesmo técnico uma depois da outra, dentro da jornada dele. Entre dois locais, conta o deslocamento estimado pelo endereço; sem coordenada, a folga abaixo." />
      </h2>
      <div className="card p-4 flex flex-wrap items-end gap-x-6 gap-y-4">
        <label className="space-y-1.5">
          <span className="block text-sm font-medium text-ink">Folga entre locais (min)</span>
          <Input type="number" inputMode="numeric" min={0} max={240} step={5} value={folga} onChange={(e) => { setFolga(e.target.value); setMsg(null); }}
            disabled={!podeEditar} className="w-28" aria-label="Folga entre locais em minutos" data-campo-folga />
        </label>
        <div className="space-y-1.5">
          <span className="flex items-center gap-1 text-sm font-medium text-ink">
            Almoço padrão
            <Dica texto="Vale para quem não tem intervalo na jornada (Equipes › Colaborador). Vazio, sem almoço." />
          </span>
          <div className="flex items-center gap-2 text-sm text-ink-muted">
            <span>das</span>
            <InputHora aria-label="Início do almoço padrão" value={almocoInicio} onChange={(h) => { setAlmocoInicio(h); setMsg(null); }} disabled={!podeEditar} className="w-24" />
            <span>às</span>
            <InputHora aria-label="Fim do almoço padrão" value={almocoFim} onChange={(h) => { setAlmocoFim(h); setMsg(null); }} disabled={!podeEditar} className="w-24" />
          </div>
        </div>
      </div>
      {msg && <p ref={aVista} role="alert" className="text-sm font-medium text-atrasado" data-erro-fila>{msg}</p>}
      {podeEditar ? (
        <div className="flex justify-end">
          <Button type="button" onClick={salvar} loading={salvando} data-salvar-fila>Salvar fila</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </section>
  );
}

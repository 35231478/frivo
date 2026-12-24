"use client";

import { useRef, useState } from "react";
import { toast } from "@/components/ui/avisos";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import { Select } from "@/components/ui/select";
import type { QuemEstava } from "@/lib/veiculos/uso";

/**
 * A multa no documento "Multa ou outro": a data, a hora e o condutor. Com data e hora, o condutor vem de quem usou o veículo
 * naquele momento (lib/veiculos/uso). Com a dupla no veículo, a tela pede a escolha. Sem uso no dia, a pessoa provável aparece como sugestão, sem preencher.
 */
export function MultaDoDocumento({ veiculoId, infracaoEm, condutorId, colaboradores, onMudar }: {
  veiculoId: string;
  /** "AAAA-MM-DDTHH:mm" (hora de Brasília); só a data = "AAAA-MM-DD" */
  infracaoEm: string; condutorId: string; colaboradores: { id: string; nome: string }[];
  onMudar: (m: { infracaoEm?: string; condutorId?: string }) => void;
}) {
  const [data, hora] = [infracaoEm.slice(0, 10), infracaoEm.slice(11, 16)];
  const [achado, setAchado] = useState<QuemEstava | null | undefined>(undefined);
  // O condutor que a tela preencheu: se a data ou a hora muda e a resposta não é mais certa, ele sai (o escolhido à mão fica)
  const preenchido = useRef("");
  // Só a última consulta vale: a resposta que chega depois de outra mudança desfaria a data e a hora digitadas
  const pedido = useRef(0);

  async function mudarQuando(d: string, h: string) {
    const quando = h ? `${d}T${h}` : d, n = ++pedido.current;
    onMudar({ infracaoEm: quando });
    setAchado(undefined);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(quando)) return;
    try {
      const r = await fetch(`/api/veiculos/${veiculoId}/historico?em=${encodeURIComponent(quando)}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (n !== pedido.current) return;
      if (!r.ok) { toast(j?.erro ?? "Não foi possível consultar o uso do veículo. Tente de novo.", "erro"); return; }
      const quem: QuemEstava | null = j.quem;
      setAchado(quem);
      const certo = quem?.certeza === "uso" ? quem.tecnicoId ?? "" : "";
      if (certo || (condutorId && condutorId === preenchido.current)) onMudar({ infracaoEm: quando, condutorId: certo });
      preenchido.current = certo;
    } catch { if (n === pedido.current) toast("Sem conexão. Tente de novo.", "erro"); }
  }
  const sugere = achado && achado.certeza !== "uso" && achado.tecnicoId && achado.tecnicoId !== condutorId;

  return (
    <div className="space-y-2" data-multa>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <FormField label="Data da infração" dica="Só para multa. A data e a hora estão na notificação."><InputData value={data} onChange={(v) => void mudarQuando(v, hora)} /></FormField>
        <FormField label="Hora da infração"><InputHora value={hora} onChange={(v) => void mudarQuando(data, v)} disabled={!data} /></FormField>
        <FormField label="Condutor" dica="Preenchido por quem usou o veículo na data e hora da infração. Com mais de uma pessoa no veículo, fica para escolher." className="col-span-2 sm:col-span-1">
          <Select value={condutorId} onChange={(e) => onMudar({ condutorId: e.target.value })} data-condutor-multa>
            <option value="">Não informado</option>
            {colaboradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
        </FormField>
      </div>
      {achado !== undefined && (
        <p className="text-xs text-ink-muted" role="status" data-condutor-achado={achado?.certeza ?? "nada"}>
          {achado ? `${achado.nome}: ${achado.motivo}.` : "Nenhum uso registrado perto desta data."}
          {achado?.certeza === "varios" && " Escolha o condutor."}
          {sugere && <> <button type="button" className="text-acento font-medium hover:underline" onClick={() => onMudar({ condutorId: achado.tecnicoId! })} data-usar-condutor>Usar como condutor</button></>}
        </p>
      )}
    </div>
  );
}

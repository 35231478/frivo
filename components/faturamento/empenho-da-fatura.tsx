"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { avisoDeSaldo } from "@/lib/contratos/empenhos";
import type { EmpenhoNaFatura } from "@/lib/contratos/empenhos-server";
import { formatarMoeda } from "@/lib/utils";

/** Na fatura do contrato público: de qual empenho ela sai e, com glosa, o motivo */
export function EmpenhoDaFatura({ medicaoId, dados: d, travada }: { medicaoId: string; dados: EmpenhoNaFatura; travada: boolean }) {
  const router = useRouter();
  const [motivo, setMotivo] = useState(d.glosaMotivo ?? "");
  const [ocupado, setOcupado] = useState<"empenho" | "motivo" | null>(null);
  const atual = d.opcoes.find((e) => e.id === d.atual);
  const aviso = atual ? avisoDeSaldo(atual) : null;

  async function gravar(oque: "empenho" | "motivo", corpo: object, mensagem: string) {
    setOcupado(oque);
    const r = await fetch(`/api/medicoes/${medicaoId}/empenho`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOcupado(null);
    if (!r?.ok) { toast(j?.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
    toast(mensagem);
    router.refresh();
  }

  return (
    <div className="card-padded space-y-4" data-empenho-da-fatura>
      <h2 className="card-title flex items-center gap-2"><Landmark className="h-4 w-4 text-primary-600" aria-hidden /> {d.opcoes.length ? d.glosa ? "Empenho e glosa" : "Empenho" : "Glosa"}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {d.opcoes.length > 0 && (
          <FormField label="Empenho" hint={atual ? `Saldo do empenho: ${formatarMoeda(atual.saldo)}` : undefined} dica="A fatura sai do saldo do empenho, e o número vai para a nota fiscal.">
            <Select value={d.atual ?? ""} disabled={travada || !!ocupado} placeholder="Selecione" onChange={(e) => gravar("empenho", { empenhoId: e.target.value || null }, e.target.value ? "Fatura ligada ao empenho." : "Fatura sem empenho.")} data-empenho-escolhido>
              {d.opcoes.map((e) => <option key={e.id} value={e.id}>{e.numero} · saldo {formatarMoeda(e.saldo)}</option>)}
            </Select>
          </FormField>
        )}
        {d.glosa > 0 && (
          <FormField label="Motivo da glosa" hint={`Glosa de ${formatarMoeda(d.glosa)} nesta fatura`} dica="Sai no documento da fatura, embaixo do desconto.">
            <div className="flex flex-col items-end gap-2">
              <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} disabled={travada} placeholder="Ex.: visita de março não realizada na unidade Centro" data-glosa-motivo />
              {motivo.trim() !== (d.glosaMotivo ?? "") && <Button size="sm" onClick={() => gravar("motivo", { glosaMotivo: motivo }, "Motivo da glosa salvo.")} loading={ocupado === "motivo"} data-salvar-glosa>Salvar o motivo</Button>}
            </div>
          </FormField>
        )}
      </div>
      {aviso && <p className="rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-aviso-saldo>{aviso}</p>}
    </div>
  );
}

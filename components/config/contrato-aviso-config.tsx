"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { FormField, FormSection } from "@/components/ui/form-field";
import { PADRAO_CONTRATO } from "@/lib/config/padroes";
import { CONTRATO_AVISO_DIAS_MAX, contratoAvisoDiasSchema } from "@/lib/contratos/renovacao";

/**
 * Configurações › Orçamentos e propostas › Contratos: quantos dias antes do fim da vigência o contrato aparece como
 * vencendo (rota própria, /api/configuracoes/contratos). Só com o módulo Contratos ligado; sem Configurações ›
 * gerenciar, só leitura.
 */
export function ContratoAvisoConfig({ inicial, podeEditar }: { inicial: number; podeEditar: boolean }) {
  const router = useRouter();
  const [dias, setDias] = useState(String(inicial));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (v: string) => { setDias(v); setErro(""); };

  async function salvar() {
    const lido = contratoAvisoDiasSchema.safeParse({ avisoDias: dias.trim() === "" ? Number.NaN : Number(dias) });
    if (!lido.success) { setErro(`Informe de 0 a ${CONTRATO_AVISO_DIAS_MAX} dias.`); return; }
    setSalvando(true);
    try {
      const r = await fetch("/api/configuracoes/contratos", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lido.data) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(typeof d?.erro === "string" ? d.erro : "Não foi possível salvar. Tente de novo."); return; }
      toast("Aviso do contrato salvo.");
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="bg-white rounded-card border border-surface-border p-6 space-y-6 mt-6" data-contrato-aviso-config>
      <fieldset disabled={!podeEditar} className="disabled:opacity-90">
        <FormSection title="Contratos">
          <FormField label="Aviso do fim da vigência (dias antes)" error={erro || undefined}
            dica="O contrato aparece como vencendo na lista, no painel inicial e em Pendências. Com 0, só no último dia. Vale também para os contratos já cadastrados.">
            <Input type="number" inputMode="numeric" min={0} max={CONTRATO_AVISO_DIAS_MAX} value={dias} onChange={(e) => mudar(e.target.value)} className="w-28" data-contrato-aviso-dias />
          </FormField>
        </FormSection>
      </fieldset>
      {podeEditar && (
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-linha">
          <VoltarAoPadrao aplicar={() => mudar(String(PADRAO_CONTRATO.contratoAvisoDias))} />
          <Button onClick={salvar} loading={salvando} data-salvar-contrato-aviso>Salvar aviso</Button>
        </div>
      )}
    </div>
  );
}

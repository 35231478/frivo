"use client";

/**
 * Dados fiscais › Cancelamento da NFS-e: o prazo da prefeitura para cancelar pelo emissor (lib/nfse/cancelamento). O
 * emissor não informa o prazo: a empresa diz como a prefeitura conta (dias depois da emissão ou até um dia do mês
 * seguinte). Fora dele, o "Cancelar nota" aponta a prefeitura. Vazio = a prefeitura decide ao receber o pedido.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { textoRegraPrazo, type RegraPrazo, type TipoPrazo } from "@/lib/nfse/cancelamento";

export function PrazoCancelamento({ podeEditar = true }: { podeEditar?: boolean }) {
  const [regra, setRegra] = useState<RegraPrazo | null>(null);
  const [tipo, setTipo] = useState<"" | TipoPrazo>("");
  const [valor, setValor] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    fetch("/api/fiscal/cancelamento-prazo").then(async (r) => {
      if (!r.ok) return;
      const d: RegraPrazo = await r.json();
      setRegra(d); setTipo(d.tipo ?? ""); setValor(d.valor != null ? String(d.valor) : "");
    }).catch(() => undefined);
  }, []);

  async function salvar() {
    setSalvando(true); setErro("");
    try {
      const r = await fetch("/api/fiscal/cancelamento-prazo", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: tipo || null, valor: tipo ? Number(valor) : null }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setRegra(d); toast("Prazo de cancelamento salvo.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  if (!regra) return null;
  return (
    <div className="rounded-card border border-surface-border p-4 space-y-3" data-prazo-cancelamento>
      <div>
        <p className="font-semibold text-ink text-sm">Cancelamento da NFS-e</p>
        <p className="text-xs text-ink-muted" data-regra-atual>{textoRegraPrazo(regra)}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end">
        <FormField label="Prazo da prefeitura">
          <Select value={tipo} onChange={(e) => setTipo(e.target.value as "" | TipoPrazo)} disabled={!podeEditar} data-campo="prazo-tipo">
            <option value="">Não informado</option>
            <option value="DIAS">Dias depois da emissão</option>
            <option value="MES_SEGUINTE">Até o dia do mês seguinte</option>
          </Select>
        </FormField>
        <FormField label={tipo === "MES_SEGUINTE" ? "Dia" : "Dias"}>
          <Input type="number" inputMode="numeric" min={tipo === "MES_SEGUINTE" ? 1 : 0} max={tipo === "MES_SEGUINTE" ? 31 : 365} value={valor}
            onChange={(e) => setValor(e.target.value)} disabled={!podeEditar || !tipo} data-campo="prazo-valor" />
        </FormField>
        {podeEditar && <Button variant="secondary" onClick={salvar} loading={salvando} data-acao="salvar-prazo">Salvar</Button>}
      </div>
      {erro && <p role="alert" className="text-sm text-atrasado" data-erro-prazo>{erro}</p>}
    </div>
  );
}

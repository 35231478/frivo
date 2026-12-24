"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { lerPrazo, MSG_PRAZO_INVALIDO } from "@/lib/encerramento/regras";

/** O prazo para reativar uma conta em encerramento (só o dono do Frivo). Quem já pediu fica com o prazo do pedido. */
export function PrazoEncerramento({ inicial }: { inicial: number }) {
  const [dias, setDias] = useState(String(inicial));
  const [salvo, setSalvo] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario({});

  async function salvar() {
    const n = lerPrazo(dias);
    if (!erros.validar(n === null ? { prazoDias: MSG_PRAZO_INVALIDO } : {})) return;
    setSalvando(true);
    try {
      const r = await fetch("/api/admin/encerramentos", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prazoDias: n }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível salvar o prazo. Tente de novo."); return; }
      setSalvo(n!);
      toast("Prazo salvo.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
    finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="card p-4 flex flex-wrap items-end gap-3" data-form-prazo>
        <div className="w-full sm:w-64">
          <FormField label="Prazo para reativar (dias)" name="prazoDias" required dica="Vale para os próximos pedidos. Conta já em encerramento fica com o prazo do dia do pedido.">
            <Input value={dias} onChange={(e) => setDias(e.target.value)} inputMode="numeric" data-campo="prazoDias" />
          </FormField>
        </div>
        <Button type="submit" loading={salvando} disabled={dias.trim() === String(salvo)} data-salvar-prazo>Salvar</Button>
      </form>
    </ErrosDoFormulario>
  );
}

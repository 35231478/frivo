"use client";

import { useEffect, useRef, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { lerChavePix } from "@/lib/financeiro/chave-pix";

/**
 * Chave Pix de quem recebe (forma Pix): o tipo entendido aparece embaixo. Com o fornecedor escolhido e o campo vazio, entra
 * a última chave usada com ele. Trocar o fornecedor tira a chave do outro (a que veio sozinha e a que a conta já tinha).
 */
export function CampoChavePix({ valor, onChange, fornecedorId }: { valor: string; onChange: (v: string) => void; fornecedorId: string | null }) {
  /** A chave que é do fornecedor escolhido, e não digitada agora */
  const doFornecedor = useRef(valor);
  const atual = useRef(valor); atual.current = valor;
  const [sugerida, setSugerida] = useState<string | null>(null);
  const anterior = useRef(fornecedorId);
  useEffect(() => {
    if (anterior.current !== fornecedorId) {
      anterior.current = fornecedorId;
      if (atual.current && atual.current === doFornecedor.current) { onChange(""); atual.current = ""; }
    }
    if (!fornecedorId || atual.current) return;
    let vale = true;
    void fetch(`/api/contas-pagar/chave-pix?fornecedorId=${encodeURIComponent(fornecedorId)}`).then((r) => (r.ok ? r.json() : null)).then((r) => {
      if (!vale || !r?.chave || atual.current) return;
      doFornecedor.current = r.chave; setSugerida(r.chave); onChange(r.chave);
    }).catch(() => {});
    return () => { vale = false; };
  }, [fornecedorId]); // eslint-disable-line react-hooks/exhaustive-deps
  const lida = valor.trim() ? lerChavePix(valor) : null;
  return (
    <FormField label="Chave PIX" name="chavePix" error={lida && !lida.ok ? lida.erro : undefined}>
      <Input value={valor} onChange={(e) => onChange(e.target.value)} name="chavePix" autoComplete="off" spellCheck={false} placeholder="CNPJ, CPF, celular, e-mail ou aleatória" />
      {lida?.ok && <p className="mt-1 text-xs text-ink-muted" data-tipo-chave>{lida.rotulo}{sugerida === valor && ", a última usada com o fornecedor"}</p>}
    </FormField>
  );
}

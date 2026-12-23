"use client";

import { useEffect } from "react";
import { toast, type TipoToast } from "@/components/ui/avisos";

/**
 * "Enviar por e-mail ao salvar" (22/12): o formulário envia logo depois de salvar e a tela recarrega no orçamento salvo.
 * O resultado do envio (enviado para quem, ou o erro) atravessa a recarga por esta aba (sessionStorage) e aparece aqui
 * uma vez, como aviso. Sem armazenamento (modo privado), o envio vale do mesmo jeito: só não há o aviso.
 */
const chave = (orcamentoId: string) => `frivo:orcamento-enviado:${orcamentoId}`;

export function guardarAvisoDoEnvio(orcamentoId: string, aviso: { tipo: TipoToast; msg: string }) {
  try { sessionStorage.setItem(chave(orcamentoId), JSON.stringify(aviso)); } catch { /* sem armazenamento */ }
}

export function AvisoDepoisDeSalvar({ orcamentoId }: { orcamentoId: string }) {
  useEffect(() => {
    let aviso: { tipo: TipoToast; msg: string } | null = null;
    try {
      const bruto = sessionStorage.getItem(chave(orcamentoId));
      if (bruto) { sessionStorage.removeItem(chave(orcamentoId)); aviso = JSON.parse(bruto); }
    } catch { aviso = null; }
    if (aviso?.msg) toast(aviso.msg, aviso.tipo === "erro" ? "erro" : "sucesso");
  }, [orcamentoId]);
  return null;
}

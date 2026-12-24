"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { formatarMoeda } from "@/lib/utils";

/**
 * CO-06 (decisão do Edione): "Desfazer" no reajuste aplicado, enquanto nenhuma cobrança saiu com o valor novo. O
 * servidor confere de novo (409 se já saiu) e devolve o aniversário para "Reajustes a aplicar".
 */
export function DesfazerReajuste({ contratoId, ano, valorAnterior, dispensado }: { contratoId: string; ano: number | null; valorAnterior: number; dispensado?: boolean }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);

  async function desfazer() {
    const ok = await confirmar({
      titulo: dispensado ? `Desfazer a dispensa de ${ano}?` : `Desfazer o reajuste${ano ? ` de ${ano}` : ""}?`,
      mensagem: dispensado ? "O reajuste volta a ser sugerido em Reajustes. O valor do contrato não muda." : `O contrato volta a ${formatarMoeda(valorAnterior)}${ano ? " e o aniversário volta para Reajustes" : ""}.`,
      confirmarTexto: "Desfazer",
    });
    if (!ok) return;
    setOcupado(true);
    try {
      const r = await fetch(`/api/contratos/${contratoId}/reajuste`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "DESFAZER", ano }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível desfazer o reajuste. Tente de novo.", "erro"); return; }
      toast(d.texto ?? "Reajuste desfeito.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(false); }
  }

  return (
    <button type="button" onClick={desfazer} disabled={ocupado} data-desfazer-reajuste={ano ?? "avulso"}
      className="inline-flex items-center gap-1 text-xs font-semibold text-acento hover:underline disabled:opacity-50">
      <Undo2 className="w-3.5 h-3.5" aria-hidden /> Desfazer
    </button>
  );
}

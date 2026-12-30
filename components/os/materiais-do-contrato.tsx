"use client";

import { numeroFatura } from "@/lib/faturamento/fatura";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { avisoDoModoNaOs, cobraAParte, type ModoMateriaisCampo } from "@/lib/contratos/materiais-campo";
import { LinkSePode } from "@/components/ui/link-se-pode";

/**
 * PJ4.2 (item 17) — na OS de contrato, junto do material de campo: onde o material conferido vai ser cobrado (a opção
 * do contrato) e, na "Cobrança à parte", o botão que fatura os materiais conferidos (nada fatura sozinho).
 */
export function MateriaisDoContrato({ osId, modo, aConferir, aFaturar, podeFaturar }: {
  osId: string; modo: ModoMateriaisCampo | null; aConferir: number; aFaturar: number; podeFaturar: boolean;
}) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [fatura, setFatura] = useState<{ id: string; numero: string } | null>(null);
  const aviso = avisoDoModoNaOs(modo);
  if (!aviso) return null;
  const mostraFaturar = cobraAParte(modo) && podeFaturar && aFaturar > 0 && !fatura;

  async function faturar() {
    const ok = await confirmar({
      titulo: "Faturar os materiais de campo conferidos?",
      mensagem: "Sai uma fatura só dos materiais desta OS, separada da medição do contrato.",
      confirmarTexto: "Faturar materiais",
    });
    if (!ok) return;
    setEnviando(true);
    try {
      const r = await fetch(`/api/ordens/${osId}/materiais-campo/faturar`, { method: "POST" });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível faturar os materiais. Tente de novo.", "erro"); return; }
      setFatura(d.fatura);
      toast(`Fatura ${numeroFatura(d.fatura.numero)} criada com ${d.itens} ${d.itens === 1 ? "material" : "materiais"}.`);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }

  return (
    <div className="mb-3 rounded-lg border border-surface-border bg-surface-alt/40 px-3 py-2.5 text-sm text-ink-muted flex flex-wrap items-center gap-3" data-materiais-contrato={modo ?? ""}>
      <span className="flex-1 min-w-[220px]">{aviso}{cobraAParte(modo) && aConferir > 0 ? " Confira os itens acima antes de faturar." : ""}</span>
      {mostraFaturar && (
        <Button type="button" variant="outline" onClick={faturar} disabled={enviando || aConferir > 0} className="min-h-[44px]" data-faturar-materiais>
          <Receipt className="w-4 h-4" aria-hidden /> {enviando ? "Faturando…" : "Faturar materiais"}
        </Button>
      )}
      {fatura && <LinkSePode semAcesso={null} href={`/financeiro/faturas/${fatura.id}`} className="text-acento-texto font-medium underline min-h-[44px] inline-flex items-center" data-fatura-materiais>Abrir a fatura {numeroFatura(fatura.numero)}</LinkSePode>}
    </div>
  );
}

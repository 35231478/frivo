"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Clock } from "lucide-react";
import { Avisos, confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";

/**
 * O relatório que exige responsável técnico, aberto pela empresa: o que falta e, para ele, "Assinar relatório". Sai
 * também no papel: a folha impressa antes da assinatura diz que está em revisão.
 */
export function FaixaRevisaoRt({ osId, texto, assinado, marca }: { osId: string; texto: string; assinado: boolean; /** Só para o responsável técnico, com a OS concluída */ marca: string | null }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  async function assinar() {
    const ok = await confirmar({
      titulo: "Assinar relatório", confirmarTexto: "Assinar",
      mensagem: "A assinatura do cadastro entra no relatório, e ele fica liberado para o cliente.",
    });
    if (!ok) return;
    setEnviando(true);
    try {
      const r = await fetch(`/api/ordens/${encodeURIComponent(osId)}/relatorio-rt`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ marca }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível assinar. Tente de novo.", "erro"); return; }
      toast("Relatório assinado."); router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }
  const Icone = assinado ? BadgeCheck : Clock;
  return (
    <div data-revisao-rt={assinado ? "ASSINADO" : "PENDENTE"}
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2 text-sm font-medium ${assinado ? "bg-ok-claro text-ok-texto" : "bg-atencao-claro text-atencao-texto"}`}>
      <span className="flex min-w-0 grow basis-60 items-start gap-2"><Icone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {texto}</span>
      {marca && <Button type="button" size="sm" className="print-hide min-h-[44px] shrink-0 sm:min-h-0" onClick={() => void assinar()} loading={enviando} data-assinar-rt>Assinar relatório</Button>}
      {/* A página de impressão fica fora do painel, que é quem mostra a pergunta e os avisos: sem isto o botão não faz nada */}
      <div className="print-hide"><Avisos /></div>
    </div>
  );
}

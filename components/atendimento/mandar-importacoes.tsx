"use client";

/**
 * IMPORTAÇÕES › entrada pelo WhatsApp (21/12): o botão "Mandar para Importações" embaixo da foto ou do PDF recebido na
 * conversa. Põe o arquivo na fila de despesas (lê na hora, como o envio pela tela) e troca o botão pelo link do
 * documento na fila. O mesmo arquivo de novo: avisa que já estava e mostra o link.
 */
import { useState } from "react";
import Link from "next/link";
import { Inbox, Loader2 } from "lucide-react";
import { toast } from "@/components/ui/avisos";

export function MandarParaImportacoes({ mensagemId }: { mensagemId: string }) {
  const [estado, setEstado] = useState<"livre" | "enviando" | { id: string }>("livre");
  async function mandar() {
    setEstado("enviando");
    try {
      const r = await fetch(`/api/atendimento/mensagens/${encodeURIComponent(mensagemId)}/importacoes`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível mandar para Importações. Tente de novo.", "erro"); setEstado("livre"); return; }
      toast(d.repetido ? "Este arquivo já estava em Importações." : d.lido ? "Foi para Importações. Confira lá antes de lançar." : "Foi para Importações. Preencha os dados lá.");
      setEstado({ id: d.id });
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
      setEstado("livre");
    }
  }
  if (typeof estado === "object") {
    return (
      <Link href={`/financeiro/importacoes?aba=pendentes&doc=${estado.id}`} className="mb-1 inline-flex items-center gap-1 text-xs text-primary-700 hover:underline" data-ver-importacoes>
        <Inbox className="w-3.5 h-3.5" aria-hidden />Ver em Importações
      </Link>
    );
  }
  return (
    <button type="button" onClick={mandar} disabled={estado === "enviando"} className="mb-1 inline-flex items-center gap-1 text-xs text-primary-700 hover:underline disabled:opacity-60" data-mandar-importacoes>
      {estado === "enviando" ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <Inbox className="w-3.5 h-3.5" aria-hidden />}
      Mandar para Importações
    </button>
  );
}

"use client";

import { useEffect } from "react";
import { registroAberto } from "@/lib/notificacoes/regras";
import { atualizarSino } from "@/lib/ui/sino";

/**
 * Abriu a OS, o orçamento, a fatura ou a pendência técnica: os avisos sobre ela contam como lidos, venha a pessoa do sino,
 * da lista, da Agenda ou do aviso no celular. O aviso que chega com o registro já aberto também. Sem nada por ler, não
 * pergunta nada ao servidor. Falhar não atrapalha: o aviso continua por ler.
 */
export function useLerAoAbrir(caminho: string, naoLidas: number) {
  useEffect(() => {
    if (!naoLidas) return;
    let vivo = true, pedido = false;
    const ler = () => {
      const aberto = registroAberto(caminho, window.location.search);
      if (pedido || !aberto || document.visibilityState !== "visible") return;
      pedido = true;
      fetch("/api/notificacoes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aberto }), keepalive: true })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (vivo && d?.marcadas > 0) atualizarSino(); })
        .catch(() => { pedido = false; });
    };
    ler();
    // O aviso que chegou com a aba escondida só conta como lido quando a pessoa volta para ela
    document.addEventListener("visibilitychange", ler);
    return () => { vivo = false; document.removeEventListener("visibilitychange", ler); };
  }, [caminho, naoLidas]);
}

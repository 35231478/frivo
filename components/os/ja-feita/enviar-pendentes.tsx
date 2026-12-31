"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/avisos";
import { temPorEnviar } from "@/lib/os/ja-feita/guardadas";

/**
 * OS do que já foi feito, confirmada sem internet: sobe sozinha quando o sinal volta, em qualquer tela do painel. Sem
 * nada por enviar, só lê uma marca do navegador (o envio nem é baixado). A tela do registro mostra o próprio resultado.
 */
const REPETIR_MS = 60_000;

export function EnviarJaFeitas({ usuarioId, app = false }: { usuarioId: string; app?: boolean }) {
  const router = useRouter(), tela = app ? "/tecnico/ja-feita" : "/ordens/ja-feita";
  useEffect(() => {
    const tentar = async () => {
      if (!temPorEnviar() || navigator.onLine === false) return;
      const { enderecoDaOs, enviarPendentes, resumoDoEnvio } = await import("@/lib/os/ja-feita/fila");
      const prontas = await enviarPendentes(usuarioId);
      if (window.location.pathname === tela) return;
      for (const g of prontas) {
        if (g.enviada) toast(resumoDoEnvio(g), "sucesso", { rotulo: "Abrir", onClick: () => router.push(enderecoDaOs(g)) });
        else toast(`Serviço já feito não registrado: ${g.erro}`, "erro", { rotulo: "Corrigir", onClick: () => router.push(`${tela}?abrir=${g.chave}`) });
      }
    };
    const chamar = () => { void tentar().catch(() => {}); };
    chamar();
    window.addEventListener("online", chamar);
    const id = setInterval(chamar, REPETIR_MS);
    return () => { window.removeEventListener("online", chamar); clearInterval(id); };
  }, [usuarioId, router, tela]);
  return null;
}

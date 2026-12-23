"use client";

/**
 * O contador de não lidas do Chat na barra inferior, separado da tela do Chat (components/tecnico/chat): a barra está em
 * toda tela, e a tela do Chat (com o leitor de QR das fotos) só carrega quando o técnico abre o Chat (velocidade, g1-09).
 */
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { avisarNovidades, useNovidades } from "@/components/chat/use-novidades";
import { URL_NOVIDADES_APP, ouvirPushNaAba } from "@/lib/chat/novidades-cliente";
import { useTecnico } from "@/components/tecnico/contexto";
import { dicaNaoLidas, rotuloNaoLidas } from "@/lib/tecnico/chat";

/**
 * O contador do item "Chat" da barra inferior: o que o escritório mandou e o técnico não leu. Vem do tempo real (o
 * mesmo laço que a conversa assina), em qualquer vista — sem baixar a conversa, que marcaria como lida.
 */
export function useNaoLidasChat(): number {
  const { motor } = useTecnico();
  const [n, setN] = useState(0);
  // Aparelho fraco (22/12): o contador pergunta com pausa (o rádio descansa); a conversa aberta segue em tempo real. Ao
  // voltar para o app ou chegar um push (mensagem do escritório), pergunta na hora
  useNovidades(URL_NOVIDADES_APP, (r) => { if (typeof r.naoLidas === "number") setN(r.naoLidas); }, !!motor, false);
  useEffect(() => (motor ? ouvirPushNaAba(() => avisarNovidades(URL_NOVIDADES_APP)) : undefined), [motor]);
  return n;
}

/** O selo do contador (barra inferior). `texto`: na linha da lista de conversas, só o número em negrito (sem pílula) */
export function SeloNaoLidas({ n, className, texto }: { n: number; className?: string; texto?: boolean }) {
  const r = rotuloNaoLidas(n);
  if (!r) return null;
  if (texto) return <span className={cn("shrink-0 text-base font-bold text-acento tabular-nums", className)} aria-label={dicaNaoLidas(n)} title={dicaNaoLidas(n)} data-nao-lidas={n}>{r}</span>;
  return (
    <span className={cn("min-w-5 h-5 px-1.5 rounded-full bg-acento text-white text-[11px] font-bold leading-5 text-center", className)}
      aria-label={dicaNaoLidas(n)} title={dicaNaoLidas(n)} data-nao-lidas={n}>{r}</span>
  );
}

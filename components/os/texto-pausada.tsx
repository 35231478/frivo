"use client";

import { useAgoraNoNavegador } from "@/lib/ui/use-agora";
import { textoPausada } from "@/lib/pausas/regras";

/**
 * QA-09: o "Pausada — motivo — há 12 min" das telas que nascem no servidor (lista de OS, atividades da OS). Calculado
 * com `new Date()` na renderização, o servidor e o navegador chegavam a minutos diferentes quando o minuto virava no
 * meio, e o React acusava erro de hidratação (#418). Agora o "há …" vem do relógio do navegador, depois de montar, e
 * se atualiza sozinho a cada meio minuto.
 */
export function TextoPausada({ pausa }: { pausa: { motivo: string; inicio: Date | string } }) {
  const agora = useAgoraNoNavegador();
  return <span data-texto-pausada={agora === null ? "sem-relogio" : "com-relogio"}>{textoPausada(pausa, agora)}</span>;
}

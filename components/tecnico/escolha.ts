import type { SituacaoEquipamento } from "@/lib/relatorio-os/situacao";

/**
 * Hotfix iPhone (06/12): o escolhido na barra dividida (Situação; OK / Atenção / N/A do checklist) era um cinza quase
 * igual ao fundo — no sol, o técnico não sabia se tinha marcado. Agora o escolhido tem a cor do que significa, sólida,
 * com letra branca e o check (contraste AA com branco: ok 5,0:1, atenção 5,0:1, atrasado 6,3:1, previsto 7,5:1; tokens
 * do tema, lib/ui/tokens.ts). O que não está escolhido continua neutro (branco, borda, letra cinza).
 */
export type Significado = "ok" | "atencao" | "parado" | "neutro";

export const ESCOLHIDO: Record<Significado, string> = {
  ok: "bg-ok border-ok text-white",
  atencao: "bg-atencao border-atencao text-white",
  parado: "bg-atrasado border-atrasado text-white",
  neutro: "bg-previsto border-previsto text-white",
};

export const NAO_ESCOLHIDO = "bg-white text-ink-muted";

/** A Situação: Normal verde, Atenção âmbar, Parado vermelho */
export const SIGNIFICADO_SITUACAO: Record<SituacaoEquipamento, Significado> = { FUNCIONANDO: "ok", COM_RESTRICAO: "atencao", PARADO: "parado" };

/** O checklist: OK verde, Atenção âmbar, N/A cinza escuro */
export const SIGNIFICADO_ITEM: Record<"OK" | "ATENCAO" | "NAO_SE_APLICA", Significado> = { OK: "ok", ATENCAO: "atencao", NAO_SE_APLICA: "neutro" };

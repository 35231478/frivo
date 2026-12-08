import type { SituacaoEquipamento } from "@/lib/relatorio-os/situacao";

/**
 * Hotfix iPhone (06/12): o escolhido na barra dividida (Situação; OK / Atenção / N/A do checklist) era um cinza quase
 * igual ao fundo — no sol, o técnico não sabia se tinha marcado. O escolhido é sólido, com letra branca e o check
 * (contraste AA com branco; tokens do tema, lib/ui/tokens.ts). O que não está escolhido continua neutro (branco, borda,
 * letra cinza).
 * P-15 (decisão do Edione, 08/12): "OK do checklist em cinza escuro; só Atenção e Parado com cor". O OK e o Normal
 * escolhidos ficam em cinza escuro (a cor do texto, `ink`), sem o verde; Atenção âmbar e Parado vermelho; o N/A no
 * cinza do "previsto", mais claro que o do OK.
 */
export type Significado = "normal" | "atencao" | "parado" | "neutro";

export const ESCOLHIDO: Record<Significado, string> = {
  normal: "bg-ink border-ink text-white",
  atencao: "bg-atencao border-atencao text-white",
  parado: "bg-atrasado border-atrasado text-white",
  neutro: "bg-previsto border-previsto text-white",
};

export const NAO_ESCOLHIDO = "bg-white text-ink-muted";

/** A Situação: Normal cinza escuro, Atenção âmbar, Parado vermelho */
export const SIGNIFICADO_SITUACAO: Record<SituacaoEquipamento, Significado> = { FUNCIONANDO: "normal", COM_RESTRICAO: "atencao", PARADO: "parado" };

/** O checklist: OK cinza escuro, Atenção âmbar, N/A cinza */
export const SIGNIFICADO_ITEM: Record<"OK" | "ATENCAO" | "NAO_SE_APLICA", Significado> = { OK: "normal", ATENCAO: "atencao", NAO_SE_APLICA: "neutro" };

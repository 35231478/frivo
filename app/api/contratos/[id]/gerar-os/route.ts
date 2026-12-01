import { NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";

/**
 * Gerar a OS do mês pelo CONTRATO saiu (anotação do dono, 30/11): a OS periódica nasce num lugar só, o plano de
 * manutenção (PMOC) ligado ao contrato — dois lugares gerando davam OS duplicada. A rota continua respondendo (uma tela
 * aberta antes da atualização) com 410 e o caminho certo, sem criar nada. A permissão é conferida antes, como era.
 */
export const MSG_GERAR_PELO_PLANO = "A OS periódica agora é gerada pelo plano de manutenção (PMOC) ligado ao contrato. Crie ou abra o plano na aba Planos de manutenção do contrato.";

export async function POST(_req: Request, _ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirAlgumaPermissao([["ordens", "criar"], ["contratos", "editar"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ erro: MSG_GERAR_PELO_PLANO }, { status: 410 });
}

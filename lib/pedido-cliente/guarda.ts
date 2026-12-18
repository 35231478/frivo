import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { MSG_SEM_PERMISSAO_VER_PEDIDO, podeVerPedidos } from "@/lib/pedido-cliente/acesso";

/**
 * SEG-18 (varredura de segurança 18/12): a primeira barreira de todas as rotas /api/pedidos-cliente/*.
 * - o app do colaborador não usa o pedido do cliente (a gaveta é do escritório: OS, orçamento, fatura): modo técnico, 403;
 * - quem não vê OS, orçamentos nem o financeiro não vê o pedido (antes bastava o login).
 * As permissões de informar, conferir e liberar continuam nas rotas. Retorna o 403 pronto ou null para seguir.
 */
export function barreiraPedidos(session: Session): NextResponse | null {
  const painel = bloqueioPainelTecnico(session);
  if (painel) return painel;
  if (!podeVerPedidos(session)) return NextResponse.json({ erro: MSG_SEM_PERMISSAO_VER_PEDIDO }, { status: 403 });
  return null;
}

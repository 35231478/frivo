import { NextRequest, NextResponse } from "next/server";
import { lerTokenDoPedido } from "@/lib/acesso/sessao-cookie";
import { motivoDoToken } from "@/lib/sessao-ativa";

/**
 * POST { } → { encerrado }: o app do técnico pergunta por que a sessão deste aparelho foi recusada. `encerrado` só com o
 * login, o colaborador ou a empresa inativos: o app apaga as cópias do aparelho. Sessão vencida, senha trocada, outro
 * aparelho, cookie ilegível ou falha do banco: false (nada se apaga). Só lê o cookie de quem pede, e não diz o motivo.
 */
export async function POST(req: NextRequest) {
  const lido = await lerTokenDoPedido(req);
  const motivo = await motivoDoToken(lido?.token ?? null);
  return NextResponse.json({ encerrado: motivo === "inativo" }, { headers: { "Cache-Control": "no-store" } });
}

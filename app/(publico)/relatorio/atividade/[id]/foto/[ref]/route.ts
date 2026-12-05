import { NextRequest } from "next/server";
import { escopoDaAtividade, respostaFotoLink } from "@/lib/relatorio-os/foto-servir";

export const dynamic = "force-dynamic";

/**
 * Uma foto do relatório da atividade: /relatorio/atividade/<id>/foto/<ref>?t=<token>&tam=mini|cheia. O mesmo segredo
 * da página: sem o token certo, ou foto que não é desta atividade (e da empresa dela), a mesma 404.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; ref: string }> }) {
  const { id, ref } = await params;
  const sp = req.nextUrl.searchParams;
  return respostaFotoLink(await escopoDaAtividade(id, sp.get("t")), ref, sp.get("tam"));
}

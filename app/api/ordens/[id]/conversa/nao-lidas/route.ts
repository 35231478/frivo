import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { naoLidasDaOs } from "@/lib/chat/nao-lidas-os-server";

type Params = { params: Promise<{ id: string }> };
const MSG_APP = "No modo técnico, a conversa da OS é pelo app.";

/**
 * Ficha da OS, parte 4: GET /api/ordens/[id]/conversa/nao-lidas — as mensagens não lidas da OS para o botão
 * "Conversa e histórico" e as abas da gaveta: `{ tecnico, equipes, equipesAtiva }`. Só conta (não marca como lida).
 * A mesma guarda da conversa: ver OS, fora do modo técnico, e o "Ver só os próprios" (fora dele, 404).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  if (escopoDaSessao(guard.session).restrito) return NextResponse.json({ erro: MSG_APP }, { status: 403 });
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const r = await naoLidasDaOs(guard.session.user.empresaId, guard.session.user.id, id);
  if (!r) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } });
}

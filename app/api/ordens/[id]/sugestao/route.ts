import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { diaValido } from "@/lib/os/visitas";
import { sugestoesDaGaveta } from "@/lib/calendario/sugestao-server";

/**
 * As SUGESTÕES da gaveta "Editar OS" (calendário e central): o horário da visita (`atividadeId`) e o prazo
 * para finalizar, a partir do dia `data` ("AAAA-MM-DD"; sem ele, hoje). Só leitura — nada é gravado; a
 * gaveta mostra "Usar …" e só vale quando a pessoa clica e salva. Ordens › Visualizar; a OS de outra
 * empresa (ou fora do "Ver só os próprios") é 404.
 * GET /api/ordens/[id]/sugestao?atividadeId=…&data=AAAA-MM-DD → { hora: {hora, motivo} | null, prazo: {dias, data, motivo} | null }
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  const sp = req.nextUrl.searchParams;
  const data = sp.get("data") || chaveDiaBR(new Date());
  if (!diaValido(data)) return NextResponse.json({ erro: "Data inválida. Confira o campo." }, { status: 400 });
  const sugestoes = await sugestoesDaGaveta(prisma, session.user!.empresaId, id, { atividadeId: sp.get("atividadeId") || null, dia: data });
  if (!sugestoes) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(sugestoes);
}

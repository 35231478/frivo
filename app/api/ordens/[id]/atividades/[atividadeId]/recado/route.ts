import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { gravarRecado } from "@/lib/os/continuidade-server";
import { RECADO_MAX } from "@/lib/os/continuidade";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

const corpoSchema = z.object({ texto: z.string().max(RECADO_MAX, `Recado com no máximo ${RECADO_MAX} caracteres.`).nullable() }).strict();

/**
 * A26: PUT { texto } — o escritório escreve ou corrige o "Recado para a próxima equipe" da atividade (vazio apaga).
 * Interno: não sai no relatório do cliente.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await gravarRecado({ empresaId: guard.session.user.empresaId, usuarioId: guard.session.user.id, atividadeId, osId: id, texto: corpo.data.texto });
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}

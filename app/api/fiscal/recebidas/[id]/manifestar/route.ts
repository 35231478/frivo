import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";
import { manifestar } from "@/lib/notas-recebidas/nfe-server";
import { MANIFESTACOES_CONCLUSIVAS } from "@/lib/notas-recebidas/nfe";

type Params = { params: Promise<{ id: string }> };

const Corpo = z.object({
  operacao: z.enum(MANIFESTACOES_CONCLUSIVAS, { message: "Escolha a manifestação." }),
  justificativa: z.string().max(1000).optional().nullable(),
});

/**
 * POST /api/fiscal/recebidas/[id]/manifestar — a manifestação conclusiva da NF-e recebida (Confirmação da operação,
 * Desconhecimento da operação ou Operação não realizada, esta com justificativa). Vai à SEFAZ pelo PlugNotas e fica
 * "enviada" até a busca seguinte conferir a resposta. Financeiro › Fiscal (quem cuida do certificado e do emitente);
 * empresa da sessão (nota de outra empresa = 404).
 */
export async function POST(req: Request, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const corpo = Corpo.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { id } = await params;
  try {
    return NextResponse.json(await manifestar(guard.session.user!.empresaId, id, corpo.data.operacao, corpo.data.justificativa));
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

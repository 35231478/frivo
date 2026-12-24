import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { MOTIVO_RECUSA_DESCONTO_MAX } from "@/lib/orcamentos/aprovacao-desconto";
import { decidirDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";

const corpo = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("aprovar") }),
  z.object({
    acao: z.literal("recusar"),
    motivo: z.string({ required_error: "Informe o motivo da recusa." }).trim().min(3, "Informe o motivo da recusa.").max(MOTIVO_RECUSA_DESCONTO_MAX, "Motivo longo demais. Encurte o texto."),
  }),
]);

/** Aprova ou recusa (com motivo) o desconto acima do limite. Quem pediu não decide o próprio, a não ser o Administrador */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "aprovarDesconto");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const d = corpo.safeParse(await req.json().catch(() => null));
  if (!d.success) return erroDeValidacao(d.error);
  const r = await decidirDesconto(user.empresaId, id, d.data, user);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}

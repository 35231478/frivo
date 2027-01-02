import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { enviarOrcamentoAoCliente } from "@/lib/orcamentos/envio-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";

/** `confirmado`: a pessoa disse que mandou pelo e-mail do aparelho (o servidor não tem como saber) */
const corpoSchema = z.object({ canal: z.enum(["EMAIL", "WHATSAPP", "LINK"]).optional(), confirmado: z.boolean().optional() }).nullable();

/** Envia a proposta ao cliente e registra na linha do tempo. A regra é a de lib/orcamentos/envio-server, a mesma da conversa */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Canal de envio inválido. Atualize a página e tente de novo." }, { status: 400 });
  const r = await enviarOrcamentoAoCliente({ ...corpo.data, empresaId: session.user!.empresaId, usuarioId: session.user!.id, id, origem: new URL(req.url).origin });
  return NextResponse.json(r.corpo, { status: r.status });
}

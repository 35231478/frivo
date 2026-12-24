import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { lerTokenDeAvisos } from "@/lib/mensagens/parar-link";
import { definirAviso } from "@/lib/mensagens/parar-server";

const corpo = z.object({ email: z.string().max(320), receber: z.boolean() }).strict();
const ERRO_LINK = "Link inválido. Abra de novo o link do e-mail.";

/**
 * Parar ou voltar a receber, pelo link assinado do e-mail. A empresa, o assunto e os e-mails vêm do link; do corpo, só
 * qual deles. Sem corpo JSON, é o botão "Cancelar inscrição" do próprio provedor (RFC 8058), que só vai com um e-mail.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const link = lerTokenDeAvisos((await params).token);
  if (!link) return NextResponse.json({ erro: ERRO_LINK }, { status: 404 });
  const umClique = !(req.headers.get("content-type") ?? "").includes("json");
  const lido = umClique ? { success: link.emails.length === 1, data: { email: link.emails[0], receber: false } } : corpo.safeParse(await req.json().catch(() => null));
  const dados = lido.success ? lido.data : null;
  const email = dados && link.emails.find((e) => e === dados.email.trim().toLowerCase());
  if (!dados || !email) return NextResponse.json({ erro: ERRO_LINK }, { status: 400 });
  if (!(await definirAviso({ empresaId: link.empresaId, email, grupo: link.grupo, receber: dados.receber })))
    return NextResponse.json({ erro: "Não foi possível salvar. Tente de novo mais tarde." }, { status: 503 });
  return NextResponse.json({ ok: true, email, receber: dados.receber });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { lerTokenDeAvisos } from "@/lib/mensagens/parar-link";
import { definirAviso } from "@/lib/mensagens/parar-server";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";

const corpo = z.object({ email: z.string().max(320), receber: z.boolean() }).strict();
const muitas = (minutos: number) => NextResponse.json({ erro: `Muitas tentativas. Tente de novo em ${minutos} min.` }, { status: 429 });
const ERRO_LINK = "Link inválido. Abra de novo o link do e-mail.";

/**
 * Parar ou voltar a receber, pelo link assinado do e-mail. A empresa, o assunto e os e-mails vêm do link; do corpo, só
 * qual deles. Sem corpo JSON, é o botão "Cancelar inscrição" do próprio provedor (RFC 8058), que só vai com um e-mail.
 * Limites (lib/acesso/limite): link recusado conta por IP; mudança, por link.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = lerTokenDeAvisos(token);
  if (!link) {
    const ip = { ip: ipDaRequisicao(req.headers) };
    const bloqueio = await conferirBloqueio("AVISOS_LINK", ip);
    if (bloqueio.bloqueado) return muitas(bloqueio.minutos);
    await registrarTentativa("AVISOS_LINK", ip);
    return NextResponse.json({ erro: ERRO_LINK }, { status: 404 });
  }
  const umClique = !(req.headers.get("content-type") ?? "").includes("json");
  const lido = umClique ? { success: link.emails.length === 1, data: { email: link.emails[0], receber: false } } : corpo.safeParse(await req.json().catch(() => null));
  const dados = lido.success ? lido.data : null;
  const email = dados && link.emails.find((e) => e === dados.email.trim().toLowerCase());
  if (!dados || !email) return NextResponse.json({ erro: ERRO_LINK }, { status: 400 });
  const alvo = { usuarioId: token };
  const bloqueio = await conferirBloqueio("AVISOS_MUDANCA", alvo);
  if (bloqueio.bloqueado) return muitas(bloqueio.minutos);
  await registrarTentativa("AVISOS_MUDANCA", alvo);
  if (!(await definirAviso({ empresaId: link.empresaId, email, grupo: link.grupo, receber: dados.receber })))
    return NextResponse.json({ erro: "Não foi possível salvar. Tente de novo mais tarde." }, { status: 503 });
  return NextResponse.json({ ok: true, email, receber: dados.receber });
}

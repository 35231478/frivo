import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { enviarTesteDoModelo } from "@/lib/email";
import { motivoNaoUsarRemetente } from "@/lib/email-remetente";

const schema = z.object({
  assunto: z.string().trim().min(1).max(500),
  corpo: z.string().trim().min(1).max(200_000),
  remetenteEmail: z.string().trim().max(254).nullable().default(null),
});

/**
 * "Enviar um teste para mim": o modelo como está na tela, com os dados de exemplo, SÓ para o e-mail de quem está
 * logado (o destino não vem do pedido). Configurações › gerenciar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { empresaId, email } = guard.session.user;
  const { id } = await params;
  const modelo = await prisma.emailTemplate.findFirst({ where: { id, empresaId }, select: { tipo: true } });
  if (!modelo) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Preencha o assunto e o corpo do e-mail." }, { status: 400 });
  if (!email) return NextResponse.json({ erro: "O usuário não tem e-mail no cadastro." }, { status: 400 });
  const fixo = parsed.data.remetenteEmail || null;
  if (fixo) {
    const cfg = await prisma.emailConfig.findUnique({ where: { empresaId }, select: { remetente: true } });
    const motivo = motivoNaoUsarRemetente(fixo, cfg?.remetente);
    if (motivo) return NextResponse.json({ erro: motivo, campo: "remetenteEmail" }, { status: 400 });
  }
  const r = await enviarTesteDoModelo(empresaId, email, { tipo: modelo.tipo, assunto: parsed.data.assunto, corpo: parsed.data.corpo, remetenteEmail: fixo });
  if (!r.ok) return NextResponse.json({ erro: r.erro ?? "Não foi possível enviar o teste. Tente de novo." }, { status: 422 });
  return NextResponse.json({ ok: true, para: email });
}

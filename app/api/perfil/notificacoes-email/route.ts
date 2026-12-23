import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CHAVE_PREFERENCIA_EMAIL, emailLigado, lerPreferenciaEmail, tiposEmailDoUsuario } from "@/lib/notificacoes-email/tipos";
import { lerPreferenciaEmailDe } from "@/lib/notificacoes-email/servidor";

/**
 * Meu perfil › Preferências › E-mails: os avisos por e-mail que ESTA pessoa recebe (pelo perfil de acesso), cada um
 * ligado ou não. Só a própria preferência (a sessão diz quem é: um usuário não mexe na do outro, nem de outra empresa).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const u = session.user;
  const pref = await lerPreferenciaEmailDe(u.id);
  return NextResponse.json(tiposEmailDoUsuario(u.permissoes, u.role).map((t) => ({ id: t.id, rotulo: t.rotulo, dica: t.dica, ligado: emailLigado(pref, t.id) })));
}

/** PUT { TIPO: boolean, … }: liga/desliga; tipos que a pessoa não recebe são ignorados. */
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const u = session.user;
  const pedido = lerPreferenciaEmail(await req.json().catch(() => null));
  const permitidos = new Set(tiposEmailDoUsuario(u.permissoes, u.role).map((t) => t.id));
  const atual = await lerPreferenciaEmailDe(u.id);
  for (const [tipo, ligado] of Object.entries(pedido)) if (permitidos.has(tipo as never)) atual[tipo as keyof typeof atual] = ligado;
  await prisma.preferenciaUsuario.upsert({
    where: { usuarioId_chave: { usuarioId: u.id, chave: CHAVE_PREFERENCIA_EMAIL } },
    update: { valor: atual }, create: { usuarioId: u.id, chave: CHAVE_PREFERENCIA_EMAIL, valor: atual },
  });
  return NextResponse.json({ ok: true });
}

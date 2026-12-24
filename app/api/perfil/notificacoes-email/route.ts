import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { emailLigado, lerPreferenciaEmail, tiposEmailDoUsuario } from "@/lib/notificacoes-email/tipos";
import { gravarPreferenciaEmailDe, lerPreferenciaEmailDe } from "@/lib/notificacoes-email/servidor";

/**
 * Meu perfil › Preferências › E-mails: os avisos por e-mail que ESTA pessoa recebe (pelo perfil de acesso), cada um
 * ligado ou não. Só a própria preferência (a sessão diz quem é: um usuário não mexe na do outro, nem de outra empresa).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  const pref = await lerPreferenciaEmailDe(u.id);
  return NextResponse.json(tiposEmailDoUsuario(u.permissoes, u.role).map((t) => ({ id: t.id, rotulo: t.rotulo, dica: t.dica, ligado: emailLigado(pref, t.id) })));
}

/** PUT { TIPO: boolean, … }: liga/desliga; tipos que a pessoa não recebe são ignorados. */
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  await gravarPreferenciaEmailDe(u.id, tiposEmailDoUsuario(u.permissoes, u.role), lerPreferenciaEmail(await req.json().catch(() => null)));
  return NextResponse.json({ ok: true });
}

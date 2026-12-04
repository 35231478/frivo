import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contaDaEmpresa, contaParaTela } from "@/lib/whatsapp/conta-server";
import { conectarPeloEmbeddedSignup, conectarSchema } from "@/lib/whatsapp/embedded-signup-server";

/**
 * Configurações › WhatsApp — o fim do botão "Conectar WhatsApp" (Embedded Signup, PR 5). Recebe o `code`, o número e
 * a WABA que o fluxo da Meta devolveu no navegador. Só "Gerenciar"; sem o app do Frivo no ambiente, 404 (o botão nem
 * aparece). Nada daqui vai para log.
 */
const base = (req: NextRequest) => (process.env.NEXTAUTH_URL ?? req.nextUrl.origin).replace(/\/$/, "");

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const parsed = conectarSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const campo = issue?.path.join(".");
    return NextResponse.json({ erro: campo === "pin" ? issue!.message : "A Meta não devolveu os dados da conexão. Conecte de novo.", campo }, { status: 400 });
  }
  const { empresaId, id: usuarioId } = guard.session.user;
  const r = await conectarPeloEmbeddedSignup(empresaId, usuarioId ?? null, parsed.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro, campo: r.campo }, { status: r.status });
  return NextResponse.json({ ok: true, avisos: r.avisos, conta: contaParaTela(await contaDaEmpresa(empresaId), base(req)) });
}

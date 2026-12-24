import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { configEnvioSchema } from "@/lib/relatorio-envio/regras";
import { configDoEnvio, salvarConfigEnvio } from "@/lib/relatorio-envio/server";

/**
 * ENVIO DO RELATÓRIO da empresa da sessão (R2): o modo (conferir antes ou automático ao concluir a OS) e o modelo da
 * mensagem. GET: Configurações › visualizar. PUT: Configurações › gerenciar.
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await configDoEnvio(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const parsed = configEnvioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  return NextResponse.json(await salvarConfigEnvio(guard.session.user!.empresaId, parsed.data));
}

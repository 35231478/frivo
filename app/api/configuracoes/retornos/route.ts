import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { configRetornoSchema } from "@/lib/retornos/regras";
import { configDoRetorno, salvarConfigRetorno } from "@/lib/retornos/config-servidor";

/**
 * RETORNO PROGRAMADO da empresa da sessão: os dias de aviso antes da data prevista (padrão de fábrica 30) e o texto da
 * mensagem pronta (vazio = o de fábrica). GET: Configurações › visualizar. PUT: Configurações › gerenciar, com o
 * módulo Retorno programado ligado.
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await configDoRetorno(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const desligado = await exigirModuloNaApi(empresaId, "retornos");
  if (desligado) return desligado;
  const parsed = configRetornoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  return NextResponse.json(await salvarConfigRetorno(empresaId, parsed.data));
}

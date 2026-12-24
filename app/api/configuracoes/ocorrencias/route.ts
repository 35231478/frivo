import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { configOcorrenciasSchema } from "@/lib/ocorrencias/regras";
import { dadosConfigOcorrencias, salvarConfigOcorrencias } from "@/lib/ocorrencias/config-server";
import { respostaDoErro } from "@/lib/ocorrencias/api-server";

/**
 * A34 — Configurações › Ocorrências da empresa da sessão: ligada, reincidência, lembretes, comissão por indicação e a
 * tabela "Quem trata" por tipo. GET: Configurações › visualizar. PUT: Configurações › gerenciar.
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await dadosConfigOcorrencias(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const parsed = configOcorrenciasSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Configuração inválida. Confira os campos e tente de novo.");
  try {
    return NextResponse.json(await salvarConfigOcorrencias(guard.session.user!.empresaId, parsed.data));
  } catch (e) {
    return respostaDoErro(e);
  }
}

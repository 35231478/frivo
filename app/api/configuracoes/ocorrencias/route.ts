import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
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
  const envio = await lerEnvioDaRota(req);
  const parsed = configOcorrenciasSchema.safeParse(envio.corpo);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Configuração inválida. Confira os campos e tente de novo.");
  const atual = await dadosConfigOcorrencias(guard.session.user!.empresaId);
  const { dados, recusa } = conferirConfig(envio, parsed.data, { ...atual.config, regras: atual.regras },
    { reincidenciaDias: "Dias da reincidência", lembretes: "Lembretes", regras: "Quem trata" }, (v) => configOcorrenciasSchema.safeParse(v).data);
  if (recusa) return recusa;
  try {
    return NextResponse.json(await salvarConfigOcorrencias(guard.session.user!.empresaId, dados));
  } catch (e) {
    return respostaDoErro(e);
  }
}

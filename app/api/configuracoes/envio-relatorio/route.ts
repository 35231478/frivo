import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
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
  const envio = await lerEnvioDaRota(req);
  const parsed = configEnvioSchema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const { dados, recusa } = conferirConfig(envio, parsed.data, await configDoEnvio(guard.session.user!.empresaId),
    { modo: "Quando enviar", mensagem: "Mensagem do envio" }, (v) => configEnvioSchema.safeParse(v).data);
  if (recusa) return recusa;
  return NextResponse.json(await salvarConfigEnvio(guard.session.user!.empresaId, dados));
}

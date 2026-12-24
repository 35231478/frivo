import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { rotuloDaJornada } from "@/lib/atendimento/prazo";
import { contaDaEmpresa } from "@/lib/whatsapp/conta-server";
import { gravarPreferencias, lerPreferencias, preferenciasSchema, textoSugerido } from "@/lib/whatsapp/preferencias";

/**
 * Configurações › WhatsApp — os ALARMES e a RESPOSTA AUTOMÁTICA fora do expediente (PR 5). Só "Atendimento pelo
 * WhatsApp › Gerenciar", com o módulo ligado. Ficam na `config` da conta (nenhum SQL); sem número conectado, 404.
 *  - GET: as preferências (com os padrões), o texto sugerido e o horário comercial da empresa (a conta usa ele).
 *  - PUT: grava; vazio num alarme = desligado; texto vazio = o sugerido.
 */
async function contexto(empresaId: string) {
  const [conta, jornada] = await Promise.all([contaDaEmpresa(empresaId), jornadaDaEmpresa(prisma, empresaId)]);
  return { conta, jornada };
}

export async function GET() {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { conta, jornada } = await contexto(guard.session.user.empresaId);
  if (!conta) return NextResponse.json({ erro: "Conecte o número antes." }, { status: 404 });
  return NextResponse.json({ preferencias: lerPreferencias(conta.config), textoSugerido: textoSugerido(jornada), horario: rotuloDaJornada(jornada) });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { conta, jornada } = await contexto(guard.session.user.empresaId);
  if (!conta) return NextResponse.json({ erro: "Conecte o número antes." }, { status: 404 });
  const envio = await lerEnvioDaRota(req);
  const parsed = preferenciasSchema.safeParse(envio.corpo);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ erro: issue?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campo: issue?.path.join(".") }, { status: 400 });
  }
  const { dados, recusa } = conferirConfig(envio, parsed.data, lerPreferencias(conta.config),
    { alarmes: "Alarmes", respostaAutomatica: "Resposta automática" }, (v) => preferenciasSchema.safeParse(v).data);
  if (recusa) return recusa;
  const config = gravarPreferencias(conta.config, dados);
  await prisma.whatsappConta.update({ where: { id: conta.id }, data: { config: config as object } });
  return NextResponse.json({ ok: true, preferencias: lerPreferencias(config), textoSugerido: textoSugerido(jornada), horario: rotuloDaJornada(jornada) });
}

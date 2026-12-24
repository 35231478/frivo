import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { emailConfigAtiva } from "@/lib/email";
import { MSG_REGUA, motivoNaoSalvarRegua, motivoNaoSalvarWhatsapp, semModelosSumidos } from "@/lib/financeiro/regua-cobranca";
import { clientesForaDaRegua, configRegua, salvarConfigRegua } from "@/lib/financeiro/regua-cobranca-server";
import { situacaoWhatsapp } from "@/lib/financeiro/regua-whatsapp-server";

/**
 * Cobrança C2 — Configurações › Régua de cobrança da empresa da sessão. GET: quem cuida de Contas a receber ou vê as
 * Configurações (a régua, os clientes fora dela e se o e-mail transacional está ativo). PUT: Configurações › gerenciar.
 * C3: o WhatsApp da régua (ligado e os modelos escolhidos) e, no GET, a situação do WhatsApp da empresa (módulo,
 * número conectado e os modelos ativos). Os modelos são conferidos no servidor: só os ativos do número da empresa.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["financeiro", "contasReceber"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const [cfg, fora, email, wa] = await Promise.all([configRegua(empresaId), clientesForaDaRegua(empresaId), emailConfigAtiva(empresaId), situacaoWhatsapp(empresaId)]);
  return NextResponse.json({ ...cfg, clientesFora: fora, emailAtivo: email, situacaoWhatsapp: wa });
}

const idModelo = z.string().trim().max(40).nullable().transform((v) => v || null);
const schema = z.object({
  ativa: z.boolean(), dias: z.array(z.number()), maxEnvios: z.number(),
  whatsapp: z.object({ ativo: z.boolean(), modeloAntesId: idModelo, modeloAtrasoId: idModelo }).optional(),
});

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  // Caçada PC-4: com o módulo desligado a tela some; a API também não grava (403 com o módulo)
  const desligado = await exigirModuloNaApi(guard.session.user!.empresaId, "financeiro");
  if (desligado) return desligado;
  const envio = await lerEnvioDaRota(req);
  const parsed = schema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: MSG_REGUA.diasInvalidos }, { status: 400 });
  const motivo = motivoNaoSalvarRegua(parsed.data);
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 400 });
  const empresaId = guard.session.user!.empresaId;
  const { dados, recusa } = conferirConfig(envio, parsed.data, await configRegua(empresaId),
    { dias: "Dias dos lembretes", maxEnvios: "Máximo de envios", whatsapp: "Lembretes pelo WhatsApp" }, (v) => schema.safeParse(v).data);
  if (recusa) return recusa;
  let w = dados.whatsapp;
  if (w) {
    const situacao = await situacaoWhatsapp(empresaId);
    w = semModelosSumidos(w, situacao.modelos); // desligado, o modelo que sumiu vira "Não mandar" (não trava a tela)
    // Ligar exige o módulo e o número; desligar (ou só guardar a escolha) sempre pode
    const motivoWa = (w.ativo && !situacao.modulo) ? "O Atendimento pelo WhatsApp não está contratado nesta empresa."
      : (w.ativo && !situacao.conectado) ? "Nenhum número de WhatsApp conectado: conecte em Configurações › WhatsApp."
      : motivoNaoSalvarWhatsapp(w, situacao.modelos);
    if (motivoWa) return NextResponse.json({ erro: motivoWa, campo: "whatsapp" }, { status: 400 });
  }
  return NextResponse.json(await salvarConfigRegua(empresaId, { ...dados, whatsapp: w }));
}

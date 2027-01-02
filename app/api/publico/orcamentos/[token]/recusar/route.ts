import { NextRequest, NextResponse } from "next/server";
import { agendarPush, notificarRespostaOrcamento } from "@/lib/push/eventos";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { diaCivilPassou } from "@/lib/fuso";
import { ipDaRequisicao, MOTIVO_RECUSA_MAX, MOTIVO_RECUSA_MIN } from "@/lib/orcamentos/ciclo";
import { avisarResponsavel, registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { orcamentoVencidoNoLink, respostaLinkVencido, SELECT_VALIDADE_ORCAMENTO } from "@/lib/publico/validade-server";
import { corpoJaRespondido, corpoVersaoNova, fraseDoOrcamentoRespondido, respondeVersaoAntiga } from "@/lib/publico/ja-respondido";
import { ONDE_DESCONTO_LIVRE, travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

const recusaSchema = z.object({
  nome: z.string().trim().min(3, "Informe seu nome.").max(120),
  motivo: z.string().trim().min(MOTIVO_RECUSA_MIN, "Informe o motivo da recusa.").max(MOTIVO_RECUSA_MAX, "Motivo muito longo."),
});

/** Já respondido (a resposta de antes pode ter se perdido na internet do cliente): 409, e a tela mostra o que vale */
function naoResponde(status: string) {
  const frase = fraseDoOrcamentoRespondido(status);
  return frase
    ? NextResponse.json(corpoJaRespondido(frase), { status: 409 })
    : NextResponse.json({ erro: "Este orçamento não está aberto para resposta. Fale com a empresa." }, { status: 400 });
}

/**
 * Recusa no link público: nome de quem recusa e o motivo, com data/hora e IP. Mesmas regras do
 * aceite (só ENVIADO e dentro da validade; troca atômica). Avisa o responsável (e-mail + sino).
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const corpo = await req.json().catch(() => null);
  const parsed = recusaSchema.safeParse(corpo);
  if (!parsed.success) {
    const e = parsed.error.flatten().fieldErrors;
    return NextResponse.json({ erro: e.nome?.[0] ?? e.motivo?.[0] ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  }

  const orcamento = await prisma.orcamento.findUnique({ where: { tokenPublico: token }, select: { ...SELECT_VALIDADE_ORCAMENTO, status: true, validadeEm: true, descontoAprovacao: true, enviadoEm: true, totalGeral: true } });
  if (!orcamento) return NextResponse.json({ erro: "Orçamento não encontrado. Confira o link com a empresa." }, { status: 404 });
  if (await orcamentoVencidoNoLink(orcamento)) return respostaLinkVencido();
  if (orcamento.status !== "ENVIADO" || travaDoDesconto(orcamento)) return naoResponde(travaDoDesconto(orcamento) ? "" : orcamento.status);
  if (diaCivilPassou(orcamento.validadeEm)) return NextResponse.json({ erro: "Orçamento vencido: a validade terminou." }, { status: 410 });
  if (respondeVersaoAntiga(corpo, orcamento)) return NextResponse.json(corpoVersaoNova(), { status: 409 });

  const ip = ipDaRequisicao(req.headers);
  const r = await prisma.orcamento.updateMany({
    // A data do envio fecha a versão lida, como no aprovar: reaberto e enviado de novo entre a leitura e aqui, não recusa
    where: { id: orcamento.id, status: "ENVIADO", enviadoEm: orcamento.enviadoEm, ...ONDE_DESCONTO_LIVRE },
    data: { status: "REPROVADO", recusadoEm: new Date(), recusadoPor: parsed.data.nome, recusaMotivo: parsed.data.motivo, recusadoIp: ip },
  });
  if (r.count !== 1) {
    const agora = await prisma.orcamento.findUnique({ where: { id: orcamento.id }, select: { status: true, enviadoEm: true } });
    // Foi enviado de novo neste meio-tempo: a pessoa confere a versão nova antes de responder
    if (agora?.status === "ENVIADO" && agora.enviadoEm?.getTime() !== orcamento.enviadoEm?.getTime()) return NextResponse.json(corpoVersaoNova(), { status: 409 });
    return naoResponde(agora?.status ?? "");
  }
  await registrarEvento({ empresaId: orcamento.empresaId, orcamentoId: orcamento.id, tipo: "RECUSADO", detalhe: `${parsed.data.nome}: ${parsed.data.motivo}`, ip });
  // O escritório recebe o push "Orçamento recusado" (depois da resposta)
  agendarPush(() => notificarRespostaOrcamento(orcamento.empresaId, orcamento.id));
  await avisarResponsavel(orcamento.id, "RECUSADO");

  return NextResponse.json({ ok: true, status: "REPROVADO" });
}

export const POST = rotaDoLink(responder);

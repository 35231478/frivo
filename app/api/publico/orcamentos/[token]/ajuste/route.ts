import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agendarPush, notificarAjusteOrcamento } from "@/lib/push/eventos";
import { prisma } from "@/lib/prisma";
import { diaCivilPassou } from "@/lib/fuso";
import { CICLO_RECOMECA, ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { AJUSTE_MAX, AJUSTE_MIN, EVENTO_AJUSTE, detalheDoAjuste } from "@/lib/orcamentos/ajuste";
import { avisarResponsavel, registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { guardarAntesDeReabrir } from "@/lib/orcamentos/versoes-server";
import { orcamentoVencidoNoLink, respostaLinkVencido, SELECT_VALIDADE_ORCAMENTO } from "@/lib/publico/validade-server";
import { corpoJaRespondido, corpoVersaoNova, fraseDoOrcamentoRespondido, respondeVersaoAntiga } from "@/lib/publico/ja-respondido";
import { ONDE_DESCONTO_LIVRE, travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

const ajusteSchema = z.object({
  nome: z.string().trim().min(3, "Informe seu nome.").max(120),
  comentario: z.string().trim().min(AJUSTE_MIN, "Conte o que precisa mudar.").max(AJUSTE_MAX, "Comentário muito longo."),
});

const NAO_VALEU = new Error("resposta a uma versão que mudou");

/** Já respondido (a resposta de antes pode ter se perdido na internet do cliente): 409, e a tela mostra o que vale */
function naoResponde(status: string) {
  const frase = fraseDoOrcamentoRespondido(status);
  return frase
    ? NextResponse.json(corpoJaRespondido(frase), { status: 409 })
    : NextResponse.json({ erro: "Este orçamento não está aberto para resposta. Fale com a empresa." }, { status: 400 });
}

/**
 * PC2-13: o cliente pede ajuste no link público (o mesmo que o portal abre), com o nome e o comentário.
 * Mesmas regras da recusa: só um orçamento ENVIADO e dentro da validade, com troca atômica. O orçamento volta para
 * rascunho (como o "Reabrir" do escritório: o ciclo recomeça), a linha do tempo guarda o pedido e o responsável
 * recebe o aviso por e-mail e no celular.
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const corpo = await req.json().catch(() => null);
  const parsed = ajusteSchema.safeParse(corpo);
  if (!parsed.success) {
    const e = parsed.error.flatten().fieldErrors;
    return NextResponse.json({ erro: e.nome?.[0] ?? e.comentario?.[0] ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  }

  const orcamento = await prisma.orcamento.findUnique({ where: { tokenPublico: token }, select: { ...SELECT_VALIDADE_ORCAMENTO, status: true, validadeEm: true, descontoAprovacao: true, enviadoEm: true, totalGeral: true } });
  if (!orcamento) return NextResponse.json({ erro: "Orçamento não encontrado. Confira o link com a empresa." }, { status: 404 });
  if (await orcamentoVencidoNoLink(orcamento)) return respostaLinkVencido();
  if (orcamento.status !== "ENVIADO" || travaDoDesconto(orcamento)) return naoResponde(travaDoDesconto(orcamento) ? "" : orcamento.status);
  if (diaCivilPassou(orcamento.validadeEm)) return NextResponse.json({ erro: "Orçamento vencido: a validade terminou." }, { status: 410 });
  if (respondeVersaoAntiga(corpo, orcamento)) return NextResponse.json(corpoVersaoNova(), { status: 409 });

  const ip = ipDaRequisicao(req.headers);
  const r = await prisma.$transaction(async (tx) => {
    // A versão que o cliente leu fica guardada, para comparar com a próxima
    await guardarAntesDeReabrir(tx, { empresaId: orcamento.empresaId, orcamentoId: orcamento.id, usuarioId: null });
    const r = await tx.orcamento.updateMany({
      // A data do envio fecha a versão lida, como no aprovar e no recusar
      where: { id: orcamento.id, status: "ENVIADO", enviadoEm: orcamento.enviadoEm, ...ONDE_DESCONTO_LIVRE },
      data: { status: "RASCUNHO", ...CICLO_RECOMECA },
    });
    // Não valeu para a versão lida: desfaz também a versão guardada acima
    if (r.count !== 1) throw NAO_VALEU;
    return r;
  }).catch((e) => { if (e === NAO_VALEU) return { count: 0 }; throw e; });
  if (r.count !== 1) {
    const agora = await prisma.orcamento.findUnique({ where: { id: orcamento.id }, select: { status: true, enviadoEm: true } });
    // Foi enviado de novo neste meio-tempo: a pessoa confere a versão nova antes de responder
    if (agora?.status === "ENVIADO" && agora.enviadoEm?.getTime() !== orcamento.enviadoEm?.getTime()) return NextResponse.json(corpoVersaoNova(), { status: 409 });
    return naoResponde(agora?.status ?? "");
  }
  const { nome, comentario } = parsed.data;
  const evento = await registrarEvento({ empresaId: orcamento.empresaId, orcamentoId: orcamento.id, tipo: EVENTO_AJUSTE, detalhe: detalheDoAjuste(nome, comentario), ip });
  // O escritório recebe o push "Ajuste pedido" (depois da resposta) e o responsável, o e-mail com o comentário
  agendarPush(() => notificarAjusteOrcamento(orcamento.empresaId, orcamento.id, nome, evento.id));
  await avisarResponsavel(orcamento.id, "AJUSTE", { quem: nome, comentario });

  return NextResponse.json({ ok: true, status: "RASCUNHO" });
}

export const POST = rotaDoLink(responder);

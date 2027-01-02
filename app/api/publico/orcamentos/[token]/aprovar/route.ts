import { NextRequest, NextResponse } from "next/server";
import { agendarPush, notificarDiasDoCliente, notificarRespostaOrcamento } from "@/lib/push/eventos";
import { prisma } from "@/lib/prisma";
import { aprovacaoPublicaSchema } from "@/lib/validations";
import { SEM_DIAS, diasDoClienteSchema, textoDosDias } from "@/lib/orcamentos/dias-do-cliente";
import { diaCivilPassou } from "@/lib/fuso";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { avisarResponsavel, registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { comissoesNaAprovacao } from "@/lib/comissoes/servidor";
import { erroValidacaoPublica } from "@/lib/publico/erro-validacao";
import { aoAprovarOrcamento } from "@/lib/orcamentos/aprovado-server";
import { getPortalSession } from "@/lib/auth-portal";
import { contatoQueAprovou } from "@/lib/portal/orcamento-local-server";
import { orcamentoVencidoNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";
import { corpoJaRespondido, corpoVersaoNova, fraseDoOrcamentoRespondido, respondeVersaoAntiga } from "@/lib/publico/ja-respondido";
import { ONDE_DESCONTO_LIVRE, travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/** Já respondido (a resposta de antes pode ter se perdido na internet do cliente): 409, e a tela mostra o que vale */
function naoResponde(status: string) {
  const frase = fraseDoOrcamentoRespondido(status);
  return frase
    ? NextResponse.json(corpoJaRespondido(frase), { status: 409 })
    : NextResponse.json({ erro: "Este orçamento não está aberto para aprovação. Fale com a empresa." }, { status: 400 });
}

/**
 * Aceite digital no link público: nome, CPF e assinatura de quem aprova, com data/hora, IP e
 * navegador gravados. Só um orçamento ENVIADO e dentro da validade; a troca de status é atômica
 * (dois cliques não aprovam duas vezes). Avisa o responsável (e-mail + sino) e gera a OS e a conta a
 * receber (parte 18d, aprovado-server).
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const body = await req.json().catch(() => null);

  const parsed = aprovacaoPublicaSchema.safeParse(body);
  if (!parsed.success) return erroValidacaoPublica(parsed.error, "Faltam dados da aprovação. Confira o nome, o CPF e a assinatura.");

  const preferencia = diasDoClienteSchema.safeParse(body);
  if (!preferencia.success) return erroValidacaoPublica(preferencia.error, "Confira os dias de preferência.");

  const orcamento = await prisma.orcamento.findUnique({ where: { tokenPublico: token } });
  if (!orcamento) return NextResponse.json({ erro: "Orçamento não encontrado. Confira o link com a empresa." }, { status: 404 });
  if (await orcamentoVencidoNoLink(orcamento)) return respostaLinkVencido();
  if (orcamento.status !== "ENVIADO" || travaDoDesconto(orcamento)) return naoResponde(travaDoDesconto(orcamento) ? "" : orcamento.status);
  if (diaCivilPassou(orcamento.validadeEm)) { // validade é dia civil: aprova até o fim do dia (Brasília)
    return NextResponse.json({ erro: "Orçamento vencido: a validade terminou." }, { status: 410 });
  }
  if (respondeVersaoAntiga(body, orcamento)) return NextResponse.json(corpoVersaoNova(), { status: 409 });

  const cpfLimpo = parsed.data.cpf.replace(/\D/g, "");
  const ip = ipDaRequisicao(req.headers);
  const nome = parsed.data.nome.trim();
  // Os dias que o cliente prefere (opcional). Proposta de contrato não gera OS: nada a indicar
  const { dias: diasIndicados, periodo: periodoIndicado } = orcamento.tipo === "COMUM" ? preferencia.data : SEM_DIAS;
  const indicou = textoDosDias({ diasIndicados, periodoIndicado });
  // Acessos por local (#607, item f): quem estava logado no portal (do mesmo cliente) fica anotado. Sem login, ou com
  // a sessão de outro cliente, aprova como sempre (o link é a chave) e fica sem o acesso anotado.
  const sessaoPortal = await getPortalSession().catch(() => null);
  const aprovadoPorContatoId = await contatoQueAprovou(sessaoPortal?.user, orcamento);

  // Assinou no aparelho da equipe ("Assinar agora"): o IP é o da empresa, e a linha do tempo diz de quem é o aparelho
  const equipe = await import("@/lib/auth").then((m) => m.auth()).catch(() => null);
  const aparelhoDe = equipe?.user?.empresaId === orcamento.empresaId ? equipe.user.name ?? "um usuário da empresa" : null;

  const r = await prisma.orcamento.updateMany({
    // A data do envio fecha a versão lida: reaberto e enviado de novo entre a leitura e aqui, não aprova
    where: { id: orcamento.id, status: "ENVIADO", enviadoEm: orcamento.enviadoEm, ...ONDE_DESCONTO_LIVRE },
    data: {
      status: "APROVADO",
      assinadoEm: new Date(),
      assinadoPor: nome,
      assinadoCpf: cpfLimpo,
      assinaturaUrl: parsed.data.assinaturaUrl,
      aprovadoIp: ip,
      aprovadoUserAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
      aprovadoPorContatoId,
      diasIndicados, periodoIndicado,
    },
  });
  if (r.count !== 1) {
    const agora = await prisma.orcamento.findUnique({ where: { id: orcamento.id }, select: { status: true, enviadoEm: true } });
    // Foi enviado de novo neste meio-tempo: a pessoa confere a versão nova antes de responder
    if (agora?.status === "ENVIADO" && agora.enviadoEm?.getTime() !== orcamento.enviadoEm?.getTime()) return NextResponse.json(corpoVersaoNova(), { status: 409 });
    return naoResponde(agora?.status ?? "");
  }
  await registrarEvento({ empresaId: orcamento.empresaId, orcamentoId: orcamento.id, tipo: "APROVADO", detalhe: `${aparelhoDe ? `${nome}, no aparelho de ${aparelhoDe}` : nome}${indicou ? `. Dias indicados: ${indicou}` : ""}`, ip });
  // COM-1: a comissão do vendedor nasce na aprovação, congelada (regra e valor de hoje)
  await comissoesNaAprovacao(orcamento.empresaId, orcamento.id);
  // O escritório recebe o push "Orçamento aprovado" (depois da resposta)
  agendarPush(() => notificarRespostaOrcamento(orcamento.empresaId, orcamento.id));

  await avisarResponsavel(orcamento.id, "APROVADO");
  // Field (parte 18d): operacional e financeiro num sistema só. A aprovação gera a OS e a conta a receber sozinha
  // (lib/orcamentos/aprovado-server.ts); o que não der fica anotado no orçamento e não desfaz a aprovação.
  const { os } = await aoAprovarOrcamento(orcamento.empresaId, orcamento.id, null);
  // Quem agenda e não vê Orçamentos recebe o aviso pela OS
  if (indicou && os.feito !== "nao" && os.id) { const osId = os.id; agendarPush(() => notificarDiasDoCliente(orcamento.empresaId, osId, indicou)); }

  return NextResponse.json({ ok: true, status: "APROVADO" });
}

export const POST = rotaDoLink(responder);

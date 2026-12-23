/**
 * ATENDIMENTO WHATSAPP (PR 5) — a RESPOSTA AUTOMÁTICA fora do expediente (lib do servidor). A regra (fora do
 * expediente, uma vez por conversa por período, não no meio de uma conversa da equipe) mora em ./alarmes; o texto e o
 * liga/desliga, nas preferências da conta (./preferencias).
 *
 * Roda DEPOIS de o webhook responder 200 à Meta (`after`), e sai pelo envio único (./enviar-server) como mensagem do
 * sistema (sem autor): fica na conversa ("Resposta automática"), mas não conta como resposta para os alarmes.
 */
import { prisma } from "@/lib/prisma";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { deveResponderAutomatico } from "./alarmes";
import { enviarNaConversa, type ResultadoEnvio } from "./enviar-server";
import { lerPreferencias, textoDaResposta } from "./preferencias";

/**
 * Responde automaticamente a mensagem recebida nesta conversa, se a regra mandar. Nunca lança. Três mensagens seguidas do
 * cliente chegam em três webhooks ao mesmo tempo: a trava por conversa deixa um só conferir e responder.
 */
export async function responderForaDoExpediente(conversaId: string, recebidaEm: Date, agora: Date = new Date()): Promise<ResultadoEnvio | null> {
  return prisma.$transaction(async (tx) => {
    const [{ livre }] = await tx.$queryRaw<{ livre: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${`resposta-automatica:${conversaId}`})) AS livre`;
    return livre ? responder(conversaId, recebidaEm, agora) : null;
  }, { timeout: 60_000, maxWait: 10_000 }).catch((e) => { console.error("[whatsapp] resposta automática", (e as Error)?.name); return null; });
}

async function responder(conversaId: string, recebidaEm: Date, agora: Date): Promise<ResultadoEnvio | null> {
  try {
    const c = await prisma.whatsappConversa.findUnique({
      where: { id: conversaId },
      select: { id: true, empresaId: true, situacao: true, ultimaSaidaEm: true, conta: { select: { ativo: true, config: true } } },
    });
    if (!c || !c.conta.ativo || c.situacao !== "ABERTA") return null;
    const prefs = lerPreferencias(c.conta.config);
    if (!prefs.respostaAutomatica.ativa) return null;
    const jornada = await jornadaDaEmpresa(prisma, c.empresaId);
    const ultima = await prisma.whatsappMensagem.findFirst({
      where: { conversaId: c.id, direcao: "SAIDA", autorId: null, status: { not: "FALHOU" } },
      orderBy: { enviadaEm: "desc" }, select: { enviadaEm: true },
    });
    if (!deveResponderAutomatico({ ativa: true, recebidaEm, ultimaAutomaticaEm: ultima?.enviadaEm ?? null, ultimaRespostaEm: c.ultimaSaidaEm, jornada })) return null;
    return await enviarNaConversa({ empresaId: c.empresaId, conversaId: c.id, autorId: null, conteudo: { tipo: "texto", texto: textoDaResposta(prefs, jornada) }, agora });
  } catch (e) {
    console.error("[whatsapp] resposta automática", (e as Error)?.name);
    return null;
  }
}

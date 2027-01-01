import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { assinaturaValida, textoConfere, verifyTokenConfere } from "@/lib/whatsapp/assinatura";
import { lerAviso } from "@/lib/whatsapp/aviso";
import { segredoDoAppDa } from "@/lib/whatsapp/conta-server";
import { baixarMidiaDaMensagem, gravarAviso, type Caminho } from "@/lib/whatsapp/receber-server";
import { responderForaDoExpediente } from "@/lib/whatsapp/resposta-automatica-server";
import { processarComando } from "@/lib/whatsapp/comando/processar-server";
import { registrarAviso } from "@/lib/rotinas/servidor";

/**
 * ATENDIMENTO WHATSAPP — o webhook da WhatsApp Cloud API (rota pública: /api/webhooks está liberado no middleware).
 *
 * Duas URLs, a mesma rota:
 *  - `?c=<chave da conta>`: a de cada empresa (configuração manual, app da Meta da própria empresa ou o do Frivo);
 *  - sem `c`: a do app do Frivo (Embedded Signup), com META_APP_SECRET e WHATSAPP_VERIFY_TOKEN no ambiente.
 *
 * GET  = a verificação da Meta (hub.mode/hub.verify_token/hub.challenge): devolve o challenge só com o token certo.
 * POST = o aviso. NADA é lido antes de a assinatura X-Hub-Signature-256 conferir com o CORPO CRU; sem ela, 401.
 *        Conferida: grava (idempotente pelo id da mensagem) e responde 200 — também para número desconhecido ou
 *        empresa sem o módulo, para a Meta não ficar reenviando. Erro de banco = 500 (a Meta reenvia, sem duplicar).
 * Nada daqui vai para log: nem corpo, nem cabeçalho, nem segredo.
 */

/** O pedido da equipe (lib/whatsapp/comando) roda depois da resposta, com o mesmo prazo do chat */
export const maxDuration = 60;

/** O aviso da Meta é pequeno: acima disso nem lê */
const LIMITE_CORPO = 1024 * 1024;

const proibido = () => new NextResponse("Proibido", { status: 403 });
const naoAutorizado = () => NextResponse.json({ erro: "Assinatura inválida" }, { status: 401 });

/** A conta da URL (`?c=`), se veio */
async function contaDaUrl(req: NextRequest) {
  const c = req.nextUrl.searchParams.get("c");
  if (c === null) return { veio: false as const, conta: null };
  if (!/^[0-9a-f]{32}$/.test(c)) return { veio: true as const, conta: null };
  return { veio: true as const, conta: await prisma.whatsappConta.findUnique({ where: { chaveWebhook: c } }) };
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const challenge = q.get("hub.challenge");
  if (q.get("hub.mode") !== "subscribe" || !challenge || challenge.length > 200) return proibido();
  const token = q.get("hub.verify_token");
  const { veio, conta } = await contaDaUrl(req);
  const confere = veio
    ? !!conta && verifyTokenConfere(token, conta.verifyTokenHash)
    : textoConfere(token, process.env.WHATSAPP_VERIFY_TOKEN);
  if (!confere) return proibido();
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(req: NextRequest) {
  if (Number(req.headers.get("content-length") ?? 0) > LIMITE_CORPO) return NextResponse.json({ erro: "Grande demais" }, { status: 413 });
  const bruto = new Uint8Array(await req.arrayBuffer());
  if (bruto.length > LIMITE_CORPO) return NextResponse.json({ erro: "Grande demais" }, { status: 413 });

  const { veio, conta } = await contaDaUrl(req);
  if (veio && !conta) return naoAutorizado();
  const segredo = veio ? segredoDoAppDa(conta) : process.env.META_APP_SECRET || null;
  if (!assinaturaValida(bruto, req.headers.get("x-hub-signature-256"), segredo)) return naoAutorizado();

  let corpo: unknown;
  try { corpo = JSON.parse(new TextDecoder().decode(bruto)); } catch { return NextResponse.json({ ok: true }); }

  const caminho: Caminho = conta ? { contaId: conta.id } : { appFrivo: true };
  let resultado;
  try {
    resultado = await gravarAviso(lerAviso(corpo), caminho);
  } catch (e) {
    // Rotinas: a falha fica registrada (o administrador vê o aviso); 500 faz a Meta mandar de novo
    await registrarAviso("aviso-whatsapp", conta?.empresaId ?? null, { ok: false, erro: e });
    return NextResponse.json({ erro: "Falha ao gravar" }, { status: 500 });
  }
  if (conta) await registrarAviso("aviso-whatsapp", conta.empresaId, { ok: true });
  // A mídia baixa depois da resposta: a Meta recebe o 200 na hora
  if (resultado.midiasPendentes.length) {
    after(async () => { for (const id of resultado.midiasPendentes) await baixarMidiaDaMensagem(id); });
  }
  // PR 5: a resposta automática fora do expediente (se a empresa ligou), também depois da resposta; uma conversa por vez
  if (resultado.recebidas.length) {
    after(async () => { for (const r of resultado.recebidas) await responderForaDoExpediente(r.conversaId, r.recebidaEm); });
  }
  // O pedido da equipe (se a empresa ligou): prepara o cartão ou confirma, na ordem em que chegou
  if (resultado.comandos.length) {
    after(async () => { for (const c of resultado.comandos) await processarComando(c); });
  }
  return NextResponse.json({ ok: true });
}

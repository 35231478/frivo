import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { iaLigada, MODULO_IA } from "@/lib/ia/ferramentas";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { cancelarCartao, confirmarCartao, motivoDoCartao } from "@/lib/whatsapp/comando/confirmar-server";
import { cartaoDaPessoa, celularAindaVale } from "@/lib/whatsapp/comando/link-server";
import { lerJaFeito } from "@/lib/whatsapp/comando/ja-feito";
import { confirmarJaFeito } from "@/lib/whatsapp/comando/ja-feito-server";
import { porLink } from "@/lib/whatsapp/comando/origem-server";
import { MSG } from "@/lib/whatsapp/comando/regras";

/**
 * O cartão que o WhatsApp mandou por link (app/(dashboard)/frivo-ia/pedido). POST confirma, DELETE cancela. Só a pessoa e a
 * empresa do pedido acham o cartão; para qualquer outra, 404. Quem grava é a rota de ações do chat, com todas as
 * conferências dela: aqui só se guarda a situação do cartão.
 */

/** O boleto e a nota dentro do fechamento esperam o banco e a prefeitura, como em /api/ia/acoes */
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };
/** O formato de cada campo quem confere é a rota de ações. O selo nunca vem do navegador */
const corpoSchema = z.object({ edicao: z.unknown().optional(), fechamento: z.unknown().optional(), orcar: z.unknown().optional() });
const erro = (texto: string, status: number, mais = {}) => NextResponse.json({ erro: texto, ...mais }, { status });

async function abrir({ params }: Params) {
  const ctx = await contextoDaSessao();
  if (!ctx) return { resposta: erro("Sessão encerrada. Entre de novo.", 401) };
  if (!iaLigada(ctx)) return { resposta: erro(MSG_MODULO_DESLIGADO(MODULO_IA), 403, { modulo: MODULO_IA }) };
  const cartao = await cartaoDaPessoa((await params).id, ctx);
  if (!cartao) return { resposta: erro("Cartão não encontrado. Envie o pedido de novo pelo WhatsApp.", 404) };
  return { cartao };
}

export async function POST(req: NextRequest, p: Params) {
  const a = await abrir(p);
  if (a.resposta) return a.resposta;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return erro("Cartão inválido. Atualize a página e tente de novo.", 400);
  if (a.cartao.situacao !== "CONFIRMADO" && !(await celularAindaVale(a.cartao))) return erro(MSG.celularFora, 409);
  const r = await porLink(() => (lerJaFeito(a.cartao.dados) ? confirmarJaFeito(a.cartao, true) : confirmarCartao(a.cartao, corpo.data, true)));
  if (!r.ok) return erro(r.erro, r.status, r.href ? { href: r.href } : {});
  // O link vale uma vez: a segunda confirmação só mostra o que a primeira gravou
  return r.repetido ? erro(`${MSG.jaConfirmado} ${r.feito.texto}`, 409, r.feito.href ? { href: r.feito.href } : {}) : NextResponse.json({ feito: r.feito });
}

export async function DELETE(_req: NextRequest, p: Params) {
  const a = await abrir(p);
  if (a.resposta) return a.resposta;
  return (await cancelarCartao(a.cartao)) ? NextResponse.json({ ok: true }) : erro(motivoDoCartao(a.cartao.situacao === "AGUARDANDO" && !lerJaFeito(a.cartao.dados)?.envio?.os ? { ...a.cartao, situacao: "CONFIRMANDO" } : a.cartao), 409);
}

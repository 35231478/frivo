import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agendarPush, notificarRespostaDaVisita } from "@/lib/push/eventos";
import { diasDoClienteSchema } from "@/lib/orcamentos/dias-do-cliente";
import { corpoJaRespondido } from "@/lib/publico/ja-respondido";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { erroValidacaoPublica } from "@/lib/publico/erro-validacao";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";
import { RESPOSTAS, textoDoEstado } from "@/lib/visitas/confirmacao";
import { pedidoDoLink, responderPeloLink } from "@/lib/visitas/confirmacao-server";

const corpoSchema = z.object({ resposta: z.enum(RESPOSTAS) });

/**
 * A resposta do cliente ao pedido de confirmação da visita (/visita/<token>): confirma ou pede outro dia, com até três dias
 * e o período. Uma resposta por pedido: o segundo toque recebe 409, e a página mostra a que vale. Nada muda na agenda; o
 * escritório recebe o aviso.
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const corpo = await req.json().catch(() => null);
  const lido = corpoSchema.safeParse(corpo);
  if (!lido.success) return NextResponse.json({ erro: "Resposta inválida. Atualize a página e toque de novo." }, { status: 400 });
  const dias = diasDoClienteSchema.safeParse(corpo);
  if (!dias.success) return erroValidacaoPublica(dias.error, "Confira os dias de preferência.");

  const r = await responderPeloLink(token, { resposta: lido.data.resposta, ...dias.data });
  if (r.ok) {
    agendarPush(() => notificarRespostaDaVisita(r.empresaId, r.id));
    return NextResponse.json({ ok: true });
  }
  if (!r.estado) return NextResponse.json({ erro: "Visita não encontrada. Confira o link com a empresa." }, { status: 404 });
  if (r.estado === "CONFIRMADA" || r.estado === "OUTRO_DIA" || r.estado === "ABERTO") return NextResponse.json(corpoJaRespondido("Este pedido já foi respondido."), { status: 409 });
  const empresa = await empresaDoLink((await pedidoDoLink(token))?.pedido.empresaId);
  return NextResponse.json({ erro: textoDoEstado(r.estado, empresa?.nome).texto, mudou: true }, { status: 410 });
}

export const POST = rotaDoLink(responder);

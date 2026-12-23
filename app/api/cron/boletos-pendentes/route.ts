import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { pedidoConfirmadoNoAmbiente } from "@/lib/financeiro/boleto-pedido";
import { empresasComPedidoConfirmado, rodarPedidos } from "@/lib/financeiro/boleto-pedido-server";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Pedidos de boleto ao Inter que ficaram para depois (vercel.json, de 15 em 15 minutos, das 6h à meia-noite de
 * Brasília): procura no banco o que ficou sem resposta, segue a fila e as novas tentativas. Só as empresas com a chave
 * ligada (integracoes_inter.boleto_confirmar); sem nenhuma, não faz nada. Sem a chave geral do ambiente
 * (BOLETO_INTER_CONFIRMAR=1), responde na hora, sem consultar o banco: assim o Neon dorme. SÓ autoriza por
 * `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware (rota de cron).
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  if (!pedidoConfirmadoNoAmbiente()) return NextResponse.json({ ok: true, desligada: true });
  const empresas = await empresasComPedidoConfirmado();
  if (!empresas.length) return NextResponse.json({ ok: true, empresas: {} });
  const prazo = Date.now() + 240_000;
  return responderRotina("boletos-pendentes", async (ctx) => ({ empresas: Object.fromEntries(await ctx.porEmpresa(empresas, (e) => rodarPedidos(e, prazo))) }));
}

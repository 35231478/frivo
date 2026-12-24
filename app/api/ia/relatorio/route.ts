import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { iaLigada, MODULO_IA } from "@/lib/ia/ferramentas";
import { ErroIA } from "@/lib/ia/assistente";
import { acharRelatorios } from "@/lib/ia/pedido-relatorio-server";
import { corpoPedidoRelatorio } from "@/lib/ia/pedido-relatorio";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";

/** Frivo IA: acha o relatório descrito por escrito e devolve o endereço com o período. Só consulta; nada é salvo aqui. */
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const barrado = bloqueioPainelTecnico(await auth());
  if (barrado) return barrado;
  const ctx = await contextoDaSessao();
  if (!ctx) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!iaLigada(ctx)) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });
  const p = corpoPedidoRelatorio.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    return NextResponse.json({ opcoes: await acharRelatorios(p.data.pedido, ctx) });
  } catch (e) {
    if (!(e instanceof ErroIA)) console.error("[frivo-ia] relatório:", e instanceof Error ? e.message : e);
    return NextResponse.json({ erro: e instanceof ErroIA ? e.message : "Não foi possível procurar o relatório. Tente de novo." }, { status: e instanceof ErroIA ? e.status : 500 });
  }
}

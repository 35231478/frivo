import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { escopoDoSino } from "@/lib/alertas/sino";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { iaLigada, MODULO_IA } from "@/lib/ia/ferramentas";
import { alertasDaPessoa, dispensarAlerta } from "@/lib/ia/alertas-server";
import { corpoDispensar } from "@/lib/ia/alertas";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";

/**
 * Frivo IA: os alertas do painel do topo. GET devolve os da pessoa da sessão (só consulta, sem o modelo); POST dispensa
 * um ou volta a mostrar. Empresa, pessoa e permissões da sessão; módulo Frivo IA desligado: 403.
 */
export const maxDuration = 30;

async function quem() {
  const [session, ctx] = await Promise.all([auth(), contextoDaSessao()]);
  if (!session?.user || !ctx) return { resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  if (!iaLigada(ctx)) return { resposta: NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 }) };
  const { permissoes, role } = session.user;
  const somenteLeitura = !!session.user.somenteLeitura;
  return { ctx, somenteLeitura, escopo: escopoDoSino({ permissoes, role, restrito: escopoDaSessao(session).restrito, somenteLeitura }) };
}

export async function GET() {
  const q = await quem();
  if (q.resposta) return q.resposta;
  return NextResponse.json({ alertas: await alertasDaPessoa(q) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const q = await quem();
  if (q.resposta) return q.resposta;
  const p = corpoDispensar.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  await dispensarAlerta(q.ctx.usuarioId, p.data.id, p.data.assinatura);
  return NextResponse.json({ ok: true });
}

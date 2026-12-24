import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { marcarLida } from "@/lib/whatsapp/atendimento-server";

const schema = z.object({ lida: z.boolean() });

/** Lida (até agora) ou de volta a "não lida" — de quem está na sessão; os outros não mudam */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const corpo = schema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const { id } = await params;
  const ok = await marcarLida(g.empresaId, g.papel, id, corpo.data.lida);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "Conversa não encontrada. Atualize a página." }, { status: 404 });
}

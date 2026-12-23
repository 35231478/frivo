import { NextResponse } from "next/server";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { detalheDaConversa } from "@/lib/whatsapp/atendimento-server";

/** A conversa aberta: mensagens, o que a pessoa pode fazer e a janela de 24 h. A de outra empresa, ou que ela não vê: 404. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const { id } = await params;
  const d = await detalheDaConversa(g.empresaId, g.papel, id);
  if (!d) return NextResponse.json({ erro: "Conversa não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(d, { headers: { "Cache-Control": "no-store" } });
}

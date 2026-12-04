import { NextResponse } from "next/server";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { conversasDaCaixa } from "@/lib/whatsapp/atendimento-server";

/** O canal "WhatsApp" da caixa de Solicitações: as conversas abertas que a pessoa vê (a gaveta lê ao abrir) */
export async function GET() {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  return NextResponse.json(await conversasDaCaixa(g.empresaId, g.papel), { headers: { "Cache-Control": "no-store" } });
}

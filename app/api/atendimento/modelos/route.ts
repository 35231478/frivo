import { NextResponse } from "next/server";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { listarModelos } from "@/lib/whatsapp/modelos-server";

/** Os modelos ATIVOS do número, para enviar pela tela de Atendimento (quem atende ou acompanha) */
export async function GET() {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  return NextResponse.json({ modelos: (await listarModelos(g.empresaId, true)) ?? [] });
}

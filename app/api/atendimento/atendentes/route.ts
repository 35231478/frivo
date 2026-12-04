import { NextResponse } from "next/server";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { atendentesDaEmpresa } from "@/lib/whatsapp/atendimento-server";

/** Para quem a conversa pode ser transferida: pessoas ativas da empresa com "Atender" */
export async function GET() {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  return NextResponse.json(await atendentesDaEmpresa(g.empresaId));
}

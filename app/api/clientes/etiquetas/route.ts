import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { etiquetasEmUso } from "@/lib/clientes/etiquetas-server";

/** As etiquetas de cliente que a empresa usa (sugestões do campo "Adicionar etiquetas"). Quem vê clientes pode. */
export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  return NextResponse.json({ etiquetas: await etiquetasEmUso(session.user!.empresaId) });
}

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { CNAES } from "@/lib/fiscal/cnae";

/** A lista de atividades da CNAE, para o campo de busca. Dado de referência: basta estar logado; muda só com a versão. */
export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  return NextResponse.json(CNAES, { headers: { "Cache-Control": "private, max-age=86400" } });
}

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { anoBR } from "@/lib/fuso";
import { modulosDoCatalogo, relatoriosVisiveis } from "@/lib/financeiro/relatorios";

/** GET /api/financeiro/relatorios/catalogo — os relatórios que a pessoa abre (a lista "Acessar outro relatório") */
export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  const modulos = await mapaDeModulos(u.empresaId, modulosDoCatalogo());
  return NextResponse.json({ grupos: relatoriosVisiveis(anoBR(), u, (m) => modulos[m] !== false) });
}

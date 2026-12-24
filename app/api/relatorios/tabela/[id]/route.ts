import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { temModulo } from "@/lib/modulos/servidor";
import { OPERACIONAIS } from "@/lib/relatorios/operacionais-server";
import { exportarTabela } from "@/lib/relatorios/rota";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";

export const maxDuration = 60;

/** GET /api/relatorios/tabela/<id>?formato=pdf|xlsx|csv: o Exportar das telas de trabalho, com a permissão e o módulo da tela */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!, { id } = await params;
  const r = Object.prototype.hasOwnProperty.call(OPERACIONAIS, id) ? OPERACIONAIS[id] : null;
  if (!r) return NextResponse.json({ erro: "Relatório não encontrado. Atualize a página." }, { status: 404 });
  if (!r.abre(u)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, r.modulo))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams.entries()), agora = new Date();
  return exportarTabela(formatoTabelaDaUrl(sp.formato), await r.tabela(u, sp, agora), u, agora);
}

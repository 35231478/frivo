import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { lerDia, limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { versaoDaAgenda } from "@/lib/calendario/versao-server";

/** AGENDA e LINHA DO TEMPO — "mudou alguma coisa entre estes dias?" (lib/calendario/versao-server). `de` e `ate`: AAAA-MM-DD */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("calendario", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const de = lerDia(req.nextUrl.searchParams.get("de")), ate = lerDia(req.nextUrl.searchParams.get("ate"));
  if (!de || !ate || ate < de || Date.parse(ate) - Date.parse(de) > 45 * 86_400_000) return NextResponse.json({ erro: "Período inválido. Confira o campo." }, { status: 400 });
  const versao = await versaoDaAgenda(u.empresaId, { gte: limitesDoDia(de).gte, lt: limitesDoDia(ate).lt });
  return NextResponse.json({ versao }, { headers: { "Cache-Control": "no-store" } });
}

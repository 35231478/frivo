import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { listarAlteracoes } from "@/lib/equipamento/alteracoes-campo-server";

/**
 * A24/A30: Equipamentos › Conferir cadastro › Alterados em campo. `?situacao=todas` traz também as já conferidas;
 * `?equipamentoId=` só as de um equipamento. Equipamentos › Visualizar.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const sp = req.nextUrl.searchParams;
  const lista = await listarAlteracoes(guard.session.user!.empresaId, {
    situacao: sp.get("situacao") === "todas" ? "todas" : "pendentes",
    equipamentoId: sp.get("equipamentoId") || undefined,
  });
  return NextResponse.json({ alteracoes: lista });
}

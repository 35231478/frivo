import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ehListaSugestao, sugerir, SUGESTOES } from "@/lib/listas/sugestoes";
import type { Permissoes } from "@/lib/permissoes";

/**
 * GET /api/listas/sugestoes?lista=clientes&q=sant → { sugestoes: [{ id, rotulo, detalhe, href }] }
 * As ~5 que mais combinam (typeahead das listas). Empresa da sessão; precisa ver o módulo da lista.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  const u = session?.user;
  if (!u) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  const lista = req.nextUrl.searchParams.get("lista") ?? "";
  if (!ehListaSugestao(lista)) return NextResponse.json({ erro: "Lista inexistente" }, { status: 404 });
  // exigirPermissao: a permissão e o MÓDULO da empresa (lista de módulo desligado = 403 com o módulo)
  const g = await exigirPermissao(SUGESTOES[lista].modulo, "visualizar");
  if (g.erro) return g.resposta;
  // id: OS e orçamentos com "Ver só os próprios" (COM-1) sugerem só os da pessoa, como a lista
  const quem = { permissoes: u.permissoes as Permissoes, role: u.role, id: u.id };
  return NextResponse.json({ sugestoes: await sugerir(lista, u.empresaId, req.nextUrl.searchParams.get("q") ?? "", quem) });
}

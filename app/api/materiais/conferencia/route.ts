import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroConferencia, aprovarConferencia, filaConferencia } from "@/lib/materiais/conferencia-server";

const SEM_CACHE = { "Cache-Control": "private, no-store" };

/**
 * A17: a fila Operacional › Conferir materiais. Permissão OS › Conferir materiais; o escopo "Ver só os próprios" vale.
 *   GET  ?situacao=pendentes|conferidas&busca=&pagina= → { itens, total, pagina, porPagina, toleranciaPct }
 *        (fila desligada em Configurações: 404)
 *   POST { osIds: string[] } → { conferidas }: aprova em lote (quem e quando, histórico em cada OS)
 * Corrigir uma linha: PATCH /api/ordens/[id]/materiais-campo/[linhaId] (OS › Editar), a correção de sempre.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "conferirMateriais");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user;
  const sp = req.nextUrl.searchParams;
  const r = await filaConferencia(u.empresaId, u, {
    situacao: sp.get("situacao") === "conferidas" ? "conferidas" : "pendentes",
    busca: (sp.get("busca") ?? "").slice(0, 80),
    pagina: Number(sp.get("pagina")) || 1,
  });
  if (!r) return NextResponse.json({ erro: "A conferência de materiais está desligada." }, { status: 404 });
  return NextResponse.json(r, { headers: SEM_CACHE });
}

const aprovarSchema = z.object({ osIds: z.array(z.string().min(1).max(64)).min(1, "Escolha ao menos uma OS.").max(500, "No máximo 500 OS por vez.") }).strict();

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "conferirMateriais");
  if (guard.erro) return guard.resposta;
  const parsed = aprovarSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user;
  try {
    return NextResponse.json(await aprovarConferencia(u.empresaId, { ...u, id: u.id }, parsed.data.osIds), { headers: SEM_CACHE });
  } catch (e) {
    if (e instanceof ErroConferencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

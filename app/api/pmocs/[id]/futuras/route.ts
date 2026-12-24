import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { cancelarFuturasSchema } from "@/lib/pmoc-futuras";
import { cancelarFuturas, listarFuturas } from "@/lib/pmoc-futuras-server";

/**
 * PMOC B-1 (B2): as OS FUTURAS do plano que ainda não começaram.
 *  GET  ?apos=AAAA-MM-DD → a lista (o impacto) e se quem pede pode cancelar;
 *  POST { motivo, apos? } → cancela em lote, com o motivo e a trilha. Exige editar o PMOC E "Ordens de serviço › Excluir"
 *  (cancelar OS, a mesma permissão de inativar uma OS à mão). Vale também com o plano já inativo.
 */
type Params = { params: Promise<{ id: string }> };
const podeCancelar = (s: { permissoes: unknown; role: string }) => pode(s.permissoes as Permissoes, "ordens", "excluir", s.role);
const MSG_SEM_PERMISSAO = "Cancelar OS exige a permissão Ordens de serviço › Excluir.";

export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const apos = req.nextUrl.searchParams.get("apos");
  const ordens = await listarFuturas(id, guard.session.user!.empresaId, apos && /^\d{4}-\d{2}-\d{2}$/.test(apos) ? apos : null);
  if (!ordens) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  const s = guard.session.user!;
  return NextResponse.json({ ordens, podeCancelar: pode(s.permissoes as Permissoes, "pmoc", "editar", s.role) && podeCancelar(s) });
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const s = guard.session.user!;
  if (!podeCancelar(s)) return NextResponse.json({ erro: MSG_SEM_PERMISSAO }, { status: 403 });
  const { id } = await params;
  const parsed = cancelarFuturasSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const r = await cancelarFuturas(id, { empresaId: s.empresaId, usuarioId: s.id, podeCancelarOs: true }, parsed.data);
  if (!r) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(r);
}

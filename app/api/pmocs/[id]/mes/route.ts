import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { mesSchema } from "@/lib/pmoc-mes";
import { agirNoMes, lerMeses } from "@/lib/pmoc-mes-server";

export const maxDuration = 60;

/**
 * As visitas do plano que faltam fazer (e as dos outros planos do mesmo cliente).
 *  GET  → as visitas por mês e o que quem pede pode fazer;
 *  POST { acao: remarcar | justificar | retirar | nova-visita } → o resultado de cada visita. Exige editar o PMOC e a OS;
 *  cancelar a OS ao justificar pede também "Ordens de serviço › Excluir".
 */
type Params = { params: Promise<{ id: string }> };
const tem = (s: { permissoes: unknown; role: string }, modulo: "ordens" | "pmoc", acao: "editar" | "excluir") => pode(s.permissoes as Permissoes, modulo, acao, s.role);

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const s = guard.session.user!;
  const visitas = await lerMeses((await params).id, s.empresaId, filtroOrdens(s));
  if (!visitas) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ visitas, podeEditar: tem(s, "pmoc", "editar") && tem(s, "ordens", "editar"), podeCancelar: tem(s, "ordens", "excluir") });
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const s = guard.session.user!;
  if (!tem(s, "ordens", "editar")) return NextResponse.json({ erro: "Exige a permissão Ordens de serviço › Editar." }, { status: 403 });
  const lido = mesSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return erroDeValidacao(lido.error, lido.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const r = await agirNoMes((await params).id, { empresaId: s.empresaId, usuarioId: s.id, podeCancelarOs: tem(s, "ordens", "excluir"), escopoOrdens: filtroOrdens(s) }, lido.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}

import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { acaoPendenciaSchema, pendenciaSchema } from "@/lib/projetos/entrega";
import { acaoPendencia, editarPendencia, excluirPendencia } from "@/lib/projetos/entrega-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; pendenciaId: string }> };

async function guarda() {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  return semModulo ? { erro: true as const, resposta: semModulo } : guard;
}

/** PUT { descricao, responsavelId?, prazo? } — edita a pendência, com a trilha do que mudou. Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await guarda();
  if (guard.erro) return guard.resposta;
  const parsed = pendenciaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, pendenciaId } = await params;
  return tratar(async () => NextResponse.json(await editarPendencia(guard.session.user!.empresaId, id, pendenciaId, parsed.data, quemDa(guard.session))));
}

/** POST { acao: RESOLVER | JUSTIFICAR | REABRIR, justificativa? } — a justificativa é obrigatória ao justificar. Projetos › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await guarda();
  if (guard.erro) return guard.resposta;
  const parsed = acaoPendenciaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, pendenciaId } = await params;
  return tratar(async () => NextResponse.json(await acaoPendencia(guard.session.user!.empresaId, id, pendenciaId, parsed.data.acao, parsed.data.justificativa, quemDa(guard.session))));
}

/** DELETE — exclui a pendência, com a trilha. Pede Projetos › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await guarda();
  if (guard.erro) return guard.resposta;
  const { id, pendenciaId } = await params;
  return tratar(async () => { await excluirPendencia(guard.session.user!.empresaId, id, pendenciaId, quemDa(guard.session)); return NextResponse.json({ ok: true }); });
}

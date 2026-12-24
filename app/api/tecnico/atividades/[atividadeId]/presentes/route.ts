import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { gravarPresentes, presentesDaAtividade } from "@/lib/equipes/presentes-server";

type Params = { params: Promise<{ atividadeId: string }> };

const SEM_CACHE = { "Cache-Control": "private, no-store" };
const corpoSchema = z.object({ tecnicoIds: z.array(z.string().min(1).max(64)).min(1).max(50) }).strict();

async function guarda() {
  const guard = await exigirAlgumaPermissao([["ordens", "visualizar"], ["ordens", "editar"], ["ordens", "concluir"]], { noCampo: true });
  if (guard.erro) return { resposta: guard.resposta };
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return { resposta: semApp };
  return { session: guard.session };
}

/**
 * A9: GET /api/tecnico/atividades/<id>/presentes: o retrato para "Quem está com você hoje?": se o app pergunta,
 * se já foi informado e as pessoas da atividade (a equipe já marcada). Só a atividade do técnico (escopo).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const g = await guarda();
  if (!g.session) return g.resposta;
  const { atividadeId } = await params;
  const ctx = await carregarContexto(atorDaSessao(g.session), atividadeId, { permitirBloqueada: true, permitirOsCancelada: true });
  if (!ctx.ok) return ctx.resposta;
  const retrato = await presentesDaAtividade(ctx.empresaId, atividadeId);
  if (!retrato) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(retrato, { headers: SEM_CACHE });
}

/**
 * A9: PUT { tecnicoIds }: quem está junto. Troca a lista; quem informa sempre entra. Sem sinal, o app manda a
 * operação "presentes" pela fila (lib/tecnico/sync), com a mesma regra.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const g = await guarda();
  if (!g.session) return g.resposta;
  const { atividadeId } = await params;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Informe quem está junto." }, { status: 400 });
  const ctx = await carregarContexto(atorDaSessao(g.session), atividadeId);
  if (!ctx.ok) return ctx.resposta;
  const r = await gravarPresentes({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, atividadeId, tecnicoIds: corpo.data.tecnicoIds,
    canal: "app", quemInforma: ctx.escopo.tecnicoId,
  });
  return r.ok ? NextResponse.json(r.dados, { headers: SEM_CACHE }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}

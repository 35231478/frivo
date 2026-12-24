import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { respostaAcao } from "@/lib/execucao/acoes";
import { concluirSemEquipamento } from "@/lib/execucao/concluir-sem-equipamento";
import { motivoSemEquipamentoSchema } from "@/lib/os/sem-equipamento";
import { escopoBarra } from "@/lib/escopo/proprios-server";

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  motivo: motivoSemEquipamentoSchema,
  /** Atividade a concluir junto (a que travou); sem ela, só autoriza — a OS segue o status automático */
  atividadeId: z.string().min(1).optional(),
}).strict();

/**
 * Exceção da trava de equipamento: conclui a OS (e a atividade que travou) SEM equipamento atendido,
 * com o motivo gravado na OS e no histórico (quem/quando). Só quem pode CONCLUIR OS. Equipamentos que
 * foram atendidos continuam exigindo o checklist completo — a exceção é só para "nenhum atendido".
 * O núcleo (gravar o motivo e concluir) é o mesmo da fila do app (N13): lib/execucao/concluir-sem-equipamento.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "concluir");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { motivo, atividadeId } = parsed.data;

  // No modo técnico a justificativa é sempre por uma atividade DELE (sem ela, autorizaria qualquer OS)
  const ator = atorDaSessao(session);
  if (ator.escopo.restrito && !atividadeId) return NextResponse.json({ erro: "Justifique pela atividade em execução." }, { status: 403 });

  const r = await concluirSemEquipamento({
    empresaId: ator.empresaId, usuarioId: ator.usuarioId, osId: id, motivo,
    // A atividade (se veio) precisa ser desta OS e estar aberta — confere antes de gravar o motivo
    contexto: async () => (atividadeId ? carregarContexto(ator, atividadeId, { osId: id }) : null),
  });
  if (!r.ok) return respostaAcao(r);
  return NextResponse.json({ ok: true, status: r.dados.status, semEquipamentoMotivo: motivo });
}

import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { STATUS_BLOQUEADOS } from "@/lib/execucao/dados";
import { MSG_BLOQUEADA, atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { execucaoNoVinculo } from "@/lib/execucao/desfazer-cadastro";
import { MSG_VINCULO_COM_EXECUCAO } from "@/lib/tecnico/desfazer-cadastro";
import { desvincularEquipamento } from "@/lib/execucao/desvincular-equipamento";
import { MSG_TEM_REGISTROS, desvincularSchema } from "@/lib/tecnico/desvincular";
import { z } from "zod";

type Params = { params: Promise<{ id: string; atividadeId: string; vinculoId: string }> };

/** T5: com registros no equipamento, o escritório escolhe (a mesma pergunta do app): apagar (recuperável) ou mover */
const corpoSchema = z.object({ modo: z.enum(["apagar", "mover"]).optional(), destinoId: z.string().min(1).max(64).optional() }).strict();

/**
 * Tira o equipamento da atividade. Sem nada gravado nele (checklist, fotos, formulário, observação, material), sai na
 * hora. Com registros, sem `modo`, é recusado e a resposta diz o que existe (`existe`) — a tela pergunta, como no app:
 * `modo: "apagar"` guarda tudo nos removidos (recuperável até concluir a OS) e `modo: "mover"` passa para `destinoId`
 * (lib/execucao/desvincular-equipamento). Fica no histórico da OS; a comissão é refeita.
 * (Atendido/não atendido e observação: PATCH .../execucao/equipamentos/[equipamentoId].)
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id, atividadeId, vinculoId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const texto = await req.text().catch(() => "");
  const corpo = corpoSchema.safeParse(texto.trim() ? (() => { try { return JSON.parse(texto); } catch { return null; } })() : {});
  if (!corpo.success) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });

  const vinculo = await prisma.atividadeEquipamento.findFirst({
    where: { id: vinculoId, atividadeId, atividade: { ordemServicoId: id, empresaId: session.user!.empresaId } },
    select: { id: true, equipamentoId: true, atividade: { select: { status: true } } },
  });
  if (!vinculo) return NextResponse.json({ erro: "Equipamento não encontrado na atividade. Atualize a página." }, { status: 404 });
  if (STATUS_BLOQUEADOS.includes(vinculo.atividade.status)) return NextResponse.json({ erro: MSG_BLOQUEADA }, { status: 409 });

  const ctx = await carregarContexto(atorDaSessao(session), atividadeId, { osId: id, canal: "escritorio" });
  if (!ctx.ok) return ctx.resposta;
  const pedido = desvincularSchema.safeParse({ equipamentoId: vinculo.equipamentoId, modo: corpo.data.modo ?? "desvincular", destinoId: corpo.data.destinoId });
  if (!pedido.success) return NextResponse.json({ erro: pedido.error.issues[0]?.message ?? "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const r = await desvincularEquipamento(ctx, pedido.data);
  if (!r.ok) {
    // Sem modo, com checklist/foto/formulário: a mesma recusa de antes (N6), agora com o que existe para a pergunta
    const comExecucao = r.erro === MSG_TEM_REGISTROS && (await execucaoNoVinculo(atividadeId, vinculo.equipamentoId));
    return NextResponse.json({ erro: comExecucao ? MSG_VINCULO_COM_EXECUCAO : r.erro, ...r.extra }, { status: r.status });
  }
  return NextResponse.json({ ok: true, ...r.dados });
}

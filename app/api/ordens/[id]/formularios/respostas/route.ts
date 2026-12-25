import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { prisma } from "@/lib/prisma";
import { lerChave } from "@/lib/os/ficha/formularios-field";
import { MAX_OBSERVACAO, MAX_RESPOSTA } from "@/lib/os/ficha/formularios-editar";
import { atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { responderFormulario, responderFormularioDaAtividade, responderItem } from "@/lib/execucao/acoes";

type Params = { params: Promise<{ id: string }> };

const respostaSchema = z.object({
  id: z.string().min(1).max(60),
  status: z.enum(["OK", "ATENCAO", "NAO_SE_APLICA"]).nullable().optional(),
  valor: z.number().finite().nullable().optional(),
  observacao: z.string().max(MAX_OBSERVACAO, "Observação com no máximo 2.000 caracteres.").nullable().optional(),
  resposta: z.string().max(MAX_RESPOSTA, "Resposta com no máximo 5.000 caracteres.").nullable().optional(),
  arquivoUrl: z.string().nullable().optional(),
}).strict();
const corpoSchema = z.object({ chave: z.string().min(1).max(200), respostas: z.array(respostaSchema).min(1).max(300) }).strict();

/**
 * OS igual ao Field: PUT { chave, respostas } — o Salvar da aba Formulários. Corrige as respostas de um formulário da
 * OS pelas mesmas ações da execução (checklist e formulário do equipamento, formulário do tipo de OS): atividade aberta, só o que
 * veio muda, a ocorrência do PMOC e o ΔT acompanham. Fica no histórico da OS.
 * A recusa no meio não desfaz as anteriores: a resposta diz qual pergunta parou e quantas já ficaram salvas.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const chave = lerChave(corpo.data.chave);
  if (!chave) return NextResponse.json({ erro: "Este formulário não pode ser editado aqui." }, { status: 400 });
  // A atividade é desta OS e desta empresa, está aberta e o equipamento, quando há, é dela (a chave vem do cliente)
  const ctx = await carregarContexto(atorDaSessao(guard.session), chave.atividadeId, { osId: id, ...(chave.equipamentoId && { equipamentoId: chave.equipamentoId }), canal: "escritorio" });
  if (!ctx.ok) return NextResponse.json({ erro: ctx.erro }, { status: ctx.status });

  let salvas = 0;
  let falhou: { status: number; erro: string; pergunta: string } | null = null;
  for (const r of corpo.data.respostas) {
    const { id: perguntaId, status, valor, observacao, resposta, arquivoUrl } = r;
    const g = chave.origem === "checklist"
      ? await responderItem(ctx, perguntaId, { status, valor, observacao })
      : await (chave.equipamentoId ? responderFormulario : responderFormularioDaAtividade)(ctx, { formularioId: chave.formularioId!, campoId: perguntaId, resposta, arquivoUrl });
    if (!g.ok) { falhou = { status: g.status, erro: g.erro, pergunta: perguntaId }; break; }
    salvas++;
  }
  if (salvas)
    await prisma.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId: guard.session.user.id, acao: "Formulário alterado",
        detalhes: `Formulário da atividade "${ctx.atividade.titulo}": ${salvas === 1 ? "1 resposta alterada" : `${salvas} respostas alteradas`}`,
      },
    });
  if (falhou) return NextResponse.json({ erro: falhou.erro, pergunta: falhou.pergunta, salvas }, { status: falhou.status });
  return NextResponse.json({ salvas });
}

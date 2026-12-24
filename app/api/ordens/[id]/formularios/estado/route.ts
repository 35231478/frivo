import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { prisma } from "@/lib/prisma";
import { lerChave } from "@/lib/os/ficha/formularios-field";

type Params = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ chave: z.string().min(1).max(200), privado: z.boolean().optional(), arquivar: z.boolean().optional() }).strict()
  .refine((c) => c.privado !== undefined || c.arquivar !== undefined, "Nada a mudar");

/**
 * OS igual ao Field, parte 3: PUT { chave, privado?, arquivar? } — Público ou Privado e Arquivar de um formulário da
 * OS (os_formulario_estado). As respostas não mudam; arquivar só tira o formulário da lista da aba. Fica no histórico.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  const chave = corpo.success ? lerChave(corpo.data.chave) : null;
  if (!corpo.success || !chave) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { empresaId, id: usuarioId } = guard.session.user;
  // A atividade da chave é desta OS e desta empresa (a chave vem do cliente)
  const atividade = await prisma.atividadeOs.findFirst({ where: { id: chave.atividadeId, ordemServicoId: id, empresaId }, select: { titulo: true } });
  if (!atividade) return NextResponse.json({ erro: "Formulário não encontrado. Atualize a página." }, { status: 404 });
  const { privado, arquivar } = corpo.data;
  const antes = await prisma.osFormularioEstado.findUnique({ where: { ordemServicoId_chave: { ordemServicoId: id, chave: corpo.data.chave } } });
  const mudou: string[] = [];
  if (privado !== undefined && privado !== !!antes?.privado) mudou.push(privado ? "ficou Privado" : "ficou Público");
  if (arquivar !== undefined && arquivar !== !!antes?.arquivadoEm) mudou.push(arquivar ? "arquivado" : "desarquivado");
  const dados = {
    ...(privado !== undefined ? { privado } : {}),
    ...(arquivar !== undefined && mudou.some((m) => m.endsWith("arquivado"))
      ? arquivar ? { arquivadoEm: new Date(), arquivadoPorId: usuarioId } : { arquivadoEm: null, arquivadoPorId: null } : {}),
  };
  const gravado = await prisma.$transaction(async (tx) => {
    const e = await tx.osFormularioEstado.upsert({
      where: { ordemServicoId_chave: { ordemServicoId: id, chave: corpo.data.chave } },
      create: { empresaId, ordemServicoId: id, chave: corpo.data.chave, privado: privado ?? false, ...(arquivar ? { arquivadoEm: new Date(), arquivadoPorId: usuarioId } : {}) },
      update: dados,
      select: { chave: true, privado: true, arquivadoEm: true },
    });
    if (mudou.length)
      await tx.osHistorico.create({ data: { ordemServicoId: id, usuarioId, acao: "Formulário alterado", detalhes: `Formulário da atividade "${atividade.titulo}": ${mudou.join(" e ")}` } });
    return e;
  });
  return NextResponse.json({ chave: gravado.chave, privado: gravado.privado, arquivado: !!gravado.arquivadoEm });
}

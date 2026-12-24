import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { motivoNaoUsarRemetente } from "@/lib/email-remetente";
import { corpoParaGuardar } from "@/lib/email-modelo";
import { MODELOS_DE_ACESSO, MSG_MODELO_DE_ACESSO } from "@/lib/email-templates";
import { modeloAtual } from "@/lib/relatorio-envio/modelo";

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  nome: z.string().min(1).optional(),
  assunto: z.string().trim().min(1).optional(),
  corpo: z.string().trim().min(1).optional(),
  ativo: z.boolean().optional(),
  /** null = o remetente de Configurações › E-mail */
  remetenteEmail: z.string().trim().max(254).nullable().optional(),
});

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const { id } = await params;
  const existente = await prisma.emailTemplate.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (parsed.data.ativo === false && MODELOS_DE_ACESSO.has(existente.tipo)) return NextResponse.json({ erro: MSG_MODELO_DE_ACESSO }, { status: 400 });
  const { remetenteEmail, ...dados } = parsed.data;
  const fixo = remetenteEmail || null;
  // Só confere o que mudou: o e-mail fixo de antes não trava o salvar de quem só mexeu no texto
  if (fixo && fixo !== existente.remetenteEmail) {
    const cfg = await prisma.emailConfig.findUnique({ where: { empresaId }, select: { remetente: true } });
    const motivo = motivoNaoUsarRemetente(fixo, cfg?.remetente);
    if (motivo) return NextResponse.json({ erro: motivo, campo: "remetenteEmail" }, { status: 400 });
  }
  const guardar = dados.corpo === undefined ? null : corpoParaGuardar(modeloAtual(existente), dados.corpo);
  const tpl = await prisma.emailTemplate.update({
    where: { id },
    data: { ...dados, ...(remetenteEmail !== undefined && { remetenteEmail: fixo }), ...(guardar !== null && { corpoAnterior: guardar }) },
  });
  return NextResponse.json(modeloAtual(tpl));
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const existente = await prisma.emailTemplate.findFirst({ where: { id, empresaId: guard.session.user.empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  await prisma.emailTemplate.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { ROTULO_COBRANCA } from "@/lib/execucao/adicional";
import { ehTecnicoPuro } from "@/lib/tecnico/modo";
import { escopoBarra } from "@/lib/escopo/proprios-server";

type Params = { params: Promise<{ id: string; servicoId: string }> };

/** CE-14: o escritório corrige a descrição ou exclui, como no app: só enquanto a cobrança está "A avaliar" */
const MSG_AVALIADO = "Volte a cobrança para A avaliar antes de corrigir ou excluir.";
const textoSchema = z.object({ descricao: z.string().trim().min(1, "Informe a descrição.").max(2000) }).strict();

const schema = z.object({
  statusCobranca: z.enum(["A_AVALIAR", "COBRAR", "NAO_COBRAR"]),
  // Preço do adicional: obrigatório (> 0) ao marcar COBRAR — é o que vira item da medição da OS
  valor: z.number().positive().max(9_999_999).optional(),
}).strict();

/**
 * O escritório decide a COBRANÇA do serviço adicional (a avaliar → cobrar / não cobrar). O técnico
 * não mexe nisso. A cobrança em si (orçamento/fatura) é a Etapa 3.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  // Perfil de técnico (mesmo com "editar OS") só registra o adicional; a cobrança é do escritório
  if (ehTecnicoPuro(guard.session.user.role, guard.session.user.permissoes))
    return NextResponse.json({ erro: "A cobrança do serviço adicional é decidida pelo escritório." }, { status: 403 });
  const { id, servicoId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = await req.json().catch(() => null);
  const texto = textoSchema.safeParse(corpo);
  if (texto.success) return corrigirOuExcluir(guard.session.user, id, servicoId, texto.data.descricao);
  const parsed = schema.safeParse(corpo);
  if (!parsed.success) return NextResponse.json({ erro: "Situação de cobrança inválida. Escolha outra." }, { status: 400 });
  const s = await prisma.servicoAdicional.findFirst({ where: { id: servicoId, ordemServicoId: id, empresaId: guard.session.user.empresaId }, select: { id: true, descricao: true, statusCobranca: true, valor: true } });
  if (!s) return NextResponse.json({ erro: "Serviço adicional não encontrado. Atualize a página." }, { status: 404 });
  const { statusCobranca, valor } = parsed.data;
  if (statusCobranca === "COBRAR" && !valor && !s.valor) {
    return NextResponse.json({ erro: "Informe o preço do serviço adicional para marcar \"Cobrar\"." }, { status: 400 });
  }
  if (statusCobranca !== s.statusCobranca || (valor !== undefined && Number(s.valor ?? 0) !== valor)) {
    await prisma.servicoAdicional.update({ where: { id: s.id }, data: { statusCobranca, ...(valor !== undefined ? { valor } : {}) } });
    await prisma.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId: guard.session.user.id, acao: "Serviço adicional: cobrança",
        detalhes: `"${s.descricao.slice(0, 80)}": ${ROTULO_COBRANCA[s.statusCobranca]} → ${ROTULO_COBRANCA[statusCobranca]}`,
      },
    });
  }
  return NextResponse.json({ id: s.id, statusCobranca, valor: valor ?? (s.valor ? Number(s.valor) : null) });
}

/** Exclui o serviço adicional registrado por engano (as fotos dele vão junto) */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  if (ehTecnicoPuro(guard.session.user.role, guard.session.user.permissoes))
    return NextResponse.json({ erro: "Pelo painel, o serviço adicional é do escritório." }, { status: 403 });
  const { id, servicoId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  return corrigirOuExcluir(guard.session.user, id, servicoId, null);
}

/** descricao = corrige; null = exclui. A situação da cobrança é conferida na própria gravação */
async function corrigirOuExcluir(u: { id: string; empresaId: string }, osId: string, servicoId: string, descricao: string | null) {
  const onde = { id: servicoId, ordemServicoId: osId, empresaId: u.empresaId };
  const s = await prisma.servicoAdicional.findFirst({ where: onde, select: { descricao: true, statusCobranca: true } });
  if (!s) return NextResponse.json({ erro: "Serviço adicional não encontrado. Atualize a página." }, { status: 404 });
  const n = await prisma.$transaction(async (tx) => {
    const livre = { ...onde, statusCobranca: "A_AVALIAR" as const };
    const { count } = descricao === null ? await tx.servicoAdicional.deleteMany({ where: livre }) : await tx.servicoAdicional.updateMany({ where: livre, data: { descricao } });
    if (count) await tx.osHistorico.create({ data: {
      ordemServicoId: osId, usuarioId: u.id, acao: descricao === null ? "Serviço adicional excluído" : "Serviço adicional corrigido",
      detalhes: descricao === null ? `"${s.descricao.slice(0, 200)}"` : `"${s.descricao.slice(0, 100)}" → "${descricao.slice(0, 100)}"`,
    } });
    return count;
  });
  if (!n) return NextResponse.json({ erro: MSG_AVALIADO }, { status: 409 });
  return NextResponse.json({ ok: true, ...(descricao !== null && { descricao }) });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { ehClassTribNfse, ehIndOpNfse } from "@/lib/nfse/classificacao-ibscbs";

const corpo = z.object({
  classTrib: z.union([z.literal(""), z.null(), z.string().refine(ehClassTribNfse, "Classificação tributária fora da tabela oficial da NFS-e. Escolha uma da lista.")]).transform((v) => v || null),
  indOp: z.union([z.literal(""), z.null(), z.string().refine(ehIndOpNfse, "Indicador da operação fora do Anexo VII da NFS-e. Escolha um da lista.")]).transform((v) => v || null),
}).strict();

/**
 * Reforma tributária — a classificação do IBS/CBS PADRÃO da empresa da sessão (cClassTrib e cIndOp), usada por
 * todo serviço que não tiver a sua. Financeiro › Fiscal (NFS-e), como o resto dos Dados fiscais. GET devolve o
 * padrão e quantos serviços ativos têm classificação própria; PUT grava (só códigos das tabelas oficiais).
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const [fiscal, proprios] = await Promise.all([
    prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { ibscbsClassTribPadrao: true, ibscbsIndOpPadrao: true } }),
    prisma.servico.count({ where: { empresaId, ativo: true, OR: [{ ibscbsClassTrib: { not: null } }, { ibscbsIndOp: { not: null } }] } }),
  ]);
  return NextResponse.json({ classTrib: fiscal?.ibscbsClassTribPadrao ?? null, indOp: fiscal?.ibscbsIndOpPadrao ?? null, servicosComClassificacaoPropria: proprios });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const v = corpo.safeParse(await req.json().catch(() => null));
  if (!v.success) return NextResponse.json({ erro: v.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const data = { ibscbsClassTribPadrao: v.data.classTrib, ibscbsIndOpPadrao: v.data.indOp };
  const f = await prisma.empresaFiscal.upsert({ where: { empresaId }, update: data, create: { empresaId, ...data }, select: { ibscbsClassTribPadrao: true, ibscbsIndOpPadrao: true } });
  return NextResponse.json({ classTrib: f.ibscbsClassTribPadrao, indOp: f.ibscbsIndOpPadrao });
}

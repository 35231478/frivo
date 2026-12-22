import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { ehClassTribNfse, ehIndOpNfse } from "@/lib/nfse/classificacao-ibscbs";
import { destacaIbsCbs, ibscbsDaEmpresa } from "@/lib/nfse/ibscbs-valores";

/** Alíquota em % ("0,05", "0.9", 0.05; vazio = não informada): de 0 a menos de 100, até 4 casas */
const aliquota = z.union([z.number(), z.string(), z.null()]).transform((v, ctx) => {
  if (v == null || (typeof v === "string" && !v.trim())) return null;
  const n = typeof v === "number" ? v : Number(v.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n >= 100 || Math.abs(Math.round(n * 10_000) - n * 10_000) > 1e-6) {
    ctx.addIssue({ code: "custom", message: "Alíquota do IBS/CBS inválida: use um percentual de 0 a 99,9999 (até 4 casas)." });
    return z.NEVER;
  }
  return n;
});

const corpo = z.object({
  classTrib: z.union([z.literal(""), z.null(), z.string().refine(ehClassTribNfse, "Classificação tributária fora da tabela oficial para a NFS-e.")]).transform((v) => v || null),
  indOp: z.union([z.literal(""), z.null(), z.string().refine(ehIndOpNfse, "Indicador da operação fora do Anexo VII da NFS-e.")]).transform((v) => v || null),
  /** As alíquotas do IBS e da CBS (regime regular); ausentes = não mexe */
  aliquotas: z.object({ ibsUf: aliquota, ibsMun: aliquota, cbs: aliquota }).strict().optional(),
}).strict();

const SELECT = {
  ibscbsClassTribPadrao: true, ibscbsIndOpPadrao: true, regimeTributario: true, ibscbsRegimeRegular: true,
  ibsAliquotaUf: true, ibsAliquotaMun: true, cbsAliquota: true,
} as const;
type Fiscal = { ibscbsClassTribPadrao: string | null; ibscbsIndOpPadrao: string | null } & Parameters<typeof ibscbsDaEmpresa>[0];
const resposta = (f: Fiscal | null) => ({
  classTrib: f?.ibscbsClassTribPadrao ?? null, indOp: f?.ibscbsIndOpPadrao ?? null,
  regime: f?.regimeTributario ?? null, ...ibscbsDaEmpresa(f),
});

/**
 * Reforma tributária — a classificação do IBS/CBS PADRÃO da empresa da sessão (cClassTrib e cIndOp), usada por
 * todo serviço que não tiver a sua. Financeiro › Fiscal (NFS-e), como o resto dos Dados fiscais. GET devolve o
 * padrão e quantos serviços ativos têm classificação própria; PUT grava (só códigos das tabelas oficiais).
 * Parte 4: também as alíquotas do IBS e da CBS (em %), que a empresa do regime regular informa para o painel da nota
 * mostrar os valores; nada fixo no código. GET diz se a empresa destaca (regime regular) e as alíquotas.
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const [fiscal, proprios] = await Promise.all([
    prisma.empresaFiscal.findUnique({ where: { empresaId }, select: SELECT }),
    prisma.servico.count({ where: { empresaId, ativo: true, OR: [{ ibscbsClassTrib: { not: null } }, { ibscbsIndOp: { not: null } }] } }),
  ]);
  return NextResponse.json({ ...resposta(fiscal), servicosComClassificacaoPropria: proprios });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const v = corpo.safeParse(await req.json().catch(() => null));
  if (!v.success) return NextResponse.json({ erro: v.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
  // Alíquota só para quem apura pelo regime regular: do Simples sem a opção (e do MEI) o servidor ignora o que vier
  const atual = v.data.aliquotas
    ? await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { regimeTributario: true, ibscbsRegimeRegular: true } })
    : null;
  const a = atual && destacaIbsCbs(atual.regimeTributario, atual.ibscbsRegimeRegular) ? v.data.aliquotas : undefined;
  const data = {
    ibscbsClassTribPadrao: v.data.classTrib, ibscbsIndOpPadrao: v.data.indOp,
    ...(a ? { ibsAliquotaUf: a.ibsUf, ibsAliquotaMun: a.ibsMun, cbsAliquota: a.cbs } : {}),
  };
  const f = await prisma.empresaFiscal.upsert({ where: { empresaId }, update: data, create: { empresaId, ...data }, select: SELECT });
  return NextResponse.json(resposta(f));
}

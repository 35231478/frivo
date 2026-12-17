import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { lerRegra, validarRegra } from "@/lib/financeiro/regra-retencao";

/**
 * 17/12, item 3 — a regra automática de retenção da empresa da sessão (Dados fiscais). Financeiro › Fiscal (NFS-e),
 * como o resto dos Dados fiscais. GET devolve a regra (padrão do Conta Azul, desligada, quando nunca foi salva) e o
 * regime do emitente (para avisar quem é do Simples); PUT grava.
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const [config, fiscal] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { regraRetencao: true } }),
    prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { regimeTributario: true } }),
  ]);
  return NextResponse.json({ regra: lerRegra(config?.regraRetencao), regimeEmitente: fiscal?.regimeTributario ?? null });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const v = validarRegra(await req.json().catch(() => ({})));
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const regraRetencao = JSON.parse(JSON.stringify(v.regra));
  await prisma.configuracao.upsert({ where: { empresaId }, update: { regraRetencao }, create: { empresaId, regraRetencao } });
  return NextResponse.json({ regra: v.regra });
}

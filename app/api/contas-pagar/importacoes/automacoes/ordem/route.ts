import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ordenarAutomacoes } from "@/lib/financeiro/conciliacao-server";
import { prisma } from "@/lib/prisma";

const schema = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(500) });

/** PUT — Importações › Ordenar automações: todas as regras de documento da empresa, na ordem em que valem */
export async function PUT(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await ordenarAutomacoes(g.session.user!.empresaId, parsed.data.ids, prisma, "DOCUMENTO");
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}

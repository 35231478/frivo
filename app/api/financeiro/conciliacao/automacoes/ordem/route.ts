import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { ordenarAutomacoes } from "@/lib/financeiro/conciliacao-server";

const schema = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(500) });

/** PUT — Ordenar automações: todas as regras da empresa, na ordem em que valem */
export async function PUT(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await ordenarAutomacoes(g.session.user!.empresaId, parsed.data.ids);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { preferenciasDaEmpresa, salvarPreferencias } from "@/lib/financeiro/conciliacao-server";

const schema = z.object({ exata: z.boolean(), aproximada: z.boolean(), conciliarExata: z.boolean().optional(), conciliarAproximada: z.boolean().optional() });

/** GET e PUT — Configurar conciliação › Preferências da empresa (docs/fluxo-extrato/proposta.md, Parte 7) */
export async function GET() {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  return NextResponse.json(await preferenciasDaEmpresa(g.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = g.session.user!;
  await salvarPreferencias(u.empresaId, u.id ?? null, parsed.data);
  return NextResponse.json(parsed.data);
}

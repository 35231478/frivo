import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { novaTransferencia } from "@/lib/financeiro/conciliacao-server";

const schema = z.object({ outraContaId: z.string().max(40).default(""), descricao: z.string().max(300).optional().nullable() });

/**
 * POST — Nova transferência a partir da linha do banco (docs/fluxo-extrato/proposta.md, Parte 7): a transferência
 * entre esta conta e a outra, na data e no valor da linha, já conciliada deste lado. Corpo: outraContaId.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ itemId: string }> }) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { itemId } = await params;
  const u = g.session.user!;
  const r = await novaTransferencia({ empresaId: u.empresaId, usuarioId: u.id ?? null, itemId, ...parsed.data });
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos }, { status: r.status });
  return NextResponse.json({ transferenciaId: r.transferenciaId }, { status: 201 });
}

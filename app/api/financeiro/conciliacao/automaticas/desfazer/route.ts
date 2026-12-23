import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { podeReceberDe } from "@/lib/financeiro/conciliacao-desfazer";
import { desfazerAutomaticas } from "@/lib/financeiro/conciliacao-automatica-server";
import { recusaFolhaDoExtrato } from "@/lib/financeiro/sigilo-folha-server";
import { MSG_FOLHA } from "@/lib/financeiro/sigilo-folha";

const schema = z.object({ importacaoId: z.string().min(1).max(40) });

/**
 * POST — Desfazer, num clique, as conciliações automáticas de uma importação: cada lançamento volta a como estava antes
 * dela. Devolve quantas e as que não deram, com o motivo. Só da empresa; Financeiro › Fluxo de caixa e Conciliar extrato.
 */
export async function POST(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha a importação." }, { status: 400 });
  const u = g.session.user!;
  const r = await desfazerAutomaticas({
    empresaId: u.empresaId, usuarioId: u.id ?? null, importacaoId: parsed.data.importacaoId, podeReceber: podeReceberDe(u),
    recusa: async (itemId) => ((await recusaFolhaDoExtrato(u, itemId)) ? MSG_FOLHA : null),
  });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ desfeitas: r.desfeitas, falhas: r.falhas });
}

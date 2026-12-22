import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/parcelas-server";
import { estornarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { podeConciliar } from "@/lib/financeiro/conciliacao-permissao";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";

type Params = { params: Promise<{ id: string }> };

/**
 * D10 (auditoria 05/12, F16): estornar um pagamento de conta a pagar (pagamento registrado errado). O pagamento não é
 * apagado: fica no histórico como estornado, com quem, quando e o motivo (obrigatório). O saldo e o status voltam pela
 * regra de sempre; os juros ou a multa que esse pagamento somou ao total saem junto. Financeiro › Fluxo de caixa.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  const podeDesfazer = podeConciliar(guard.session.user!.permissoes, guard.session.user!.role);
  const corpo = z.object({ pagamentoId: z.string().min(1), motivo: z.string().max(500), desfazerConciliacao: z.boolean().optional() }).safeParse(await req.json().catch(() => ({})));
  if (!corpo.success) return NextResponse.json({ erro: "Escolha o pagamento e informe o motivo do estorno." }, { status: 400 });
  try {
    const r = await prisma.$transaction((tx) => estornarPagamentoPagar(tx, {
      empresaId: guard.session.user.empresaId, contaId: id, pagamentoId: corpo.data.pagamentoId,
      motivo: corpo.data.motivo, usuarioId: guard.session.user.id,
      // Desfazer a conciliação junto (Conciliação PR5): só com Conciliar extrato
      desfazerConciliacao: corpo.data.desfazerConciliacao && podeDesfazer, ofereceDesfazer: podeDesfazer,
    }), { timeout: 20_000 });
    return NextResponse.json({ ok: true, valor: r.valor, jurosMulta: r.jurosMulta, desconto: r.desconto, conta: r.conta });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
}

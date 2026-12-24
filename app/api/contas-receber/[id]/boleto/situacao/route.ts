import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { conferirBoletoDaConta } from "@/lib/financeiro/boleto-conferir-server";

type Params = { params: Promise<{ id: string }> };

/**
 * "Conferir no banco": consulta a situação deste boleto no Inter e aplica (baixa do pago, cancelado,
 * vencido, códigos que faltavam) — a mesma conferência do webhook e do "Sincronizar boletos".
 */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;

  const r = await conferirBoletoDaConta(empresaId, id);
  if (r.conferencia === null) return NextResponse.json({ erro: r.erro ?? "Não foi possível consultar o banco. Tente de novo." }, { status: r.erro === "Esta conta não tem boleto." ? 400 : 502 });

  const conta = await prisma.contaReceber.findFirst({
    where: { id, empresaId },
    select: { status: true, boletoStatus: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true },
  });
  return NextResponse.json({ ...r, conta });
}

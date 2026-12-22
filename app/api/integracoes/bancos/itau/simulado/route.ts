import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { itauSimulado, pagarBoletoSimulado } from "@/lib/bancos/itau-simulado";

const schema = z.object({ contaId: z.string().min(1).max(40), valor: z.number().positive().optional(), data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict();

/**
 * Banco simulado (ITAU_SIMULADO=1, nunca na produção): "o cliente pagou" o boleto do Itaú da conta. O simulado marca
 * pago e manda o aviso de pagamento ao Frivo pelo caminho de verdade (OAuth2 do aviso + webhook), que baixa a conta.
 * Fora do simulado: 404. Só quem pode mexer em contas a receber, e só conta da própria empresa.
 */
export async function POST(req: NextRequest) {
  if (!itauSimulado()) return NextResponse.json({ erro: "Não encontrado." }, { status: 404 });
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos" }, { status: 400 });
  const conta = await prisma.contaReceber.findFirst({
    where: { id: parsed.data.contaId, empresaId: guard.session.user.empresaId, boletoBanco: "ITAU" },
    select: { boletoId: true },
  });
  if (!conta?.boletoId) return NextResponse.json({ erro: "Esta conta não tem boleto do Itaú." }, { status: 404 });
  const r = await pagarBoletoSimulado(conta.boletoId, { valor: parsed.data.valor, data: parsed.data.data });
  return NextResponse.json(r, { status: r.ok ? 200 : 409 });
}

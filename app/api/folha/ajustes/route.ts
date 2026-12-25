import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ajustarMes } from "@/lib/folha/ajustes-server";
import { competenciaValida } from "@/lib/folha/calculo";
import { BENEFICIOS, PAGO_EM } from "@/lib/folha/financeiro";
import { AJUSTE_ITEM_FORA, AJUSTE_PAGO_EM } from "@/lib/folha/itens-fixos";
import { autorDa, tratar } from "@/lib/folha/lancamentos-rotas";

/** O que vale só no mês da folha: tirar o item fixo e pagar o benefício no cartão ou direto. Financeiro › Custo de pessoal */
const comum = { colaboradorId: z.string().min(1).max(60), competencia: z.string().refine(competenciaValida, "Competência inválida. Confira o mês e o ano.") };
const schema = z.discriminatedUnion("tipo", [
  z.object({ ...comum, tipo: z.literal(AJUSTE_ITEM_FORA), referencia: z.string().min(1).max(40), fora: z.boolean() }).strict(),
  z.object({ ...comum, tipo: z.literal(AJUSTE_PAGO_EM), referencia: z.enum(BENEFICIOS), pagoEm: z.enum(PAGO_EM).nullable() }).strict(),
]);

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { colaboradorId, competencia, ...ajuste } = parsed.data;
  return tratar(async () => NextResponse.json(await ajustarMes(guard.session.user.empresaId, colaboradorId, competencia, ajuste, autorDa(guard.session.user))));
}

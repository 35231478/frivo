import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { decidirReajuste, desfazerReajuste, ErroReajuste, reajustarComPercentual } from "@/lib/contratos/reajuste-server";
import { percentualAvulsoSchema } from "@/lib/contratos/renovacao";

/**
 * PR4 (D8): a decisão do reajuste anual do contrato (da empresa da sessão). Pede "Contratos › Editar".
 * APLICAR manda o valor que a pessoa viu (se o contrato mudou no meio, recusa); ADIAR esconde a sugestão
 * por uns dias; DISPENSAR fecha o aniversário daquele ano sem reajuste. DESFAZER (CO-06) volta o último reajuste
 * aplicado enquanto nenhuma cobrança saiu com o valor novo (senão 409); `ano` null é o percentual avulso. PERCENTUAL é o
 * reajuste digitado no "Renovar contrato"; contrato de outra empresa = 404.
 */
const corpo = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("APLICAR"), ano: z.number().int().min(2000).max(2200), valorEsperado: z.number().positive(), valorNovoEsperado: z.number().positive().optional() }),
  z.object({ acao: z.literal("ADIAR"), ano: z.number().int().min(2000).max(2200), dias: z.number().int().min(1).max(90).default(30) }),
  z.object({ acao: z.literal("DISPENSAR"), ano: z.number().int().min(2000).max(2200), motivo: z.string().max(300).nullish() }),
  z.object({ acao: z.literal("DESFAZER"), ano: z.number().int().min(2000).max(2200).nullable() }),
  percentualAvulsoSchema.extend({ acao: z.literal("PERCENTUAL") }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo.", detalhes: parsed.error.flatten() }, { status: 400 });
  try {
    const u = guard.session.user!;
    const r = parsed.data.acao === "DESFAZER"
      ? await desfazerReajuste(u.empresaId, id, parsed.data.ano, { id: u.id, nome: u.name ?? null })
      : parsed.data.acao === "PERCENTUAL"
        ? await reajustarComPercentual(u.empresaId, id, parsed.data, u.id)
        : await decidirReajuste(u.empresaId, id, parsed.data, u.id);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ErroReajuste) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

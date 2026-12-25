import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { competenciaValida } from "@/lib/folha/calculo";
import { reabrirFolha } from "@/lib/folha/financeiro-server";

/**
 * Reabrir a folha do mês: tira a foto. As contas lançadas ficam; `cancelarAbertas` cancela as sem pagamento, e pede também
 * Financeiro › Fluxo de caixa. Conta com pagamento nunca é tocada.
 */
const schema = z.object({ competencia: z.string().refine(competenciaValida, "Competência inválida. Confira o mês e o ano."), cancelarAbertas: z.boolean().default(false) }).strict();

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (parsed.data.cancelarAbertas && !pode(user.permissoes as Permissoes, "financeiro", "fluxoCaixa", user.role)) {
    return NextResponse.json({ erro: "Cancelar as contas pede também a permissão Fluxo de caixa." }, { status: 403 });
  }
  return comRecusaDaConta(async () => NextResponse.json(
    await reabrirFolha({ empresaId: user.empresaId, ...parsed.data, quem: { id: user.id!, nome: user.name || "Usuário" } }),
  ));
}

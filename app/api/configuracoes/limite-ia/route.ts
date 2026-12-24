import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { limiteMensalSchema, salvarLimiteMensal } from "@/lib/ia/limite-mes";

/**
 * PUT { limite } — o limite de gasto da empresa com a Frivo IA no mês, em dólar (Configurações › Frivo IA). null = o
 * padrão. Configurações › gerenciar, com o módulo ligado; a empresa é sempre a da sessão.
 */
export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const desligado = await exigirModuloNaApi(empresaId, MODULO_IA);
  if (desligado) return desligado;
  const d = limiteMensalSchema.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ erro: d.error.issues[0]?.message ?? "Confira o limite e tente de novo." }, { status: 400 });
  return NextResponse.json({ limite: await salvarLimiteMensal(empresaId, d.data.limite) });
}

import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { usoDosModelos } from "@/lib/folha/server";

/**
 * FIN-105: a coluna "Em uso" dos modelos de encargos. Conta quem escolheu o modelo e quem usa o padrão do tipo de
 * contrato sem vínculo explícito (a mesma regra do cálculo). A mesma permissão da tela: Financeiro › Custo de pessoal.
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ uso: await usoDosModelos(guard.session.user!.empresaId) }, { headers: { "Cache-Control": "private, no-store" } });
}

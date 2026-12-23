import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { listarReajustes } from "@/lib/contratos/reajuste-server";

/**
 * Os reajustes anuais em aberto dos contratos da empresa da sessão, para a janela "Atualizar contratos" da lista e do
 * contrato aberto. Só leitura; a decisão de cada um continua em POST /api/contratos/[id]/reajuste. Pede "Contratos › Editar".
 */
export async function GET() {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await listarReajustes(guard.session.user!.empresaId), { headers: { "Cache-Control": "private, no-store" } });
}

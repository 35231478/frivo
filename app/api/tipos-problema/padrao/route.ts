import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { completarTiposPadrao } from "@/lib/portal/chamado-urgencia-server";

/**
 * "Completar com a lista padrão" (Configurações › Portal, rodada 2 do portal): cria os tipos de problema padrão de
 * climatização que a empresa ainda não tem, depois dos que ela já tem. Nada existente muda. Configurações › gerenciar.
 */
export async function POST() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const criados = await completarTiposPadrao(guard.session.user!.empresaId);
  return NextResponse.json({ criados });
}

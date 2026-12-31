/**
 * Perfil › Documentos do app: quem é a pessoa da sessão. O colaborador só alcança o que a empresa enviou para ELE assinar.
 */
import { NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";

export async function guardaDosMeusDocumentos(): Promise<{ resposta: NextResponse } | { resposta?: undefined; empresaId: string; colaboradorId: string }> {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return { resposta: guard.resposta };
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return { resposta: semApp };
  const t = await tecnicoDaSessao(guard.session);
  if (!t) return { resposta: NextResponse.json({ erro: MSG_SEM_TECNICO }, { status: 404 }) };
  return { empresaId: guard.session.user.empresaId, colaboradorId: t.id };
}

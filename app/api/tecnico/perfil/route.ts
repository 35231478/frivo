import { NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { vinculosDoPerfil } from "@/lib/tecnico/perfil-server";

/**
 * GET /api/tecnico/perfil — a equipe e o veículo do PRÓPRIO colaborador (o da sessão, na empresa da sessão), só
 * leitura, para o alto do Perfil do app. Quem muda é o escritório (Equipes e Veículos).
 */
export async function GET() {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { empresaId } = guard.session.user;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return semApp;
  const t = await tecnicoDaSessao(guard.session);
  return NextResponse.json(await vinculosDoPerfil(empresaId, t?.id ?? null), { headers: { "Cache-Control": "private, no-store" } });
}

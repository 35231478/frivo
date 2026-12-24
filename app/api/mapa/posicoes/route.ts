import { NextResponse, type NextRequest } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { PERMISSOES_MAPA } from "@/lib/operacao/mapa-acesso";
import { mapaDoEscritorio } from "@/lib/os/andamento-ao-vivo-server";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { versaoDoDia } from "@/lib/operacao/versao-do-dia-server";

/**
 * Operações › Mapa: a última posição conhecida de cada técnico de campo da empresa. Quem gerencia
 * a equipe ou tem "Equipes › Ver o mapa" — o técnico não tem esta permissão e fica confinado ao /tecnico.
 * Com "Rastrear localização dos técnicos" desligado, nenhuma posição sai daqui.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao(PERMISSOES_MAPA);
  if (guard.erro) return guard.resposta;
  const semMapa = await exigirModuloNaApi(guard.session.user.empresaId, "mapa");
  if (semMapa) return semMapa;
  const dia = lerDia(req.nextUrl.searchParams.get("dia") ?? undefined);
  // A19: o "Em andamento há 1h12" só com a chave da empresa ligada
  const [mapa, versao] = await Promise.all([mapaDoEscritorio(guard.session.user.empresaId), dia ? versaoDoDia(guard.session.user.empresaId, dia) : null]);
  // `versao`: a tela só recarrega as atividades do dia quando ela muda (lib/operacao/versao-do-dia-server)
  return NextResponse.json({ ...mapa, versao }, { headers: { "Cache-Control": "private, no-store" } });
}

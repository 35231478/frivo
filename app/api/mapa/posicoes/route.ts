import { NextResponse, type NextRequest } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { mapaDoEscritorio } from "@/lib/os/andamento-ao-vivo-server";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { versaoDoDia } from "@/lib/operacao/versao-do-dia-server";

/**
 * Operações › Mapa: a última posição conhecida de cada técnico de campo da empresa. Só a gestão
 * (Equipes › Gerenciar) — o técnico não tem esta permissão e fica confinado ao /tecnico.
 * Com "Rastrear localização dos técnicos" desligado, nenhuma posição sai daqui.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const semMapa = await exigirModuloNaApi(guard.session.user.empresaId, "mapa");
  if (semMapa) return semMapa;
  const dia = lerDia(req.nextUrl.searchParams.get("dia") ?? undefined);
  // A19: o "Em andamento há 1h12" só com a chave da empresa ligada
  const [mapa, versao] = await Promise.all([mapaDoEscritorio(guard.session.user.empresaId), dia ? versaoDoDia(guard.session.user.empresaId, dia) : null]);
  // `versao`: a tela só recarrega as atividades do dia quando ela muda (lib/operacao/versao-do-dia-server)
  return NextResponse.json({ ...mapa, versao }, { headers: { "Cache-Control": "private, no-store" } });
}

import { NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { PERMISSOES_MAPA } from "@/lib/operacao/mapa-acesso";
import { mapaDoEscritorio } from "@/lib/os/andamento-ao-vivo-server";

/**
 * Operações › Mapa: a última posição conhecida de cada técnico de campo da empresa. Quem gerencia
 * a equipe ou tem "Equipes › Ver o mapa" — o técnico não tem esta permissão e fica confinado ao /tecnico.
 * Com "Rastrear localização dos técnicos" desligado, nenhuma posição sai daqui.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao(PERMISSOES_MAPA);
  if (guard.erro) return guard.resposta;
  const semMapa = await exigirModuloNaApi(guard.session.user.empresaId, "mapa");
  if (semMapa) return semMapa;
  // A19: o "Em andamento há 1h12" só com a chave da empresa ligada
  return NextResponse.json(await mapaDoEscritorio(guard.session.user.empresaId), { headers: { "Cache-Control": "private, no-store" } });
}

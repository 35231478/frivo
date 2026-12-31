import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { soProprios } from "@/lib/escopo/proprios";
import { sugestoesDeEquipe } from "@/lib/equipes/contratos-da-equipe-server";

/**
 * GET ?clienteId=: a equipe que mais atendeu o cliente nos últimos 12 meses, com o número de visitas concluídas, para o
 * contrato sem equipe. Só leitura, pela empresa da sessão, com Contratos › Visualizar. O número vem das OS: quem não vê
 * todas não recebe a sugestão.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("contratos", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!, empresaId = u.empresaId;
  const semModulo = await exigirModuloNaApi(empresaId, "contratos");
  if (semModulo) return semModulo;
  const clienteId = req.nextUrl.searchParams.get("clienteId");
  const ve = pode(u.permissoes, "ordens", "visualizar", u.role) && !soProprios(u, "ordens");
  return NextResponse.json({ sugestao: clienteId && ve ? (await sugestoesDeEquipe(empresaId, [clienteId])).get(clienteId) ?? null : null });
}

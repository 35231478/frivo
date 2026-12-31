import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { soProprios } from "@/lib/escopo/proprios";
import { SEM_EQUIPE } from "@/lib/equipes/contratos-da-equipe";
import { cargaDasEquipes } from "@/lib/equipes/carga-server";
import { contratosDaEquipe, contratosParaAdicionar } from "@/lib/equipes/contratos-da-equipe-server";

/**
 * A aba Contratos da gaveta da equipe. Só leitura, com Equipes › Visualizar e Contratos › Visualizar, pela empresa da
 * sessão. O id "sem-equipe" traz os contratos ativos sem equipe. `?adicionar=1&q=`: os que podem vir para esta equipe, com
 * a equipe atual. `carga`: visitas, equipamentos e horas contra a jornada, mês a mês. Quem não vê as OS (ou vê só as
 * próprias) não recebe as visitas nem a carga.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("equipes", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!, empresaId = u.empresaId;
  if (!pode(u.permissoes, "contratos", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para ver contratos. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(empresaId, "contratos");
  if (semModulo) return semModulo;
  const { id } = await params;
  if (id !== SEM_EQUIPE && !(await prisma.equipe.findFirst({ where: { id, empresaId }, select: { id: true } })))
    return NextResponse.json({ erro: "Equipe não encontrada. Atualize a página." }, { status: 404 });
  const q = req.nextUrl.searchParams;
  if (q.get("adicionar") === "1") {
    if (id === SEM_EQUIPE) return NextResponse.json({ erro: "Escolha uma equipe." }, { status: 400 });
    return NextResponse.json(await contratosParaAdicionar(empresaId, id, (q.get("q") ?? "").trim().slice(0, 80)));
  }
  const veVisitas = pode(u.permissoes, "ordens", "visualizar", u.role) && !soProprios(u, "ordens");
  const [contratos, carga] = await Promise.all([
    contratosDaEquipe(empresaId, id, veVisitas),
    id !== SEM_EQUIPE && veVisitas ? cargaDasEquipes(empresaId, [id]) : null,
  ]);
  return NextResponse.json({ contratos, ...(carga && { carga: carga.get(id) }) });
}

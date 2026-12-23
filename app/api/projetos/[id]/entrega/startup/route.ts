import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { startupSchema } from "@/lib/projetos/entrega";
import { gerarOsStartup } from "@/lib/projetos/entrega-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/**
 * POST { tipoOsId, tecnicoId, dataAgendada?, equipamentoIds } — gera a OS de start-up da obra: uma OS para o cliente e o
 * local da obra, ligada a ela, com uma atividade do tipo escolhido e os equipamentos escolhidos. Pede Projetos › Editar
 * e Ordens de serviço › Criar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const os = await exigirPermissao("ordens", "criar");
  if (os.erro) return os.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = startupSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await gerarOsStartup(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session)), { status: 201 }));
}

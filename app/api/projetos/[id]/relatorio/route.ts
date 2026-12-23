import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { configRelatorioSchema } from "@/lib/projetos/relatorio";
import { configurarRelatorio, situacaoDoRelatorio } from "@/lib/projetos/relatorio-server";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";

/** GET — a configuração do relatório da obra (mostra as medições? já tem link?). Pede Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return tratar(async () => NextResponse.json(await situacaoDoRelatorio(guard.session.user!.empresaId, id), { headers: SEM_CACHE }));
}

/**
 * PUT { financeiro?, novoLink? } — o relatório da obra para o cliente: mostrar as medições e o recebido; gerar novo link
 * (o anterior deixa de abrir). Com a trilha. Pede Projetos › Editar.
 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = configRelatorioSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await configurarRelatorio(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session))));
}

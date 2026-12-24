import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { planoSchema } from "@/lib/projetos/recebimento";
import { carregarPlano, salvarPlano } from "@/lib/projetos/recebimento-server";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/** GET — o plano de recebimento da obra, as linhas e as contas a receber de cada uma. Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return tratar(async () => NextResponse.json(await carregarPlano(guard.session.user!.empresaId, id), { headers: SEM_CACHE }));
}

/**
 * PUT { plano, faturamento, divisaoTipo, divisaoMateriais, recebimentoObs, linhas } — grava o plano; as linhas viram
 * contas a receber previstas ligadas à obra. Projetos › Medições (o plano mexe no contas a receber).
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  // gera/mexe em conta a receber: é do módulo Financeiro (desligado = 403 com o módulo)
  const semFinanceiro = await exigirModuloNaApi(guard.session.user!.empresaId, "financeiro");
  if (semFinanceiro) return semFinanceiro;
  const parsed = planoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await salvarPlano(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session))));
}

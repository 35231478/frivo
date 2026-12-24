import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { loteSchema } from "@/lib/projetos/entrega";
import { cadastrarEquipamentos, removerEquipamentoDaObra } from "@/lib/projetos/entrega-server";
import { quemDa } from "@/lib/projetos/rotas";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";

/**
 * POST { vincular: [ids], linhas: [{ tipoEquipamentoId, marca, modelo, capacidade, numeroSerie, patrimonio, setor,
 * localizacao, itemId }] } — cadastra em lote os equipamentos da obra na ficha do cliente (no local da obra) e liga à
 * obra os cadastrados em campo. O erro de cada linha vai no campo dela (`linha:<i>.marca`). Pede Projetos › Editar e
 * Equipamentos › Criar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const equip = await exigirPermissao("equipamentos", "criar");
  if (equip.erro) return equip.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = loteSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratarMedicao(async () => NextResponse.json(await cadastrarEquipamentos(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session)), { status: 201 }));
}

/** DELETE ?equipamentoId= (CE-08): remove da obra; a ficha do equipamento continua no cliente. Pede Projetos › Editar */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const { id } = await params;
  const equipamentoId = req.nextUrl.searchParams.get("equipamentoId") ?? "";
  return tratarMedicao(async () => NextResponse.json(await removerEquipamentoDaObra(guard.session.user!.empresaId, id, equipamentoId, quemDa(guard.session))));
}

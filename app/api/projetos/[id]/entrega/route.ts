import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { garantiaSchema } from "@/lib/projetos/entrega";
import { carregarEntrega, definirGarantia } from "@/lib/projetos/entrega-server";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/**
 * GET — a aba Entrega: os equipamentos da obra com o start-up, os cadastrados em campo, as linhas do contrato (sem
 * valores), as pendências, o termo, os tipos de equipamento e as OS ainda abertas. Pede Projetos › Visualizar.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return tratar(async () => NextResponse.json(await carregarEntrega(guard.session.user!.empresaId, id, new Date(), filtroOrdens(guard.session.user)), { headers: SEM_CACHE }));
}

/** PUT { garantiaMeses } — a garantia da obra (vazio = sem garantia), com a trilha. Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = garantiaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await definirGarantia(guard.session.user!.empresaId, id, parsed.data.garantiaMeses, quemDa(guard.session))));
}

import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";
import { exigirObraEOs } from "@/lib/projetos/rotas-os";
import { testeSchema } from "@/lib/projetos/teste-pressao";
import { carregarTeste, salvarTeste } from "@/lib/projetos/teste-pressao-server";

type Params = { params: Promise<{ id: string; vinculoId: string }> };

async function entrar() {
  const guard = await exigirObraEOs("editar", "editar");
  if (guard.erro) return { resposta: guard.resposta };
  const empresaId = guard.session.user!.empresaId;
  for (const m of ["projetos", "equipamentos"] as const) { const r = await exigirModuloNaApi(empresaId, m); if (r) return { resposta: r }; }
  return { empresaId, quem: quemDa(guard.session) };
}

/** GET — os equipamentos da obra e os formulários do teste de pressão e vácuo desta OS. Projetos › Editar e OS › Editar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const e = await entrar();
  if (e.resposta) return e.resposta;
  const { id, vinculoId } = await params;
  return tratar(async () => NextResponse.json(await carregarTeste(e.empresaId!, id, vinculoId)));
}

/** POST { equipamentoIds, formularios: { [tipoId]: "f:id" | "b:modelo" } } — põe os equipamentos na OS com o formulário do teste */
export async function POST(req: NextRequest, { params }: Params) {
  const e = await entrar();
  if (e.resposta) return e.resposta;
  const parsed = testeSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, vinculoId } = await params;
  return tratar(async () => NextResponse.json(await salvarTeste(e.empresaId!, id, vinculoId, parsed.data, e.quem!)));
}

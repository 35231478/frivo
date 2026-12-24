import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { aditivoSchema } from "@/lib/projetos/aditivo";
import { carregarAditivos, criarAditivo } from "@/lib/projetos/aditivo-server";
import { podeVerCustoDaObra } from "@/lib/projetos/custo-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa, SEM_CACHE } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/** GET — a aba Aditivos: o valor e o prazo original e vigente, a lista e o apoio do editor. Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return tratarMedicao(async () => NextResponse.json(await carregarAditivos(guard.session.user!.empresaId, id), { headers: SEM_CACHE }));
}

/** POST { data, motivo, tipos, prazoNovo?, observacao?, linhas } — o aditivo novo (rascunho). Projetos › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = aditivoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratarMedicao(async () => NextResponse.json(await criarAditivo(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session), { verCusto: podeVerCustoDaObra(guard.session.user) }), { status: 201 }));
}

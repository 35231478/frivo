import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { aditivoSchema } from "@/lib/projetos/aditivo";
import { carregarAditivo, excluirAditivo, salvarAditivo } from "@/lib/projetos/aditivo-server";
import { podeVerCustoDaObra } from "@/lib/projetos/custo-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa, SEM_CACHE } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; aditivoId: string }> };

/** GET — o aditivo com as linhas e a trilha (o custo só para quem vê custo da obra). Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, aditivoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await carregarAditivo(guard.session.user!.empresaId, id, aditivoId, { verCusto: podeVerCustoDaObra(guard.session.user) }), { headers: SEM_CACHE }));
}

/** PUT { ...aditivo, versao } — grava o rascunho (a versão que a tela carregou evita gravar por cima). Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const corpo = await req.json().catch(() => ({}));
  const parsed = aditivoSchema.safeParse(corpo);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, aditivoId } = await params;
  const versao = typeof corpo?.versao === "string" ? corpo.versao : null;
  return tratarMedicao(async () => NextResponse.json(await salvarAditivo(guard.session.user!.empresaId, id, aditivoId, parsed.data, quemDa(guard.session), versao, { verCusto: podeVerCustoDaObra(guard.session.user) })));
}

/** DELETE — exclui o rascunho. Projetos › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const { id, aditivoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await excluirAditivo(guard.session.user!.empresaId, id, aditivoId, quemDa(guard.session))));
}

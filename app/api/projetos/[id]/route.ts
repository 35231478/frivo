import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { projetoSchema } from "@/lib/projetos/regras";
import { carregarProjeto, definirAtivo, editarProjeto, MSG_PROJETO_NAO_ENCONTRADO } from "@/lib/projetos/servidor";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";
import { podeVerCustoDaObra } from "@/lib/projetos/custo-server";

type Params = { params: Promise<{ id: string }> };

/** GET — o projeto inteiro (etapas, documentos, trilha). Pede Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const p = await carregarProjeto(guard.session.user!.empresaId, (await params).id, { verCusto: podeVerCustoDaObra(guard.session.user) });
  if (!p) return NextResponse.json({ erro: MSG_PROJETO_NAO_ENCONTRADO }, { status: 404 });
  return NextResponse.json(p, { headers: SEM_CACHE });
}

/** PUT — edita o cadastro (o que mudou vai para a trilha). Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = projetoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await editarProjeto(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session))));
}

const motivoSchema = z.object({ motivo: z.string().trim().max(500).optional().nullable() });

/** DELETE — inativa (nada é apagado), com o motivo opcional na trilha. Pede Projetos › Excluir. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "excluir");
  if (guard.erro) return guard.resposta;
  const parsed = motivoSchema.safeParse(await req.json().catch(() => ({})));
  const { id } = await params;
  return tratar(async () => {
    await definirAtivo(guard.session.user!.empresaId, id, false, parsed.success ? parsed.data.motivo || null : null, quemDa(guard.session));
    return NextResponse.json({ ok: true });
  });
}

/** PATCH { ativo: true } — reativa. Pede Projetos › Editar. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const corpo = await req.json().catch(() => ({}));
  if (corpo?.ativo !== true) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { id } = await params;
  return tratar(async () => {
    await definirAtivo(guard.session.user!.empresaId, id, true, null, quemDa(guard.session));
    return NextResponse.json({ ok: true });
  });
}

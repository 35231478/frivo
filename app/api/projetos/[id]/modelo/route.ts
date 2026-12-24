import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { modeloSalvarSchema } from "@/lib/projetos/regras";
import { aplicarModelo, salvarComoModelo } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };
const aplicarSchema = z.object({ modeloId: z.string().trim().min(1, "Escolha o modelo.") });

/** POST { modeloId } — aplica o modelo: as etapas dele entram depois das atuais. Pede Projetos › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = aplicarSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await aplicarModelo(guard.session.user!.empresaId, id, parsed.data.modeloId, quemDa(guard.session)), { status: 201 }));
}

/** PUT { nome, descricao, substituir } — salva as etapas da obra como modelo da empresa. Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = modeloSalvarSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await salvarComoModelo(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session))));
}

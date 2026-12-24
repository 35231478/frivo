import { NextRequest, NextResponse } from "next/server";
import type { Session } from "next-auth";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { separarEtapaSchema } from "@/lib/projetos/separar-etapa";
import { materiaisDaEtapa, separarEtapa } from "@/lib/projetos/separar-etapa-server";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; etapaId: string }> };

/** Estoque › Separar material (com o Estoque ligado) já conferido; falta a obra: Projetos › Visualizar e o módulo ligado */
async function semObra(u: NonNullable<Session["user"]>) {
  if (!pode(u.permissoes ?? null, "projetos", "visualizar", u.role ?? undefined)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  return exigirModuloNaApi(u.empresaId, "projetos");
}

/** GET — o que falta separar da etapa e as OS abertas dela (D-55). Só quantidades. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("estoque", "separar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const recusa = await semObra(u);
  if (recusa) return recusa;
  const { id, etapaId } = await params;
  return tratar(async () => NextResponse.json(await materiaisDaEtapa(prisma, u.empresaId, id, etapaId), { headers: SEM_CACHE }));
}

/** POST { ordemServicoId, itens: [{ produtoId, quantidade }] } — separa o material da etapa de uma vez, na OS escolhida. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("estoque", "separar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const recusa = await semObra(u);
  if (recusa) return recusa;
  const parsed = separarEtapaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, etapaId } = await params;
  return tratar(async () => NextResponse.json(await separarEtapa(u.empresaId, id, etapaId, quemDa(guard.session), parsed.data)));
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { conteudoDoModeloSchema, NOME_REPETIDO, nomeDoModeloSchema } from "@/lib/orcamentos/modelos";
import { nomeRepetido } from "@/lib/orcamentos/modelos-server";
import { exigirPermissao } from "@/lib/permissoes-server";

type Ctx = { params: Promise<{ id: string }> };
const NAO_ACHADO = () => NextResponse.json({ erro: "Modelo não encontrado. Atualize a página." }, { status: 404 });
const corpo = z.object({ nome: nomeDoModeloSchema.optional(), conteudo: conteudoDoModeloSchema.optional() }).refine((c) => c.nome || c.conteudo, "Nada para salvar.");

export async function GET(_req: NextRequest, { params }: Ctx) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const m = await prisma.orcamentoModelo.findFirst({ where: { id: (await params).id, empresaId: guard.session.user!.empresaId }, select: { id: true, nome: true, conteudo: true } });
  const conteudo = m && conteudoDoModeloSchema.safeParse(m.conteudo);
  return m && conteudo?.success ? NextResponse.json({ id: m.id, nome: m.nome, conteudo: conteudo.data }) : NAO_ACHADO();
}

/** Renomear ou editar. Os orçamentos que já usaram o modelo não mudam */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0].message, campo: lido.error.issues[0].path.join(".") }, { status: 400 });
  try {
    const { count } = await prisma.orcamentoModelo.updateMany({ where: { id: (await params).id, empresaId: guard.session.user!.empresaId }, data: lido.data });
    return count ? NextResponse.json({ ok: true }) : NAO_ACHADO();
  } catch (e) {
    if (nomeRepetido(e)) return NextResponse.json({ erro: NOME_REPETIDO }, { status: 409 });
    throw e;
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { count } = await prisma.orcamentoModelo.deleteMany({ where: { id: (await params).id, empresaId: guard.session.user!.empresaId } });
  return count ? NextResponse.json({ ok: true }) : NAO_ACHADO();
}

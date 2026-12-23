import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { notaObraSchema } from "@/lib/projetos/materiais";
import { ligarNotaAObra } from "@/lib/projetos/materiais-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/** Quem liga a nota à obra: quem cuida da nota (Estoque › Gerenciar ou Compras › Gerenciar) e vê as obras */
async function guarda() {
  const session = await auth();
  if (!session) return { erro: NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 }) };
  const u = session.user!;
  const p = u.permissoes as Permissoes;
  const ok = (pode(p, "estoque", "gerenciar", u.role) || pode(p, "compras", "gerenciar", u.role)) && pode(p, "projetos", "visualizar", u.role);
  if (!ok) return { erro: NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 }) };
  const semModulo = await exigirModuloNaApi(u.empresaId, "projetos");
  if (semModulo) return { erro: semModulo };
  return { session };
}

/** PUT { itens: [{ id, projetoId | null }] } — liga (ou desliga) a nota inteira ou item a item a uma obra, com a trilha */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guarda();
  if (g.erro) return g.erro;
  const parsed = notaObraSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Revise os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await ligarNotaAObra(g.session.user!.empresaId, id, parsed.data.itens, quemDa(g.session))));
}

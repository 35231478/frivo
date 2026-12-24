import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { MAX_REPLICAR, replicarImpostos } from "@/lib/cadastros/replicar-impostos";
import { pode, type Permissoes } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";

const corpo = z.object({ ids: z.array(z.string().trim().min(1).max(64)).min(1, "Escolha ao menos um serviço.").max(MAX_REPLICAR, `Escolha até ${MAX_REPLICAR} serviços por vez.`) });

/** POST { ids } → leva os dados fiscais do serviço para os escolhidos (editar o cadastro e Financeiro › Fiscal) */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("configuracoes", "gerenciar");
  if (erro) return resposta;
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) return NextResponse.json({ erro: "Sem permissão para alterar os dados fiscais. Fale com o administrador." }, { status: 403 });
  const p = corpo.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await replicarImpostos({ id: u.id, nome: u.name ?? "usuário", empresaId: u.empresaId, role: u.role, permissoes: (u.permissoes ?? {}) as Permissoes }, (await ctx.params).id, p.data.ids);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ alterados: r.alterados, falhas: r.falhas });
}

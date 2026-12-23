import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CADASTROS } from "@/lib/cadastros/registro";
import { exigirCadastro } from "@/lib/cadastros/rotas";
import { pode, type Permissoes } from "@/lib/permissoes";
import { encerrarConta, situacaoParaExcluir } from "@/lib/financeiro/encerrar-conta-server";

type Ctx = { params: Promise<{ id: string }> };
const corpoSchema = z.object({ destinoId: z.string().trim().min(1).max(60).nullish() });

/** Excluir a conta financeira com lançamentos (lib/financeiro/encerrar-conta-server). A permissão do DELETE da conta. */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const g = await exigirCadastro(CADASTROS["contas-bancarias"], "inativar");
  if ("resposta" in g) return g.resposta;
  const s = await situacaoParaExcluir(g.sessao.user.empresaId, (await ctx.params).id);
  return s ? NextResponse.json(s) : NextResponse.json({ erro: "Conta não encontrada. Atualize a página." }, { status: 404 });
}

/** Passa o saldo e o que está em aberto para `destinoId` e marca a conta como encerrada */
export async function POST(req: NextRequest, ctx: Ctx) {
  const g = await exigirCadastro(CADASTROS["contas-bancarias"], "inativar");
  if ("resposta" in g) return g.resposta;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => ({})));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = g.sessao.user;
  const r = await encerrarConta(u.empresaId, (await ctx.params).id, corpo.data.destinoId ?? null,
    { id: u.id ?? null, podeTransferir: pode(u.permissoes as Permissoes | null, "financeiro", "fluxoCaixa", u.role) });
  return r.ok ? NextResponse.json(r) : NextResponse.json({ erro: r.erro }, { status: r.status });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { soEscritorio } from "@/lib/execucao/despesas";
import { desaprovarDespesa, impactoDeDesaprovar } from "@/lib/execucao/desfazer-despesa-server";
import { avisoDoEstorno, efeitoDoDesfazer, MSG_MOTIVO_DESAPROVAR } from "@/lib/execucao/desfazer-despesa";

type Params = { params: Promise<{ id: string }> };

async function guarda() {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return { resposta: guard.resposta };
  const fora = soEscritorio(guard.session);
  if (fora) return { resposta: fora };
  return { session: guard.session };
}

/**
 * GET: o que acontece ao desaprovar (a conta gerada, se já está paga, o que fica no reembolso), com o aviso pronto.
 * POST { motivo, confirmarEstorno? }: desaprova (decisão de 12/12, regra 3). A despesa volta para "A aprovar" e a conta
 * gerada é desfeita; já paga, só com `confirmarEstorno`. Quem aprova (Financeiro › Fluxo de caixa).
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const g = await guarda();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const r = await impactoDeDesaprovar(g.session.user.empresaId, id);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ impacto: r.dados, aviso: avisoDoEstorno(r.dados), efeito: efeitoDoDesfazer(r.dados) });
}

const corpo = z.object({ motivo: z.string().max(300), confirmarEstorno: z.boolean().optional() });

export async function POST(req: NextRequest, { params }: Params) {
  const g = await guarda();
  if (g.resposta) return g.resposta;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: MSG_MOTIVO_DESAPROVAR }, { status: 400 });
  const { id } = await params;
  const r = await desaprovarDespesa(g.session.user.empresaId, id, g.session.user.id, parsed.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro, ...(r.precisaConfirmar && { precisaConfirmar: true }) }, { status: r.status });
  return NextResponse.json(r.dados);
}

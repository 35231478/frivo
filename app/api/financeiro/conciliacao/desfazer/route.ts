import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { movimentoDoExtrato, MSG_CONCILIACAO_F11 } from "@/lib/financeiro/conciliacao";
import { MODOS_DESFAZER, podeReceberDe } from "@/lib/financeiro/conciliacao-desfazer";
import { desfazerComModo, itemDoMovimento, previaDesfazer } from "@/lib/financeiro/conciliacao-desfazer-server";
import { ALCANCES_EXCLUIR } from "@/lib/financeiro/excluir-lancamento";
import { recusaFolhaDaRepeticao, recusaFolhaDoExtrato } from "@/lib/financeiro/sigilo-folha-server";

const schema = z.object({ movimento: z.string().min(3).max(80), modo: z.enum(MODOS_DESFAZER).optional(), motivo: z.string().max(500).nullish(), alcance: z.enum(ALCANCES_EXCLUIR).optional() });


/**
 * GET ?movimento= — a prévia da janela Desfazer conciliação pelo extrato: a linha do banco, os lançamentos ligados e o
 * que impede cada uma das 3 opções. Só da empresa; Financeiro › Fluxo de caixa.
 */
export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const u = g.session.user!;
  const movimento = req.nextUrl.searchParams.get("movimento") ?? "";
  // Um id que não é de movimento do extrato (a linha em aberto, o saldo inicial): 400, como no desfazer
  if (movimento.length > 80 || !movimentoDoExtrato(movimento)) return NextResponse.json({ erro: MSG_CONCILIACAO_F11.naoConciliado }, { status: 400 });
  const itemId = await itemDoMovimento(u.empresaId, movimento);
  if (!itemId) return NextResponse.json({ erro: MSG_CONCILIACAO_F11.naoConciliado }, { status: 409 });
  const folha = await recusaFolhaDoExtrato(u, itemId);
  if (folha) return folha;
  const r = await previaDesfazer({ empresaId: u.empresaId, itemId, podeReceber: podeReceberDe(u) });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  const comRepeticao = r.previa.lancamentos.find((l) => l.repeticao);
  if (comRepeticao?.tipo === "DESPESA" && (await recusaFolhaDaRepeticao(u, { extratoItemId: itemId }))) comRepeticao.repeticao = null;
  return NextResponse.json(r.previa);
}

/**
 * POST — Desfazer conciliação pelo extrato (docs/fluxo-extrato/proposta.md, Parte 7): `movimento` é o id da linha do
 * extrato ("r-", "p-", "ts-" ou "te-" e o id); `modo` é MANTER (o padrão), ESTORNAR ou EXCLUIR, com o `motivo` nos dois
 * últimos (lib/financeiro/conciliacao-desfazer). Só da empresa; Financeiro › Fluxo de caixa e Conciliar extrato.
 */
export async function POST(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha o lançamento." }, { status: 400 });
  const u = g.session.user!;
  if (!movimentoDoExtrato(parsed.data.movimento)) return NextResponse.json({ erro: MSG_CONCILIACAO_F11.naoConciliado }, { status: 400 });
  const itemId = await itemDoMovimento(u.empresaId, parsed.data.movimento);
  if (!itemId) return NextResponse.json({ erro: MSG_CONCILIACAO_F11.naoConciliado }, { status: 409 });
  const folha = await recusaFolhaDoExtrato(u, itemId);
  if (folha) return folha;
  const daRepeticao = parsed.data.alcance && parsed.data.alcance !== "esta" ? await recusaFolhaDaRepeticao(u, { extratoItemId: itemId }) : null;
  if (daRepeticao) return daRepeticao;
  const r = await desfazerComModo({
    empresaId: u.empresaId, usuarioId: u.id ?? null, itemId, modo: parsed.data.modo ?? "MANTER", motivo: parsed.data.motivo, alcance: parsed.data.alcance, podeReceber: podeReceberDe(u),
  });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}

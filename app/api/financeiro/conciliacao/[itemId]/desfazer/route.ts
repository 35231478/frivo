import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { MODOS_DESFAZER, podeReceberDe } from "@/lib/financeiro/conciliacao-desfazer";
import { desfazerComModo, previaDesfazer } from "@/lib/financeiro/conciliacao-desfazer-server";
import { ALCANCES_EXCLUIR } from "@/lib/financeiro/excluir-lancamento";
import { recusaFolhaDaRepeticao, recusaFolhaDoExtrato } from "@/lib/financeiro/sigilo-folha-server";

type Params = { params: Promise<{ itemId: string }> };

const schema = z.object({ modo: z.enum(MODOS_DESFAZER).optional(), motivo: z.string().max(500).nullish(), alcance: z.enum(ALCANCES_EXCLUIR).optional() });

/** GET — a prévia do Desfazer conciliação da linha do banco (o que cada opção faz e o que impede cada uma) */
export async function GET(_req: NextRequest, { params }: Params) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const { itemId } = await params;
  const u = g.session.user!;
  const folha = await recusaFolhaDoExtrato(u, itemId);
  if (folha) return folha;
  const r = await previaDesfazer({ empresaId: u.empresaId, itemId, podeReceber: podeReceberDe(u) });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  const comRepeticao = r.previa.lancamentos.find((l) => l.repeticao);
  if (comRepeticao?.tipo === "DESPESA" && (await recusaFolhaDaRepeticao(u, { extratoItemId: itemId }))) comRepeticao.repeticao = null;
  return NextResponse.json(r.previa);
}

/**
 * POST — Desvincular (desfazer a conciliação) da linha do banco (docs/fluxo-extrato/proposta.md, Parte 7): a linha
 * volta para as pendentes. `modo`: MANTER (o padrão: o lançamento fica), ESTORNAR (volta para em aberto) ou EXCLUIR,
 * com o `motivo` nos dois últimos (lib/financeiro/conciliacao-desfazer). Só da empresa; Financeiro › Fluxo de caixa e Conciliar extrato.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const { itemId } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha como desfazer a conciliação." }, { status: 400 });
  const u = g.session.user!;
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

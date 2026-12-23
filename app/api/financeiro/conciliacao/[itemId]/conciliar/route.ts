import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { poderesDeLancar } from "@/lib/financeiro/conciliacao-permissao";
import { conciliar } from "@/lib/financeiro/conciliacao-server";
import { AJUSTES_CONCILIACAO } from "@/lib/financeiro/conciliacao";
import { recusaFolhaDasChaves } from "@/lib/financeiro/sigilo-folha-server";

const chave = z.string().min(3).max(80);
const reais = z.number().min(0).max(1e10).nullable();
const revisao = z.object({ chave, juros: reais, multa: reais, desconto: reais, tarifa: reais, parcial: reais });
const schema = z.object({
  revisoes: z.array(revisao).max(50).optional(), trazerDeOutraConta: z.boolean().optional(),
  chave: chave.optional(), chaves: z.array(chave).min(1).max(50).optional(), ajuste: z.enum(AJUSTES_CONCILIACAO).nullish(),
}).refine((d) => d.chave || d.chaves);

/**
 * POST — Conciliar a linha do banco com o lançamento do Frivo (docs/fluxo-extrato/proposta.md, Parte 7). Corpo:
 * `chave` do par ("r:", "p:", "t:", "cr:" ou "cp:" e o id) ou `chaves` (Buscar lançamento: mais de um, a soma igual
 * ao valor do banco). `ajuste` (Revisar valores): JUROS, DESCONTO, TARIFA ou PARCIAL fecham a diferença na conta em aberto
 * escolhida (lib/financeiro/conciliacao); `revisoes`: juros, multa, desconto, tarifa e baixa parcial de cada conta em
 * aberto (lib/financeiro/conciliacao-revisar). `trazerDeOutraConta`: o que foi lançado em outra conta vem para esta. Só da empresa; Financeiro › Fluxo de caixa e Conciliar extrato.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ itemId: string }> }) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha o lançamento do Frivo." }, { status: 400 });
  const { itemId } = await params;
  const u = g.session.user!;
  // Sem a permissão Folha, o lançamento de folha só se concilia pelo valor exato da linha do banco
  const chaves = parsed.data.chaves ?? (parsed.data.chave ? [parsed.data.chave] : []);
  const folha = parsed.data.ajuste || parsed.data.revisoes?.length || parsed.data.trazerDeOutraConta || chaves.length > 1 ? await recusaFolhaDasChaves(u, chaves) : null;
  if (folha) return folha;
  const r = await conciliar({ empresaId: u.empresaId, usuarioId: u.id ?? null, itemId, chave: parsed.data.chave, chaves: parsed.data.chaves, ajuste: parsed.data.ajuste, revisoes: parsed.data.revisoes, trazerDeOutraConta: parsed.data.trazerDeOutraConta, ...poderesDeLancar(u) });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}

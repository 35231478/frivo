import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { poderesDeLancar } from "@/lib/financeiro/conciliacao-permissao";
import { novoLancamento } from "@/lib/financeiro/conciliacao-server";
import { recusaVirarFolha } from "@/lib/financeiro/sigilo-folha-server";
import { permiteDoUsuario } from "@/lib/clientes/escolha-server";

const schema = z.object({
  descricao: z.string().max(300).default(""),
  categoriaId: z.string().max(40).default(""),
  contraparteId: z.string().max(60).optional().nullable(), // com o prefixo de quem ganha o tipo ao salvar
  centroCustoId: z.string().max(40).optional().nullable(),
});

/**
 * POST — Novo lançamento a partir da linha do banco (docs/fluxo-extrato/proposta.md, Parte 7): a receita ou a
 * despesa já recebida ou paga na data, no valor e na conta da linha, e já conciliada. Corpo: descricao, categoriaId,
 * contraparteId (cliente na entrada, obrigatório; fornecedor na saída, opcional) e centroCustoId.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ itemId: string }> }) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { itemId } = await params;
  const u = g.session.user!;
  const folha = await recusaVirarFolha(u, { categoriaId: parsed.data.categoriaId });
  if (folha) return folha;
  const r = await novoLancamento({ empresaId: u.empresaId, usuarioId: u.id ?? null, itemId, dados: parsed.data, ...poderesDeLancar(u), marcarTipo: { usuarioNome: u.name || "Usuário", permite: permiteDoUsuario(u) } });
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos }, { status: r.status });
  return NextResponse.json({ contaId: r.contaId }, { status: 201 });
}

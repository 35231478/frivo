import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { sugestoesDaNota } from "@/lib/compras/conciliacao-server";
import { sugestoesParaTela } from "@/lib/compras/conciliacao";
import { comprasRecebidasSemNota } from "@/lib/compras/nota-na-compra-lancada-server";

const corpoSchema = z.object({
  itens: z.array(z.object({ itemId: z.string().min(1).max(64), produtoId: z.string().max(64).nullable(), fator: z.number().positive().finite().nullish() })).max(1000),
});

/**
 * POST /api/compras/notas/:id/sugestoes { itens } — os pedidos que combinam com a nota e as compras já recebidas sem NF, com os
 * produtos escolhidos na tela e ainda não salvos. Só lê: nada é gravado. Estoque › gerenciar; empresa da sessão.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Itens inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await sugestoesDaNota(guard.session.user!.empresaId, id, undefined, parsed.data.itens);
  if (!r) return NextResponse.json({ erro: "Nota não encontrada. Atualize a página." }, { status: 404 });
  const recebidas = await comprasRecebidasSemNota(guard.session.user!.empresaId, id, parsed.data.itens.flatMap((i) => (i.produtoId ? [i.produtoId] : [])));
  return NextResponse.json({ recebidas, sugestoes: sugestoesParaTela(r.sugestoes), automaticoId: r.automatico?.pedidoId ?? null });
}

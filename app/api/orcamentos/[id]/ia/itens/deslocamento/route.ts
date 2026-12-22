import { NextRequest, NextResponse } from "next/server";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { criarDeslocamento } from "@/lib/ia/orcamento/itens-server";
import { comPreco } from "@/lib/ia/orcamento/preco-server";

/**
 * FRIVO IA, FASE 3 (Entrega C) — a linha do deslocamento na lista dos documentos (uma por orçamento): km × custo por
 * km + visitas × custo por visita. Nada no orçamento muda aqui; a linha entra no editor com as outras.
 */

type Params = { params: Promise<{ id: string }> };

export async function POST(_: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  try {
    const item = await criarDeslocamento(p.empresaId, id, p.usuarioId);
    return NextResponse.json({ item: p.veCusto ? (await comPreco(p.empresaId, [item])).itens[0] : item });
  } catch (e) {
    return respostaDeErro(e, "deslocamento");
  }
}

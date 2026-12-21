import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { ajustarItem } from "@/lib/ia/orcamento/itens-server";

/**
 * FRIVO IA, FASE 3 (Entrega B) — a pessoa ajusta uma linha da lista ainda não levada ao orçamento: descarta (ou volta),
 * troca o item do cadastro (ou deixa fora dele, para cadastrar) e corrige a quantidade.
 */

type Params = { params: Promise<{ id: string; itemId: string }> };

const corpoSchema = z.object({
  situacao: z.enum(["SUGERIDO", "DESCARTADO"]).optional(),
  cadastroId: z.string().min(1).max(64).nullable().optional(),
  quantidade: z.number().positive("Quantidade maior que zero").max(1_000_000).nullable().optional(),
}).strict().refine((c) => c.situacao !== undefined || c.cadastroId !== undefined || c.quantidade !== undefined, "Nada a alterar");

export async function PATCH(req: NextRequest, { params }: Params) {
  const { id, itemId } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  try {
    return NextResponse.json({ item: await ajustarItem({ empresaId: p.empresaId, orcamentoId: id, itemId, ...parsed.data }) });
  } catch (e) {
    return respostaDeErro(e, "ajustar item");
  }
}

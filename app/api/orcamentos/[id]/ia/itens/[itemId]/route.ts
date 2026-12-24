import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { ajustarItem } from "@/lib/ia/orcamento/itens-server";
import { comPreco } from "@/lib/ia/orcamento/preco-server";
import { HORAS_MAX } from "@/lib/ia/orcamento/itens";

/**
 * FRIVO IA, FASE 3 (Entrega B) — a pessoa ajusta uma linha da lista ainda não levada ao orçamento: descarta (ou volta),
 * troca o item do cadastro (ou deixa fora dele, para cadastrar) e corrige a quantidade.
 */

type Params = { params: Promise<{ id: string; itemId: string }> };

const corpoSchema = z.object({
  situacao: z.enum(["SUGERIDO", "DESCARTADO"]).optional(),
  cadastroId: z.string().min(1).max(64).nullable().optional(),
  quantidade: z.number().positive("Quantidade maior que zero").max(1_000_000).nullable().optional(),
  // Entrega C: horas de mão de obra (serviço) e km do deslocamento
  horas: z.number().positive("Horas maiores que zero").max(HORAS_MAX).nullable().optional(),
  km: z.number().positive("Km maior que zero").max(100_000).nullable().optional(),
}).strict().refine((c) => Object.values(c).some((v) => v !== undefined), "Nada a alterar");

export async function PATCH(req: NextRequest, { params }: Params) {
  const { id, itemId } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    const item = await ajustarItem({ empresaId: p.empresaId, orcamentoId: id, itemId, ...parsed.data });
    return NextResponse.json({ item: p.veCusto ? (await comPreco(p.empresaId, [item])).itens[0] : item });
  } catch (e) {
    return respostaDeErro(e, "ajustar item");
  }
}

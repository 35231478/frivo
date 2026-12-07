import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { decidirCorrecao } from "@/lib/execucao/corrigir-equipamento";

type Params = { params: Promise<{ id: string }> };

const decisaoSchema = z.object({
  acao: z.enum(["conferir", "aceitar", "recusar"], { errorMap: () => ({ message: "Ação inválida." }) }),
  motivo: z.string().trim().max(500, "Motivo muito longo.").nullable().optional(),
}).strict();

/**
 * A24 (segunda rodada, item 11) — o escritório decide a correção do app (Equipamentos › Editar): conferir a que já
 * valeu, aceitar a sugestão (vale no cadastro campo a campo, onde ele ainda está como o técnico via) ou recusar.
 * Sempre da empresa da sessão; outra empresa = 404; já decidida = 409.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { empresaId, id: usuarioId } = guard.session.user!;
  const { id } = await params;
  const corpo = decisaoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
  const r = await decidirCorrecao({ empresaId, usuarioId }, id, corpo.data.acao, corpo.data.motivo ?? null);
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}

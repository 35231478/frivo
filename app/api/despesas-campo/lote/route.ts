import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirDespesasCampo } from "@/lib/permissoes-server";
import { PERMISSOES_APROVAR_DESPESAS } from "@/lib/despesas-campo/acesso";
import { colaboradoresQueNaoAprova } from "@/lib/despesas-campo/propria-server";
import { aprovarDespesa, recusarDespesa, soEscritorio } from "@/lib/execucao/despesas";
import { decidirEmMassa } from "@/lib/reembolso/lote-server";

const schema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1, "Escolha as despesas.").max(100, "No máximo 100 de uma vez."),
  acao: z.enum(["aprovar", "recusar"]),
  motivo: z.string().trim().min(3, "Diga o motivo da recusa.").max(300).optional(),
}).strict().refine((d) => d.acao !== "recusar" || !!d.motivo, { message: "Diga o motivo da recusa.", path: ["motivo"] });

/**
 * POST { ids, acao: "aprovar" | "recusar", motivo? } — aprovar ou recusar várias de uma vez, SÓ as sem sinal de
 * atenção (o servidor recalcula os sinais: a que tem sinal fica de fora, com o porquê). A aprovação de cada uma é a
 * mesma da tela (o reembolso vai para o grupo do colaborador). Quem lança contas a pagar (Financeiro › Fluxo de caixa) ou quem tem "Aprovar despesas de campo".
 */
export async function POST(req: NextRequest) {
  const guard = await exigirDespesasCampo(PERMISSOES_APROVAR_DESPESAS);
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { empresaId, id: usuarioId } = guard.session.user;
  const { ids, acao, motivo } = parsed.data;
  const naoAprovaDe = acao === "aprovar" ? await colaboradoresQueNaoAprova(guard.session.user) : [];
  const r = await decidirEmMassa(empresaId, ids, (id) => (acao === "aprovar" ? aprovarDespesa(empresaId, id, usuarioId, { naoAprovaDe }) : recusarDespesa(empresaId, id, usuarioId, motivo!)));
  return NextResponse.json(r);
}

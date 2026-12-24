import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { perguntarAoManual } from "@/lib/manuais/servidor";
import { MAX_PERGUNTA, MSG } from "@/lib/manuais/regras";

const corpo = z.object({
  equipamentoId: z.string().min(1).max(60),
  pergunta: z.string().trim().min(1, MSG.perguntaVazia).max(MAX_PERGUNTA, `Pergunta acima de ${MAX_PERGUNTA} caracteres.`),
});

/**
 * POST — a pergunta do técnico dentro do equipamento ("E4 neste cassete"). A resposta sai só dos manuais desta empresa
 * para a marca e o modelo do equipamento, com o documento e a página; nada é gerado e a pergunta não custa nada.
 * Equipamentos › Visualizar; equipamento de outra empresa responde como inexistente.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const p = corpo.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await perguntarAoManual(guard.session.user!.empresaId, p.data.equipamentoId, p.data.pergunta);
  if (!r) return NextResponse.json({ erro: "Equipamento não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(r);
}

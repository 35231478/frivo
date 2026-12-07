import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { SITUACOES_CORRECAO, listarCorrecoes, type SituacaoCorrecao } from "@/lib/execucao/corrigir-equipamento";

/**
 * A24 (segunda rodada, item 11) — as correções do cadastro feitas pelo app (Equipamentos › Visualizar), a mais recente
 * primeiro: a fila do escritório (`?situacao=A_CONFERIR,PENDENTE`) e o histórico de um equipamento (`?equipamentoId=`).
 * Sempre da empresa da sessão. A tela do escritório é de outra sessão: a API já está pronta.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const p = req.nextUrl.searchParams;
  const situacao = (p.get("situacao") ?? "").split(",").map((s) => s.trim()).filter((s): s is SituacaoCorrecao => (SITUACOES_CORRECAO as readonly string[]).includes(s));
  const correcoes = await listarCorrecoes(empresaId, {
    situacao, equipamentoId: p.get("equipamentoId") || undefined, limite: Number(p.get("limite")) || undefined,
  });
  return NextResponse.json({ correcoes }, { headers: { "Cache-Control": "private, no-store" } });
}

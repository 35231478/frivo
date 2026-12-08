import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { carregarConfigInter } from "@/lib/inter-api";
import { conferirBoletosEmAberto } from "@/lib/financeiro/boleto-conferir-server";

/**
 * "Sincronizar boletos": confere no Inter os boletos emitidos e ainda em aberto (dos mais antigos aos
 * mais novos) pela mesma conferência do webhook — baixa os pagos na data do banco, marca os
 * cancelados/vencidos e completa os códigos que faltavam.
 */
export async function POST() {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;

  const { ativo } = await carregarConfigInter(empresaId);
  if (!ativo) return NextResponse.json({ erro: "Integração não configurada/ativa." }, { status: 400 });

  const r = await conferirBoletosEmAberto(empresaId);
  return NextResponse.json({ ok: true, ...r });
}

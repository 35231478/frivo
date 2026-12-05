import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { competenciaDe } from "@/lib/folha/calculo";
import { competenciasFechadas } from "@/lib/folha/server";
import { partesBR } from "@/lib/fuso";

/**
 * O mês atual (Brasília) e os meses já fechados do custo de pessoal da empresa da sessão (D13, auditoria 05/12):
 * a escolha "Outro mês" avisa quando o mês escolhido já foi fechado (fechar de novo substitui a foto).
 * A mesma permissão de fechar o mês: Financeiro › Custo de pessoal.
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const { ano, mes } = partesBR();
  return NextResponse.json({ atual: competenciaDe(ano, mes), fechados: await competenciasFechadas(guard.session.user!.empresaId) });
}

/**
 * PROJETOS (O-2) — quem pode cada planilha. A do CONTRATO segue Projetos (visualizar para ler e exportar, editar para
 * gravar, importar e copiar). A de CUSTO pede, além disso, a permissão de ver custo da obra (O-2, PR B): até ela
 * existir, a rota da planilha de custo não abre.
 */
import { exigirPermissao } from "@/lib/permissoes-server";
import type { Acao } from "@/lib/permissoes";
import { ehPlanilha, type Planilha } from "@/lib/projetos/planilha";

export const PLANILHAS_ABERTAS: readonly Planilha[] = ["CONTRATO"];

export async function exigirPlanilha(bruto: string, acao: Acao) {
  const planilha = bruto.toUpperCase();
  if (!ehPlanilha(planilha) || !PLANILHAS_ABERTAS.includes(planilha)) {
    return { erro: true as const, resposta: Response.json({ erro: "Planilha não encontrada." }, { status: 404 }) };
  }
  const guard = await exigirPermissao("projetos", acao);
  if (guard.erro) return guard;
  return { ...guard, planilha };
}

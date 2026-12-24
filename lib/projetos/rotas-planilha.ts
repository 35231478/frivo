/**
 * PROJETOS (O-2) — quem pode cada planilha. A do CONTRATO segue Projetos (visualizar para ler e exportar, editar para
 * gravar, importar e copiar). A de CUSTO pede, além disso, Projetos › Ver custo e margem (o papel técnico nunca): sem ela,
 * 403 em tudo — ler, exportar, gravar, importar, copiar, os modelos de composição e o resultado previsto.
 */
import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import type { Acao } from "@/lib/permissoes";
import { ehPlanilha, type Planilha } from "@/lib/projetos/planilha";
import { podeVerCustoDaObra } from "@/lib/projetos/custo-server";

export const PLANILHAS_ABERTAS: readonly Planilha[] = ["CONTRATO", "CUSTO"];
export const MSG_SEM_CUSTO = "Sem permissão para ver o custo da obra. Fale com o administrador.";

/** Projetos › `acao` e Ver custo e margem (para as rotas só de custo: modelos de composição, capítulos padrão) */
export async function exigirCusto(acao: Acao) {
  const guard = await exigirPermissao("projetos", acao);
  if (guard.erro) return guard;
  if (!podeVerCustoDaObra(guard.session.user)) return { erro: true as const, resposta: NextResponse.json({ erro: MSG_SEM_CUSTO }, { status: 403 }) };
  return guard;
}

export async function exigirPlanilha(bruto: string, acao: Acao) {
  const planilha = bruto.toUpperCase();
  if (!ehPlanilha(planilha) || !PLANILHAS_ABERTAS.includes(planilha)) {
    return { erro: true as const, resposta: Response.json({ erro: "Planilha não encontrada. Atualize a página." }, { status: 404 }) };
  }
  const guard = planilha === "CUSTO" ? await exigirCusto(acao) : await exigirPermissao("projetos", acao);
  if (guard.erro) return guard;
  return { ...guard, planilha };
}

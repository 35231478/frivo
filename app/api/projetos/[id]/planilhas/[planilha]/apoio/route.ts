import { NextRequest, NextResponse } from "next/server";
import { temModulo } from "@/lib/modulos/servidor";
import { prisma } from "@/lib/prisma";
import { MSG_PROJETO_NAO_ENCONTRADO } from "@/lib/projetos/servidor";
import { capitulosPadrao, catalogo, custosAtuais, listarComposicoes, mediasPorFuncao, podeVerOrigemMaoDeObra } from "@/lib/projetos/custo-server";
import { SEM_CACHE } from "@/lib/projetos/rotas";
import { exigirPlanilha } from "@/lib/projetos/rotas-planilha";

/**
 * GET — o apoio da planilha de CUSTO (Projetos › Visualizar e Ver custo e margem): as funções com a média do custo por
 * dia (o número de pessoas só para quem tem Financeiro › Custo de pessoal), o catálogo, os modelos de composição e os
 * capítulos padrão. `?custos=id,id` devolve só o custo atual desses produtos.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; planilha: string }> }) {
  const { id, planilha: p } = await params;
  const guard = await exigirPlanilha(p, "visualizar");
  if (guard.erro) return guard.resposta;
  if (guard.planilha !== "CUSTO") return NextResponse.json({ erro: "Planilha não encontrada. Atualize a página." }, { status: 404 });
  const empresaId = guard.session.user!.empresaId;
  if (!(await prisma.projeto.count({ where: { id, empresaId } }))) return NextResponse.json({ erro: MSG_PROJETO_NAO_ENCONTRADO }, { status: 404 });
  const ids = req.nextUrl.searchParams.get("custos");
  if (ids !== null) return NextResponse.json({ custos: await custosAtuais(empresaId, ids.split(",").filter(Boolean).slice(0, 200)) }, { headers: SEM_CACHE });
  // A média por função continua (o último custo gravado); quantas pessoas formam cada média é do Custo de pessoal
  const origem = podeVerOrigemMaoDeObra(guard.session.user) && (await temModulo(empresaId, "folha"));
  const [funcoes, produtos, composicoes, padrao] = await Promise.all([mediasPorFuncao(empresaId, origem), catalogo(empresaId), listarComposicoes(empresaId), capitulosPadrao(empresaId)]);
  return NextResponse.json({ funcoes, podeVerOrigem: origem, catalogo: produtos, composicoes, capitulosPadrao: padrao }, { headers: SEM_CACHE });
}

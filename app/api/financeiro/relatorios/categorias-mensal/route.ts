import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoCategoriasMes, tabelaCategoriasMes } from "@/lib/financeiro/categorias-mensal";
import { categoriasMensalDaEmpresa } from "@/lib/financeiro/categorias-mensal-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { filtrosEmTexto } from "@/lib/relatorios/montador";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar do Gráfico de receitas e despesas por categoria (lib/financeiro/categorias-mensal.ts): a tabela categoria ×
 * mês, em PDF, planilha ou CSV, com o período, o tipo, a data e as pílulas da tela. Só a empresa de quem chama.
 * GET /api/financeiro/relatorios/categorias-mensal?formato=pdf|xlsx|csv&tipo=receitas|despesas&base=vencimento&f_conta=a,b&periodo=ano
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [c, empresa] = await Promise.all([
    categoriasMensalDaEmpresa(u.empresaId, sp, agora, undefined, semFolhaPara(u)),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaCategoriasMes(c, { rotuloPeriodo: c.periodo.rotulo, base: c.base, filtros: filtrosEmTexto(c.filtros), arquivo: arquivoCategoriasMes(c.tipo, c.periodo.dias, c.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}

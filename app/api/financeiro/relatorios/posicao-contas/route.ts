import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoPosicao, tabelaPosicao } from "@/lib/financeiro/posicao-contas";
import { ladosDaPosicao, posicaoDaEmpresa } from "@/lib/financeiro/posicao-contas-server";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";
import { filtrosEmTexto } from "@/lib/relatorios/montador";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Posição de contas por cliente/fornecedor (lib/financeiro/posicao-contas.ts) em PDF, planilha ou CSV, com
 * o período, o lado e a busca da tela. A permissão é a da tela; só a empresa de quem chama.
 * GET /api/financeiro/relatorios/posicao-contas?formato=pdf|xlsx|csv&lado=receber|pagar&busca=...&de=&ate= (ou mes, periodo)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  const lados = ladosDaPosicao(u);
  if (!lados.length) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [p, empresa] = await Promise.all([
    posicaoDaEmpresa(u.empresaId, sp, lados, agora, semFolhaPara(u)),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaPosicao(p, { rotuloPeriodo: p.periodo.rotulo, busca: p.busca, base: p.base, valor: p.valor, filtros: filtrosEmTexto(p.filtros), arquivo: arquivoPosicao(p.lado, p.periodo.dias, p.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoBaixas, tabelaBaixas } from "@/lib/financeiro/baixas";
import { baixasDaEmpresa, ladosDasBaixas } from "@/lib/financeiro/baixas-server";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";
import { filtrosEmTexto } from "@/lib/relatorios/montador";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Análise de pagamentos e recebimentos (lib/financeiro/baixas.ts): o total de cada conta e as baixas, em
 * PDF (abre no navegador), planilha ou CSV, com o período, o lado e a conta da tela. A permissão é a da tela; só a
 * empresa de quem chama.
 * GET /api/financeiro/relatorios/baixas?formato=pdf|xlsx|csv&lado=receber|pagar&conta=<id>|sem&mes=AAAA-MM (ou de/ate, periodo)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  const lados = ladosDasBaixas(u);
  if (!lados.length) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [b, empresa] = await Promise.all([
    baixasDaEmpresa(u.empresaId, sp, lados, agora, undefined, semFolhaPara(u)),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaBaixas(b, { rotuloPeriodo: b.periodo.rotulo, arquivo: arquivoBaixas(b.lado, b.periodo.dias, b.periodo.mes), nomeConta: b.nomeConta, base: b.base, filtros: filtrosEmTexto(b.filtros) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}

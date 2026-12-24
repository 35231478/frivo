import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoCompras, tabelaCompras } from "@/lib/financeiro/compras-relatorio";
import { comprasDaEmpresa, comprasDetalheDaEmpresa } from "@/lib/financeiro/compras-relatorio-server";
import {
  arquivoComprasVisao, tabelaComprasProduto, tabelaRelacaoItens, tabelaRelacaoNotas, visaoComprasDaUrl,
} from "@/lib/financeiro/compras-detalhe";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar das Compras por categoria e por mês (lib/financeiro/compras-relatorio.ts) em PDF, planilha ou CSV, com o
 * período da tela. A permissão é a da tela (Financeiro › visualizar); só a empresa de quem chama.
 * GET /api/financeiro/relatorios/compras-categorias?formato=pdf|xlsx|csv&de=&ate= (ou mes, periodo)&visao=produtos|notas|itens
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const visao = visaoComprasDaUrl(sp.visao);
  if (visao !== "categorias") {
    const [d, emp] = await Promise.all([
      comprasDetalheDaEmpresa(u.empresaId, sp, { exportar: true }, agora),
      prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
    ]);
    const o = { rotuloPeriodo: d.periodo.rotulo, arquivo: arquivoComprasVisao(visao, d.periodo.dias, d.periodo.mes) };
    const t = d.produtos ? tabelaComprasProduto(d.produtos, o) : d.notas ? tabelaRelacaoNotas(d.notas, o) : tabelaRelacaoItens(d.itens!, o);
    return respostaTabela(formatoTabelaDaUrl(sp.formato), t, { empresa: emp?.nome ?? "", logo: emp?.logo ?? null, agora, quem: u });
  }
  const [r, empresa] = await Promise.all([
    comprasDaEmpresa(u.empresaId, sp, agora),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaCompras(r, { rotuloPeriodo: r.periodo.rotulo, arquivo: arquivoCompras(r.periodo.dias, r.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}

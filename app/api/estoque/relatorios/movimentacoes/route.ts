import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { arquivoEstoque, tabelaMovimentacoes } from "@/lib/estoque/relatorios-estoque";
import { movimentacoesDaEmpresa } from "@/lib/estoque/relatorios-estoque-server";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/**
 * Exportar das Movimentações de estoque (lib/estoque/relatorios-estoque.ts) em PDF, planilha ou CSV, com o período, o
 * tipo e a origem da tela (todas as linhas, até LIMITE_EXPORTAR). Estoque › visualizar; o custo só para quem vê custo.
 * GET /api/estoque/relatorios/movimentacoes?formato=pdf|xlsx|csv&tipo=&origem=&de=&ate= (ou mes, periodo)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "estoque", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "estoque"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const comCusto = usuarioVeCustoDeCompra(u);
  const [r, empresa] = await Promise.all([
    movimentacoesDaEmpresa(u.empresaId, sp, { comCusto, exportar: true }, agora),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaMovimentacoes(r.linhas, r.resumo, {
    rotuloPeriodo: r.periodo.rotulo, tipo: r.tipo, origem: r.origem, comCusto, arquivo: arquivoEstoque("movimentacoes-de-estoque", r.periodo.dias, r.periodo.mes),
  });
  if (r.truncado) tabela.filtros.push(`As ${r.linhas.length.toLocaleString("pt-BR")} mais recentes de ${r.total.toLocaleString("pt-BR")}`);
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}

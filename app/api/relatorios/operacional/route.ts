import { NextResponse, type NextRequest } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { formatoTabelaDaUrl, type SecaoTabela } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";
import { lerAba, lerLista } from "@/lib/relatorios-operacional/abas";
import { contextoRelatorio } from "@/lib/relatorios-operacional/contexto";
import { nomesDoRelatorio } from "@/lib/relatorios-operacional/opcoes-server";
import { listaDoNumero, painelAtividades, painelAvaliacoes, painelColaboradores } from "@/lib/relatorios-operacional/servidor";
import { relatorioTabela, secoesAtividades, secoesAvaliacoes, secoesColaboradores, secoesLista, tituloDaLista } from "@/lib/relatorios-operacional/tabelas";

/**
 * O Exportar dos Relatórios do Operacional: a aba (ou a lista de um número) com os filtros da tela, em PDF, planilha ou
 * CSV. As mesmas leituras da tela, com o mesmo escopo: o técnico exporta só o que é dele.
 *
 * Permissão: Relatórios › Exportar e Relatórios › Visualizar, como no PDF do Cumprimento de prazos.
 * GET /api/relatorios/operacional?aba=&formato=pdf|xlsx|csv&<período e filtros>[&lista=…]
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("relatorios", "exportar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!pode(u.permissoes, "relatorios", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const desligado = await exigirModuloNaApi(u.empresaId, "relatorios");
  if (desligado) return desligado;

  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const agora = new Date();
  const ctx = contextoRelatorio(u, sp, agora);
  const aba = lerAba(sp.aba);
  const lista = lerLista(sp);
  const [nomes, empresa] = await Promise.all([
    nomesDoRelatorio(ctx, lista),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);

  let secoes: SecaoTabela[];
  let titulo: string | null = null;
  if (lista) {
    titulo = tituloDaLista(lista, { colab: nomes.listaColab, tipo: nomes.listaTipo });
    secoes = secoesLista(titulo, await listaDoNumero(ctx, lista, null));
  } else if (aba === "avaliacoes") secoes = secoesAvaliacoes(await painelAvaliacoes(ctx));
  else if (aba === "colaboradores") secoes = secoesColaboradores(await painelColaboradores(ctx));
  else secoes = secoesAtividades(await painelAtividades(ctx));

  const filtros = [
    `Período: ${ctx.filtros.periodo.rotulo}`,
    ...(nomes.cliente ? [`Cliente: ${nomes.cliente}`] : []), ...(nomes.colaborador ? [`Colaborador: ${nomes.colaborador}`] : []), ...(nomes.tipo ? [`Tipo de OS: ${nomes.tipo}`] : []),
  ];
  return respostaTabela(formatoTabelaDaUrl(sp.formato), relatorioTabela(aba, titulo, secoes, filtros, hojeBR(agora)), { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}

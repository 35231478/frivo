import { NextResponse, type NextRequest } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { formatoTabelaDaUrl, type SecaoTabela } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";
import { lerAba, lerLista } from "@/lib/relatorios-operacional/abas";
import { contextoRelatorio } from "@/lib/relatorios-operacional/contexto";
import { painelFormularios, painelPontuacao, respostasParaExportar } from "@/lib/relatorios-operacional/formularios-server";
import { painelMapa } from "@/lib/relatorios-operacional/mapa-server";
import { nomesDoRelatorio } from "@/lib/relatorios-operacional/opcoes-server";
import { listaDoNumero, painelAtividades, painelAvaliacoes, painelColaboradores } from "@/lib/relatorios-operacional/servidor";
import { relatorioTabela, secaoRespostas, secoesAtividades, secoesAvaliacoes, secoesColaboradores, secoesFormularios, secoesLista, secoesMapa, secoesPontuacao, tituloDaLista } from "@/lib/relatorios-operacional/tabelas";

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
  if (!pode(u.permissoes, "relatorios", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação" }, { status: 403 });
  const desligado = await exigirModuloNaApi(u.empresaId, "relatorios");
  if (desligado) return desligado;

  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const agora = new Date();
  const ctx = contextoRelatorio(u, sp, agora);
  const aba = lerAba(sp.aba);
  const lista = lerLista(sp);
  const formato = formatoTabelaDaUrl(sp.formato);
  const [nomes, empresa] = await Promise.all([
    nomesDoRelatorio(ctx, lista),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);

  let secoes: SecaoTabela[];
  let titulo: string | null = null;
  if (lista) {
    titulo = tituloDaLista(lista, { ...nomes, colab: nomes.listaColab, tipo: nomes.listaTipo });
    secoes = secoesLista(titulo, await listaDoNumero(ctx, lista, null));
  } else if (aba === "avaliacoes") secoes = secoesAvaliacoes(await painelAvaliacoes(ctx));
  else if (aba === "colaboradores") secoes = secoesColaboradores(await painelColaboradores(ctx));
  else if (aba === "formularios") {
    const painel = await painelFormularios(ctx, sp.form ?? null);
    secoes = secoesFormularios(painel);
    // A planilha leva as respostas, uma coluna por pergunta; no PDF não caberiam: vai o resumo
    if (formato !== "pdf" && painel.aberto) {
      const respostas = secaoRespostas(await respostasParaExportar(ctx, painel.aberto.chave));
      secoes = formato === "csv" ? [respostas] : [...secoes, respostas];
    }
  } else if (aba === "pontuacao") secoes = secoesPontuacao(await painelPontuacao(ctx));
  else if (aba === "mapa") secoes = secoesMapa(await painelMapa(ctx));
  else secoes = secoesAtividades(await painelAtividades(ctx));

  const filtros = [
    `Período: ${ctx.filtros.periodo.rotulo}`,
    ...(nomes.cliente ? [`Cliente: ${nomes.cliente}`] : []), ...(nomes.colaborador ? [`Colaborador: ${nomes.colaborador}`] : []), ...(nomes.tipo ? [`Tipo de OS: ${nomes.tipo}`] : []),
  ];
  return respostaTabela(formato, relatorioTabela(aba, titulo, secoes, filtros, hojeBR(agora)), { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}

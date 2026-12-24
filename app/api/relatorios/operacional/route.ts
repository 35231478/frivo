import { NextResponse, type NextRequest } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { formatoTabelaDaUrl, type SecaoTabela } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";
import { lerAba, lerLista } from "@/lib/relatorios-operacional/abas";
import { acessoAosRelatorios, podeAbrir } from "@/lib/relatorios-operacional/acesso";
import { painelClimatizacao } from "@/lib/relatorios-operacional/climatizacao-server";
import { contextoRelatorio } from "@/lib/relatorios-operacional/contexto";
import { painelDespesasDaTela } from "@/lib/relatorios-operacional/despesas-server";
import { painelFormularios, painelPontuacao, respostasParaExportar } from "@/lib/relatorios-operacional/formularios-server";
import { painelMapa } from "@/lib/relatorios-operacional/mapa-server";
import { painelOrcamentos } from "@/lib/relatorios-operacional/orcamentos-server";
import { painelOrdens } from "@/lib/relatorios-operacional/ordens-server";
import { painelPrazos } from "@/lib/relatorios-operacional/prazos-server";
import { painelVeiculosDaTela } from "@/lib/relatorios-operacional/veiculos-server";
import { filtrosPorExtenso, nomesDoRelatorio } from "@/lib/relatorios-operacional/opcoes-server";
import { listaDoNumero, painelAtividades, painelAvaliacoes, painelColaboradores } from "@/lib/relatorios-operacional/servidor";
import { nomesDaListaAberta, relatorioTabela, secaoRespostas, secoesAtividades, secoesAvaliacoes, secoesClimatizacao, secoesColaboradores, secoesDespesas, secoesFormularios, secoesLista, secoesMapa, secoesOrcamentos, secoesOrdens, secoesPontuacao, secoesPrazos, secoesVeiculos, tituloDaLista } from "@/lib/relatorios-operacional/tabelas";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * O Exportar dos Relatórios do Operacional: a aba (ou a lista de um número) com os filtros da tela, em PDF, planilha ou
 * CSV. As mesmas leituras da tela, com o mesmo escopo: o técnico exporta só o que é dele.
 *
 * Permissão: Relatórios › Exportar e Relatórios › Visualizar, como no PDF do cliente da aba Prazos. A aba que mostra
 * dado de outro módulo (e a lista dela) pede também a permissão dele (lib/relatorios-operacional/acesso).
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
  const acesso = await acessoAosRelatorios(u);
  if (!podeAbrir(acesso, aba, lista)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const formato = formatoTabelaDaUrl(sp.formato);
  const [nomes, empresa] = await Promise.all([
    nomesDoRelatorio(ctx, lista),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);

  let secoes: SecaoTabela[];
  let titulo: string | null = null;
  if (lista) {
    titulo = tituloDaLista(lista, nomesDaListaAberta(nomes));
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
  else if (aba === "orcamentos") secoes = secoesOrcamentos(await painelOrcamentos(ctx));
  else if (aba === "ordens") secoes = secoesOrdens(await painelOrdens(ctx));
  else if (aba === "prazos") secoes = secoesPrazos(await painelPrazos(ctx));
  else if (aba === "veiculos") secoes = secoesVeiculos(await painelVeiculosDaTela(ctx, acesso.abas.includes("despesas")));
  else if (aba === "despesas") secoes = secoesDespesas(await painelDespesasDaTela(ctx, acesso.abas.includes("orcamentos")));
  else if (aba === "climatizacao") secoes = secoesClimatizacao(await painelClimatizacao(ctx, acesso.pmoc));
  else secoes = secoesAtividades(await painelAtividades(ctx));

  const filtros = filtrosPorExtenso(aba, ctx.filtros.periodo.rotulo, nomes);
  return respostaTabela(formato, relatorioTabela(aba, titulo, secoes, filtros, hojeBR(agora)), { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}

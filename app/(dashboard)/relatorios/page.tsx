import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { janela, lerPaginacao, paginaValida, TAMANHO_OPERACIONAL, um, type ParamsUrl } from "@/lib/listagem";
import { periodoTela } from "@/lib/periodo";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { ListaUrl } from "@/components/listagem/lista-url";
import { RelatoriosClient, type ConteudoRelatorio } from "@/components/relatorios-operacional/relatorios-client";
import { lerAba, lerLista, type RecorteLista } from "@/lib/relatorios-operacional/abas";
import { acessoAosRelatorios, podeAbrir } from "@/lib/relatorios-operacional/acesso";
import { painelClimatizacao } from "@/lib/relatorios-operacional/climatizacao-server";
import { contextoRelatorio, type ContextoRelatorio } from "@/lib/relatorios-operacional/contexto";
import { painelDespesasDaTela } from "@/lib/relatorios-operacional/despesas-server";
import { painelFormularios, painelPontuacao } from "@/lib/relatorios-operacional/formularios-server";
import { painelMapa } from "@/lib/relatorios-operacional/mapa-server";
import { painelOrcamentos } from "@/lib/relatorios-operacional/orcamentos-server";
import { painelOrdens } from "@/lib/relatorios-operacional/ordens-server";
import { painelPrazos } from "@/lib/relatorios-operacional/prazos-server";
import { painelVeiculosDaTela } from "@/lib/relatorios-operacional/veiculos-server";
import { nomesDoRelatorio, opcoesDoRelatorio } from "@/lib/relatorios-operacional/opcoes-server";
import { listaDoNumero, painelAtividades, painelAvaliacoes, painelColaboradores } from "@/lib/relatorios-operacional/servidor";
import { nomesDaListaAberta, tituloDaLista } from "@/lib/relatorios-operacional/tabelas";

export const metadata: Metadata = { title: "Relatórios" };

async function lista(ctx: ContextoRelatorio, r: RecorteLista, sp: ParamsUrl): Promise<ConteudoRelatorio> {
  const pag = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const [dados, nomes] = await Promise.all([listaDoNumero(ctx, r, pag), nomesDoRelatorio(ctx, r)]);
  return { tipo: "lista", qual: r.lista, titulo: tituloDaLista(r, nomesDaListaAberta(nomes)), lista: dados, porPagina: pag.porPagina };
}

/** A aba Prazos traz a tabela das OS: só a página pedida vai para o navegador */
async function prazos(ctx: ContextoRelatorio, sp: ParamsUrl): Promise<ConteudoRelatorio> {
  const { porPagina, pagina: pedida } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const painel = await painelPrazos(ctx);
  const total = painel.linhas.length, pagina = paginaValida(pedida, porPagina, total);
  const { skip, take } = janela(pagina, porPagina);
  return { tipo: "prazos", painel: { ...painel, linhas: painel.linhas.slice(skip, skip + take), total, pagina }, porPagina };
}

/**
 * OPERACIONAL › RELATÓRIOS, como a página Relatórios do Field: uma aba por assunto, o período (abre nos últimos 7 dias) e
 * os filtros no endereço. Todo número abre a lista que o formou (`lista=` no mesmo endereço).
 *
 * Permissão: Relatórios › Visualizar; Relatórios › Exportar libera o PDF e a planilha; a aba que mostra dado de
 * outro módulo pede também a permissão dele (lib/relatorios-operacional/acesso).
 */
export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  const sp = await searchParams;
  const u = (await exigirModuloNaPagina("relatorios")).user;
  if (!pode(u.permissoes, "relatorios", "visualizar", u.role)) redirect("/sem-permissao");
  const ctx = contextoRelatorio(u, sp, new Date());
  const aba = lerAba(sp.aba);
  const r = lerLista(sp);
  const acesso = await acessoAosRelatorios(u);
  if (!podeAbrir(acesso, aba, r)) redirect("/sem-permissao");
  const [opcoes, conteudo] = await Promise.all([
    opcoesDoRelatorio(ctx, aba),
    r ? lista(ctx, r, sp)
      : aba === "avaliacoes" ? painelAvaliacoes(ctx).then((painel) => ({ tipo: "avaliacoes" as const, painel }))
        : aba === "colaboradores" ? painelColaboradores(ctx).then((painel) => ({ tipo: "colaboradores" as const, painel }))
          : aba === "formularios" ? painelFormularios(ctx, um(sp.form) || null).then((painel) => ({ tipo: "formularios" as const, painel }))
            : aba === "pontuacao" ? painelPontuacao(ctx).then((painel) => ({ tipo: "pontuacao" as const, painel }))
              : aba === "mapa" ? painelMapa(ctx).then((painel) => ({ tipo: "mapa" as const, painel }))
                : aba === "orcamentos" ? painelOrcamentos(ctx).then((painel) => ({ tipo: "orcamentos" as const, painel }))
                  : aba === "ordens" ? painelOrdens(ctx).then((painel) => ({ tipo: "ordens" as const, painel }))
                    : aba === "prazos" ? prazos(ctx, sp)
                      : aba === "veiculos" ? painelVeiculosDaTela(ctx, acesso.abas.includes("despesas")).then((painel) => ({ tipo: "veiculos" as const, painel }))
                        : aba === "despesas" ? painelDespesasDaTela(ctx, acesso.abas.includes("orcamentos")).then((painel) => ({ tipo: "despesas" as const, painel }))
                          : aba === "climatizacao" ? painelClimatizacao(ctx, acesso.pmoc).then((painel) => ({ tipo: "climatizacao" as const, painel }))
                      : painelAtividades(ctx).then((painel) => ({ tipo: "atividades" as const, painel })),
  ]);
  // O padrão aparece pelo nome, como no Field; as datas estão nos gráficos e no Exportar
  const periodo = periodoTela(ctx.filtros.periodo);
  if (periodo.tipo === "7d") periodo.rotulo = "Últimos 7 dias";
  // O relatório "Cumprimento de prazos" da página Relatórios do Financeiro: só esta aba, com o topo dos relatórios
  const soPrazos = sp.voltar === "relatorios" && aba === "prazos";
  return (
    <ListaUrl chave="relatorios-operacional" qAtual="" lembrarFiltros={false}>
      {/* Aberta pela página Relatórios do Financeiro: em Cumprimento de prazos, o topo já traz a volta */}
      {sp.voltar === "relatorios" && !soPrazos && (
        <Link href={URL_RELATORIOS} data-voltar className="inline-flex items-center gap-1 mb-2 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden /> Relatórios do Financeiro</Link>
      )}
      <RelatoriosClient soPrazos={soPrazos} aba={aba} abas={acesso.abas} periodo={periodo} opcoes={opcoes} conteudo={conteudo} soDele={!!ctx.soTecnicoId}
        podeExportar={pode(u.permissoes, "relatorios", "exportar", u.role)} abreOs={pode(u.permissoes, "ordens", "visualizar", u.role)} />
    </ListaUrl>
  );
}

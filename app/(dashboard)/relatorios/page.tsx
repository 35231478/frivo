import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { lerPaginacao, TAMANHO_OPERACIONAL, um, type ParamsUrl } from "@/lib/listagem";
import { periodoTela } from "@/lib/periodo";
import { ListaUrl } from "@/components/listagem/lista-url";
import { RelatoriosClient, type ConteudoRelatorio } from "@/components/relatorios-operacional/relatorios-client";
import { lerAba, lerLista, type RecorteLista } from "@/lib/relatorios-operacional/abas";
import { contextoRelatorio, type ContextoRelatorio } from "@/lib/relatorios-operacional/contexto";
import { painelFormularios, painelPontuacao } from "@/lib/relatorios-operacional/formularios-server";
import { painelMapa } from "@/lib/relatorios-operacional/mapa-server";
import { nomesDoRelatorio, opcoesDoRelatorio } from "@/lib/relatorios-operacional/opcoes-server";
import { listaDoNumero, painelAtividades, painelAvaliacoes, painelColaboradores } from "@/lib/relatorios-operacional/servidor";
import { tituloDaLista } from "@/lib/relatorios-operacional/tabelas";

export const metadata: Metadata = { title: "Relatórios" };

async function lista(ctx: ContextoRelatorio, r: RecorteLista, sp: ParamsUrl): Promise<ConteudoRelatorio> {
  const pag = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const [dados, nomes] = await Promise.all([listaDoNumero(ctx, r, pag), nomesDoRelatorio(ctx, r)]);
  return { tipo: "lista", titulo: tituloDaLista(r, { ...nomes, colab: nomes.listaColab, tipo: nomes.listaTipo }), lista: dados, porPagina: pag.porPagina };
}

/**
 * OPERACIONAL › RELATÓRIOS, como a página Relatórios do Field: uma aba por assunto, o período (abre nos últimos 7 dias) e
 * os filtros no endereço. Todo número abre a lista que o formou (`lista=` no mesmo endereço).
 *
 * Permissão: Relatórios › Visualizar (a do Cumprimento de prazos); Relatórios › Exportar libera o PDF e a planilha.
 */
export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  const sp = await searchParams;
  const u = (await exigirModuloNaPagina("relatorios")).user;
  if (!pode(u.permissoes, "relatorios", "visualizar", u.role)) redirect("/sem-permissao");
  const ctx = contextoRelatorio(u, sp, new Date());
  const aba = lerAba(sp.aba);
  const r = lerLista(sp);
  const [opcoes, conteudo] = await Promise.all([
    opcoesDoRelatorio(ctx),
    r ? lista(ctx, r, sp)
      : aba === "avaliacoes" ? painelAvaliacoes(ctx).then((painel) => ({ tipo: "avaliacoes" as const, painel }))
        : aba === "colaboradores" ? painelColaboradores(ctx).then((painel) => ({ tipo: "colaboradores" as const, painel }))
          : aba === "formularios" ? painelFormularios(ctx, um(sp.form) || null).then((painel) => ({ tipo: "formularios" as const, painel }))
            : aba === "pontuacao" ? painelPontuacao(ctx).then((painel) => ({ tipo: "pontuacao" as const, painel }))
              : aba === "mapa" ? painelMapa(ctx).then((painel) => ({ tipo: "mapa" as const, painel }))
                : painelAtividades(ctx).then((painel) => ({ tipo: "atividades" as const, painel })),
  ]);
  // O padrão aparece pelo nome, como no Field; as datas estão nos gráficos e no Exportar
  const periodo = periodoTela(ctx.filtros.periodo);
  if (periodo.tipo === "7d") periodo.rotulo = "Últimos 7 dias";
  return (
    <ListaUrl chave="relatorios-operacional" qAtual="" lembrarFiltros={false}>
      <RelatoriosClient aba={aba} periodo={periodo} opcoes={opcoes} conteudo={conteudo} soDele={!!ctx.soTecnicoId}
        podeExportar={pode(u.permissoes, "relatorios", "exportar", u.role)} abreOs={pode(u.permissoes, "ordens", "visualizar", u.role)} />
    </ListaUrl>
  );
}

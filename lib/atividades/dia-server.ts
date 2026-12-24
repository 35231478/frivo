/**
 * OPERAÇÕES › ATIVIDADES DO DIA (lado do servidor). Quem é do dia e a situação de cada visita vêm da mesma consulta do
 * Início, da Linha do tempo e do Mapa (dadosOperacao); os filtros e as linhas, da lista de Atividades.
 */
import { prisma } from "@/lib/prisma";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { janela, lerPaginacao, paginaValida, um, TAMANHO_OPERACIONAL, type ParamsUrl } from "@/lib/listagem";
import { linhaAtividade, whereAtividades } from "@/lib/atividades/lista";
import { SELECT_ATIVIDADE_LISTA, opcoesDosFiltros } from "@/lib/atividades/lista-server";
import { PARAMS_FILTROS_DIA, lerSituacaoDoDia, ordemDoRoteiro, type VisitaDoDia } from "@/lib/atividades/dia";
import { concluidasDoDia, contagemPorSituacao, situacaoNoPainel } from "@/lib/dashboard/operacao-dia";
import { donosDoTelefone } from "@/lib/clientes/busca-telefone-server";
import { dadosOperacao } from "@/lib/dashboard/visao-geral-server";

export async function carregarAtividadesDoDia(empresaId: string, sp: ParamsUrl, dia: string, agora: Date, quem: QuemVe) {
  const operacao = await dadosOperacao(empresaId, quem, dia, agora);
  const roteiro = ordemDoRoteiro(operacao.atividades, lerSituacaoDoDia(um(sp.situacao)));

  // Os filtros da gaveta valem sobre as visitas do dia (a arquivada também é do dia e conta no resumo)
  const daGaveta = Object.fromEntries(PARAMS_FILTROS_DIA.filter((k) => k !== "situacao").map((k) => [k, sp[k]]));
  const temFiltro = Object.values(daGaveta).some((v) => um(v) !== "");
  const ids = roteiro.map((a) => a.id);
  const [achadas, opcoes] = await Promise.all([
    temFiltro && ids.length
      ? prisma.atividadeOs.findMany({
        where: { AND: [{ id: { in: ids } }, await ignorarAcento("AtividadeOs", empresaId, whereAtividades(empresaId, { ...daGaveta, arquivadas: "1" }, agora, filtroOrdens(quem), await donosDoTelefone(empresaId, um(sp.busca))))] },
        select: { id: true },
      }).then((l) => new Set(l.map((a) => a.id)))
      : null,
    opcoesDosFiltros(empresaId, sp),
  ]);
  const filtradas = achadas ? roteiro.filter((a) => achadas.has(a.id)) : roteiro;

  const { pagina: pedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const pagina = paginaValida(pedida, porPagina, filtradas.length);
  const { skip, take } = janela(pagina, porPagina);
  const daPagina = filtradas.slice(skip, skip + take);
  const detalhes = daPagina.length
    ? await prisma.atividadeOs.findMany({ where: { empresaId, id: { in: daPagina.map((a) => a.id) } }, select: SELECT_ATIVIDADE_LISTA })
    : [];
  const porId = new Map(detalhes.map((a) => [a.id, a]));
  const visitas: VisitaDoDia[] = daPagina.flatMap((a) => {
    const linha = porId.get(a.id);
    return linha ? [{
      ...linhaAtividade(linha),
      situacaoDia: situacaoNoPainel(a.situacao),
      executores: a.tecnicoIds.flatMap((id) => (operacao.tecnicos[id] ? [{ id, ...operacao.tecnicos[id] }] : [])),
      desde: a.desde ?? null,
    }] : [];
  });
  return {
    visitas, total: filtradas.length, pagina, porPagina, opcoes,
    resumo: { ...concluidasDoDia(operacao.atividades), noDia: operacao.atividades.length, contagem: contagemPorSituacao(operacao.atividades) },
  };
}

/**
 * OPERACIONAL › ATIVIDADES (op01, op02): a consulta da lista e da planilha. A regra pura está em lib/atividades/lista.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { janela, lerPaginacao, paginaValida, um, type ParamsUrl, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { linhaAtividade, orderByAtividades, whereAtividades, type LinhaAtividade } from "@/lib/atividades/lista";
import { donosDoTelefone } from "@/lib/clientes/busca-telefone-server";
import { ehPendenciaAtividade } from "@/lib/atividades/pendencias";
import { whereAtividadesEsquecidas } from "@/lib/execucao/andamento-server";
import { whereImpedimentoAberto, whereNaoConcluida } from "@/lib/pausas/servidor";
import { whereVisitaDaEquipeInativa } from "@/lib/equipes/visitas-da-equipe-inativa";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { temModulo } from "@/lib/modulos/servidor";
import { SELECT_OBRA_DA_OS } from "@/lib/projetos/obra-da-visita";
import { CONFIRMACOES_DA_VISITA, wherePelaConfirmacao } from "@/lib/visitas/confirmacao-server";
import { ehSituacaoConfirmacao } from "@/lib/visitas/confirmacao";
import { ativoOuEscolhido, opcaoDoFiltro } from "@/lib/listagem/ativo-ou-escolhido";

export const SELECT_ATIVIDADE_LISTA = {
  id: true, titulo: true, status: true, dataAgendada: true, semHorario: true, duracaoMin: true, arquivadaEm: true, tecnicoId: true,
  tecnico: { select: { nome: true, avatar: true } },
  tipoOs: { select: { nome: true } },
  confirmacoes: CONFIRMACOES_DA_VISITA,
  ordemServico: {
    select: {
      id: true, numero: true, status: true, chamadoNumero: true, descricao: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      unidade: { select: { nome: true, logradouro: true, numero: true, cidade: true, estado: true } },
      projetoVinculo: SELECT_OBRA_DA_OS,
    },
  },
} as const;

/** O filtro da lista e da planilha: os do endereço e, no link das Pendências, a mesma regra que contou o número de lá */
async function whereDaLista(empresaId: string, sp: ParamsUrl, agora: Date, quem: QuemVe | null | undefined) {
  const where = await ignorarAcento("AtividadeOs", empresaId, whereAtividades(empresaId, sp, agora, filtroOrdens(quem), await donosDoTelefone(empresaId, um(sp.busca))));
  const confirmacao = um(sp.confirmacao);
  const ands = ehSituacaoConfirmacao(confirmacao) ? [where, await wherePelaConfirmacao(empresaId, confirmacao, agora)] : [where];
  const p = Array.isArray(sp.pendencia) ? sp.pendencia[0] : sp.pendencia;
  if (!ehPendenciaAtividade(p)) return ands.length > 1 ? { AND: ands } : where;
  const daPendencia = p === "esquecidas" ? await whereAtividadesEsquecidas(empresaId, agora) : p === "impedimento" ? whereImpedimentoAberto(empresaId)
    : p === "equipe_inativa" ? whereVisitaDaEquipeInativa(empresaId, agora) : whereNaoConcluida(empresaId);
  return { AND: [...ands, daPendencia] };
}

export interface OpcoesAtividades { clientes: { value: string; label: string }[]; colaboradores: { value: string; label: string }[]; tiposOs: { value: string; label: string }[]; /** As obras ativas; vazio com o módulo Obras desligado */ projetos: { value: string; label: string }[] }

/** O que os filtros da gaveta oferecem (Atividades e Atividades do dia) */
export async function opcoesDosFiltros(empresaId: string, sp: ParamsUrl): Promise<OpcoesAtividades> {
  const [clientes, colaboradores, tiposOs, projetos] = await Promise.all([
    prisma.cliente.findMany({ where: { empresaId, ...ativoOuEscolhido(sp.clienteId) }, select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" } }),
    // Lote 9: o filtro "Colaborador" é por quem executa (o técnico); antes listava os usuários do sistema e não achava nada
    prisma.tecnico.findMany({ where: { empresaId, ...ativoOuEscolhido(sp.tecnicoId) }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.tipoOs.findMany({ where: { empresaId, ...ativoOuEscolhido(sp.tipoOsId) }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    temModulo(empresaId, "projetos").then((tem) => (tem ? prisma.projeto.findMany({ where: { empresaId, ...ativoOuEscolhido(sp.projetoId) }, select: { id: true, numero: true, titulo: true, ativo: true }, orderBy: { criadoEm: "desc" } }) : [])),
  ]);
  return {
    clientes: opcoesDeClientes(clientes),
    colaboradores: colaboradores.map((u) => opcaoDoFiltro(u.id, u.nome, u.ativo)),
    tiposOs: tiposOs.map((t) => opcaoDoFiltro(t.id, t.nome, t.ativo)),
    projetos: projetos.map((p) => opcaoDoFiltro(p.id, `${p.numero} ${p.titulo}`, p.ativo)),
  };
}

export async function carregarAtividades(empresaId: string, sp: ParamsUrl, agora: Date, quem: QuemVe | null | undefined): Promise<{
  linhas: LinhaAtividade[]; total: number; pagina: number; porPagina: number; opcoes: OpcoesAtividades;
}> {
  const where = await whereDaLista(empresaId, sp, agora, quem);
  const orderBy = orderByAtividades(sp);
  const { pagina: pedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const daPagina = (p: number) => prisma.atividadeOs.findMany({ where, orderBy, select: SELECT_ATIVIDADE_LISTA, ...janela(p, porPagina) });

  const [total, paginaPedida, opcoes] = await Promise.all([
    prisma.atividadeOs.count({ where }),
    daPagina(pedida),
    opcoesDosFiltros(empresaId, sp),
  ]);
  const pagina = paginaValida(pedida, porPagina, total);
  const atividades = pagina === pedida ? paginaPedida : await daPagina(pagina);
  return {
    linhas: atividades.map((a) => linhaAtividade(a, agora)), total, pagina, porPagina, opcoes,
  };
}

/** A planilha: as mesmas linhas, com os mesmos filtros e a mesma ordem (até 5000) */
export async function atividadesParaPlanilha(empresaId: string, sp: ParamsUrl, agora: Date, quem: QuemVe | null | undefined): Promise<LinhaAtividade[]> {
  const where = await whereDaLista(empresaId, sp, agora, quem);
  const atividades = await lerListaInteira((janela) => prisma.atividadeOs.findMany({ where, orderBy: orderByAtividades(sp), select: SELECT_ATIVIDADE_LISTA, ...janela }));
  return atividades.map((a) => linhaAtividade(a, agora));
}

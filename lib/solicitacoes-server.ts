/**
 * As solicitações dos clientes (lado do servidor): a mesma leitura na gaveta da Agenda (GET /api/solicitacoes), na tela
 * Operações › Solicitações e na planilha dela.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { comEscopo, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { janela, lerPaginacao, paginaValida, um, TAMANHO_OPERACIONAL, type ParamsUrl } from "@/lib/listagem";
import { textoUrgenciaCliente } from "@/lib/portal/chamado-urgencia";
import { formatarTelefone } from "@/lib/whatsapp/telefone";
import { separarDescricao } from "@/lib/solicitacoes";
import {
  HISTORICO_RECUSA, lerSituacaoSolicitacao, motivoDaRecusa, whereFiltrosSolicitacoes, whereSituacao,
  type Solicitacao, type SolicitacaoDaLista,
} from "@/lib/solicitacoes-lista";
import { ativoOuEscolhido, opcaoDoFiltro } from "@/lib/listagem/ativo-ou-escolhido";

export const SELECT_SOLICITACAO = {
  id: true, numero: true, chamadoNumero: true, prioridade: true, descricao: true, criadoEm: true,
  urgenciaCliente: true, motivoUrgenciaCliente: true, origem: true,
  cliente: { select: { id: true, nome: true, nomeFantasia: true } },
  unidade: { select: { id: true, nome: true, logradouro: true, numero: true, bairro: true, cidade: true } },
  equipamento: { select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } },
  contatoOrigem: { select: { nome: true, email: true, telefone: true, whatsapp: true } },
  _count: { select: { anexos: true } },
  // Atendimento WhatsApp (PR 4): a conversa de onde a Solicitação nasceu ("Abrir conversa" no cartão)
  whatsappVinculos: { where: { como: "ABRIU" }, take: 1, select: { conversa: { select: { id: true, telefone: true, nomePerfil: true } } } },
} satisfies Prisma.OrdemServicoSelect;

export function montarSolicitacao(s: Prisma.OrdemServicoGetPayload<{ select: typeof SELECT_SOLICITACAO }>): Solicitacao {
  const { texto, contatoQr, viaQr } = separarDescricao(s.descricao);
  const c = s.contatoOrigem;
  const wa = s.origem === "WHATSAPP" ? s.whatsappVinculos[0]?.conversa ?? null : null;
  // Do WhatsApp sem contato do cadastro: quem escreveu (nome do perfil e o número)
  const contatoWa = wa ? [wa.nomePerfil, formatarTelefone(wa.telefone)].filter(Boolean).join(" · ") : null;
  return {
    id: s.id,
    numero: s.chamadoNumero ?? s.numero,
    canal: s.origem === "WHATSAPP" ? "WhatsApp" : viaQr ? "QR Code" : "Portal do cliente",
    conversaId: wa?.id ?? null,
    prioridade: s.prioridade,
    // Rodada 2 (C): a urgência que o CLIENTE informou, com o motivo ("Urgente — Equipamento parado"); null nos antigos
    urgenciaCliente: textoUrgenciaCliente(s.urgenciaCliente, s.motivoUrgenciaCliente),
    descricao: texto,
    criadoEm: s.criadoEm.toISOString(),
    cliente: nomeExibido(s.cliente),
    endereco: s.unidade
      ? [s.unidade.nome, [s.unidade.logradouro, s.unidade.numero].filter(Boolean).join(", "), s.unidade.bairro, s.unidade.cidade].filter(Boolean).join(" — ")
      : null,
    equipamento: s.equipamento ? nomeDoEquipamento(s.equipamento) : null,
    contato: c ? [c.nome, c.telefone ?? c.whatsapp, c.email].filter(Boolean).join(" · ") : contatoQr ?? contatoWa,
    fotos: s._count.anexos,
  };
}

const SELECT_DA_LISTA = {
  ...SELECT_SOLICITACAO,
  status: true,
  tipoOs: { select: { nome: true } },
  responsavel: { select: { nome: true } },
  atividades: { where: { dataAgendada: { not: null } }, orderBy: { dataAgendada: "asc" }, take: 1, select: { dataAgendada: true } },
  historico: { where: { detalhes: { startsWith: HISTORICO_RECUSA } }, orderBy: { criadoEm: "desc" }, take: 1, select: { detalhes: true, criadoEm: true, usuario: { select: { nome: true } } } },
} satisfies Prisma.OrdemServicoSelect;

function linhaDaLista(s: Prisma.OrdemServicoGetPayload<{ select: typeof SELECT_DA_LISTA }>): SolicitacaoDaLista {
  const h = s.status === "CANCELADA" ? s.historico[0] : undefined;
  return {
    ...montarSolicitacao(s),
    clienteId: s.cliente.id,
    situacao: s.status === "AGUARDANDO_ATENDIMENTO" ? "PENDENTE" : h ? "RECUSADA" : "ACEITA",
    tipoOs: s.tipoOs?.nome ?? null,
    responsavel: s.responsavel?.nome ?? null,
    agendadaPara: s.atividades[0]?.dataAgendada?.toISOString() ?? null,
    recusa: h ? { por: h.usuario.nome, em: h.criadoEm.toISOString(), motivo: motivoDaRecusa(h.detalhes) } : null,
  };
}

/** Por empresa, "Ver só os próprios" (COM-1), a situação e os filtros da gaveta */
async function whereDaLista(empresaId: string, sp: ParamsUrl, quem: QuemVe, situacao = lerSituacaoSolicitacao(um(sp.situacao))) {
  const filtros = await ignorarAcento("OrdemServico", empresaId, whereFiltrosSolicitacoes(sp));
  return comEscopo({ AND: [{ empresaId }, whereSituacao(situacao), filtros] }, filtroOrdens(quem));
}
const ORDEM = [{ criadoEm: "desc" }, { id: "asc" }] satisfies Prisma.OrdemServicoOrderByWithRelationInput[];

export async function carregarSolicitacoes(empresaId: string, sp: ParamsUrl, quem: QuemVe) {
  const where = await whereDaLista(empresaId, sp, quem);
  const { pagina: pedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const [total, pendentes, clientes, tiposOs, responsaveis] = await Promise.all([
    prisma.ordemServico.count({ where }),
    prisma.ordemServico.count({ where: await whereDaLista(empresaId, {}, quem, "PENDENTE") }),
    prisma.cliente.findMany({ where: { empresaId, ...ativoOuEscolhido(sp.clienteId) }, select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" } }),
    prisma.tipoOs.findMany({ where: { empresaId, ...ativoOuEscolhido(sp.tipoOsId) }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.usuario.findMany({ where: { empresaId, ...ativoOuEscolhido(sp.responsavelId), ordensResponsavel: { some: whereSituacao("todas") } }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const pagina = paginaValida(pedida, porPagina, total);
  const linhas = await prisma.ordemServico.findMany({ where, orderBy: ORDEM, select: SELECT_DA_LISTA, ...janela(pagina, porPagina) });
  // A do link (`id`) abre mesmo fora da página ou do filtro, se a pessoa pode vê-la
  const id = um(sp.id);
  const doLink = id && !linhas.some((l) => l.id === id)
    ? await prisma.ordemServico.findFirst({ where: comEscopo({ empresaId, id, ...whereSituacao("todas") }, filtroOrdens(quem)), select: SELECT_DA_LISTA })
    : null;
  return {
    linhas: linhas.map(linhaDaLista), doLink: doLink ? linhaDaLista(doLink) : null, total, pendentes, pagina, porPagina,
    opcoes: {
      clientes: opcoesDeClientes(clientes),
      tiposOs: tiposOs.map((t) => opcaoDoFiltro(t.id, t.nome, t.ativo)),
      responsaveis: responsaveis.map((u) => opcaoDoFiltro(u.id, u.nome, u.ativo)),
    },
  };
}

/** A planilha: as mesmas linhas, com os mesmos filtros e a mesma ordem */
export async function solicitacoesParaPlanilha(empresaId: string, sp: ParamsUrl, quem: QuemVe): Promise<SolicitacaoDaLista[]> {
  const where = await whereDaLista(empresaId, sp, quem);
  const todas = await lerListaInteira((j) => prisma.ordemServico.findMany({ where, orderBy: ORDEM, select: SELECT_DA_LISTA, ...j }));
  return todas.map(linhaDaLista);
}

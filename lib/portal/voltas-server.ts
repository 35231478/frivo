import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cancelarOs, statusHttp } from "@/lib/acoes-massa/regras";
import { erroDoComentario, TEXTO_MAX_COMENTARIO } from "@/lib/os/ficha/comentarios-externos";
import { agendarPush, notificarComentarioCorrigido, notificarCancelamentoPortal, notificarPedidoRetirado } from "@/lib/push/eventos";
import { autorDoSistema } from "@/lib/pedido-cliente/portal-server";
import {
  bloqueioDoCancelamento, dentroDoPrazoDoComentario, MOTIVO_CANCELAR_MAX, MSG_CHAMADO_EM_ATENDIMENTO, MSG_COMENTARIO_DE_OUTRO, MSG_PEDIDO_JA_CONFERIDO,
  MSG_PRAZO_COMENTARIO, STATUS_ANTES_DO_SERVICO,
} from "@/lib/portal/voltas";

/**
 * O cliente desfaz no portal o que ele mesmo fez (as regras em ./voltas). As rotas conferem a sessão, o módulo e a
 * permissão; aqui, o registro é sempre do cliente da sessão. O histórico pede um usuário: como no chamado novo, o gestor
 * mais antigo é só o dono técnico da linha (o texto diz que foi o cliente).
 */
export interface ContatoDoPortal {
  id: string; nome: string; empresaId: string; clienteId: string;
  /** As OS que o contato vê (escopoDasOs): os locais dele e, sem "Ver OS", só os chamados que abriu */
  escopo: Prisma.OrdemServicoWhereInput;
}
type Falha = { ok: false; status: number; erro: string };
const falha = (status: number, erro: string): Falha => ({ ok: false, status, erro });
const SEM_AUTOR = "Não foi possível registrar agora. Fale com a empresa.";

/** O que decide o cancelamento, lido da OS (a página mostra o botão; a rota confere de novo) */
export const SELECT_PARA_CANCELAR = {
  id: true, origem: true, status: true, contatoOrigemId: true,
  atividades: { select: { status: true, iniciadaEm: true, _count: { select: { avisosCliente: true } } } },
} as const;

export async function bloqueioDoChamado(contato: Pick<ContatoDoPortal, "id" | "empresaId" | "clienteId" | "escopo">, osId: string): Promise<{ existe: boolean; bloqueio: string | null }> {
  const os = await prisma.ordemServico.findFirst({ where: { AND: [{ id: osId, empresaId: contato.empresaId, clienteId: contato.clienteId }, contato.escopo] }, select: SELECT_PARA_CANCELAR });
  if (!os) return { existe: false, bloqueio: null };
  return { existe: true, bloqueio: bloqueioDoCancelamento({ ...os, atividades: os.atividades.map((a) => ({ status: a.status, iniciadaEm: a.iniciadaEm, avisos: a._count.avisosCliente })) }, contato.id) };
}

/** O cliente cancela o chamado que abriu, enquanto ninguém saiu para atender. A OS fica "Cancelada", com o motivo. */
export async function cancelarChamadoDoPortal(contato: ContatoDoPortal, osId: string, motivoBruto: unknown): Promise<Falha | { ok: true }> {
  const { existe, bloqueio } = await bloqueioDoChamado(contato, osId);
  if (!existe) return falha(404, "Chamado não encontrado. Atualize a página.");
  if (bloqueio) return falha(409, bloqueio);
  const autor = await autorDoSistema(contato.empresaId);
  if (!autor) return falha(409, SEM_AUTOR);
  const motivo = typeof motivoBruto === "string" ? motivoBruto.trim().slice(0, MOTIVO_CANCELAR_MAX) : "";
  const r = await cancelarOs(osId, {
    empresaId: contato.empresaId, usuarioId: autor, usuarioNome: contato.nome, motivo: `cancelado pelo cliente no portal (${contato.nome})${motivo ? `: ${motivo}` : ""}`,
  }, {
    // A mesma condição dentro da gravação: o técnico pode ter saído entre a leitura e o clique
    enquanto: {
      where: {
        contatoOrigemId: contato.id, status: { in: [...STATUS_ANTES_DO_SERVICO] },
        atividades: { none: { OR: [{ iniciadaEm: { not: null } }, { status: { in: ["EM_ANDAMENTO", "CONCLUIDA"] } }, { avisosCliente: { some: {} } }] } },
      },
      motivo: MSG_CHAMADO_EM_ATENDIMENTO,
    },
  });
  if (!r.ok) return falha(statusHttp(r), r.codigo === "bloqueado" && r.motivo !== MSG_CHAMADO_EM_ATENDIMENTO ? "Este chamado já foi faturado. Para cancelar, fale com a empresa." : r.motivo);
  agendarPush(() => notificarCancelamentoPortal(contato.empresaId, osId, motivo));
  return { ok: true };
}

/** O cliente corrige o texto do PRÓPRIO comentário em até 15 minutos. O de antes fica no histórico da OS. */
export async function corrigirComentarioDoPortal(contato: ContatoDoPortal, osId: string, comentarioId: string, textoBruto: unknown, agora: Date = new Date()): Promise<Falha | { ok: true }> {
  const c = await prisma.osComentarioExterno.findFirst({
    where: { id: comentarioId, ordemServicoId: osId, empresaId: contato.empresaId, ordemServico: { AND: [{ clienteId: contato.clienteId }, contato.escopo] } },
    select: { id: true, texto: true, criadoEm: true, doCliente: true, contatoClienteId: true, ordemServico: { select: { status: true } }, anexos: { select: { tamanho: true } } },
  });
  if (!c) return falha(404, "Comentário não encontrado. Atualize a página.");
  if (!c.doCliente || c.contatoClienteId !== contato.id) return falha(403, MSG_COMENTARIO_DE_OUTRO);
  if (c.ordemServico.status === "CANCELADA") return falha(409, "Este chamado foi cancelado e não recebe mais respostas.");
  if (!dentroDoPrazoDoComentario(c.criadoEm, agora)) return falha(409, MSG_PRAZO_COMENTARIO);
  const texto = typeof textoBruto === "string" ? textoBruto.trim().slice(0, TEXTO_MAX_COMENTARIO + 1) : "";
  const erro = erroDoComentario(texto, c.anexos);
  if (erro) return falha(400, erro);
  if (texto === c.texto) return { ok: true };
  const autor = await autorDoSistema(contato.empresaId);
  const mudou = await prisma.$transaction(async (tx) => {
    // O texto lido é a condição: duas correções ao mesmo tempo não perdem o texto de antes no histórico
    const { count } = await tx.osComentarioExterno.updateMany({ where: { id: c.id, texto: c.texto }, data: { texto, editadoEm: agora } });
    if (!count) return false;
    if (autor) await tx.osHistorico.create({ data: { ordemServicoId: osId, usuarioId: autor, acao: "Resposta do cliente corrigida (portal)", detalhes: `${contato.nome}. Antes: ${c.texto || "só anexo"}` } });
    return true;
  });
  if (!mudou) return falha(409, "O comentário mudou em outra janela. Atualize a página.");
  agendarPush(() => notificarComentarioCorrigido(contato.empresaId, osId, c.id, texto, agora));
  return { ok: true };
}

export const ACAO_PEDIDO_RETIRADO = "Pedido de compra do portal retirado pelo cliente";

/** O cliente retira o pedido de compra que ainda está em conferência. Nada foi ligado: os serviços voltam a aguardar. */
export async function retirarPedidoDoPortal(contato: Omit<ContatoDoPortal, "escopo">, pedidoId: string): Promise<Falha | { ok: true }> {
  const p = await prisma.pedidoCliente.findFirst({
    where: { id: pedidoId, empresaId: contato.empresaId, clienteId: contato.clienteId, origem: "PORTAL" },
    select: { id: true, numero: true, situacao: true, osPropostas: true, orcamentosPropostos: true },
  });
  if (!p) return falha(404, "Pedido não encontrado. Atualize a página.");
  if (p.situacao === "RETIRADO") return { ok: true };
  const autor = await autorDoSistema(contato.empresaId);
  const retirou = await prisma.$transaction(async (tx) => {
    // Só sai da conferência uma vez: se o escritório confirmar antes, a retirada é recusada
    const { count } = await tx.pedidoCliente.updateMany({ where: { id: p.id, situacao: "CONFERIR" }, data: { situacao: "RETIRADO", conferidoEm: new Date(), conferidoPorId: null } });
    if (!count) return false;
    const detalhes = `nº ${p.numero} · por ${contato.nome}`;
    const donos = { empresaId: contato.empresaId, clienteId: contato.clienteId };
    if (autor && p.osPropostas.length) {
      const oss = await tx.ordemServico.findMany({ where: { id: { in: p.osPropostas }, ...donos }, select: { id: true } });
      if (oss.length) await tx.osHistorico.createMany({ data: oss.map((o) => ({ ordemServicoId: o.id, usuarioId: autor, acao: ACAO_PEDIDO_RETIRADO, detalhes })) });
    }
    if (p.orcamentosPropostos.length) {
      const orcs = await tx.orcamento.findMany({ where: { id: { in: p.orcamentosPropostos }, ...donos }, select: { id: true } });
      if (orcs.length) await tx.orcamentoEvento.createMany({ data: orcs.map((o) => ({ empresaId: contato.empresaId, orcamentoId: o.id, tipo: "PEDIDO_CLIENTE", detalhe: `${ACAO_PEDIDO_RETIRADO} ${detalhes}` })) });
    }
    return true;
  });
  if (!retirou) return falha(409, MSG_PEDIDO_JA_CONFERIDO);
  agendarPush(() => notificarPedidoRetirado(contato.empresaId, p.id));
  return { ok: true };
}

/**
 * TROCAR O CLIENTE DA OS (24/12): a OS aberta no cliente errado se corrige nela mesma, em "Editar a OS", como no Field.
 * Antes a saída era cancelar, duplicar e escolher o cliente de novo, e a OS perdia número, visitas e histórico.
 *
 *  - Só enquanto nada do cliente antigo está na OS: `motivoNaoTrocarCliente` diz o que impede.
 *  - O que é do cliente antigo sai: local, contrato, contato, pedido e equipamentos só vinculados (nada feito neles).
 *  - Todo link já enviado (relatório da OS e das atividades, link curto, pedido de assinatura) deixa de abrir: quem
 *    recebeu a OS por engano não vê os dados do outro cliente.
 *  - Tudo na mesma transação e no histórico, com o antes e o depois.
 */
import { randomBytes, randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ACAO_COMPARTILHADA } from "@/lib/os/ficha/compartilhar";
import { novoTokenRelatorio } from "@/lib/relatorio-atividade-link";

type Db = Prisma.TransactionClient | typeof prisma;

export class ErroTrocaDeCliente extends Error {}

const SAIDA = "Para outro cliente, cancele esta OS e use Clonar OS.";

/** Por que esta OS não troca de cliente, ou null. A trava de OS assinada, faturada ou com nota vem antes, na rota */
export async function motivoNaoTrocarCliente(empresaId: string, osId: string, db: Db = prisma): Promise<string | null> {
  const os = await db.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: {
      status: true, origem: true, canalAbertura: true, garantiaDeOsId: true, orcamentoOrigemId: true,
      atividades: { select: { id: true, status: true } }, projetoVinculo: { select: { id: true } },
      _count: { select: { orcamentos: true, orcamentosNascidos: true, pmocExecucoes: true, pmocOcorrencias: true, pmocOcorrenciasCorretivas: true, retornosAtendidos: true, comentariosExternos: true, equipamentosRemovidos: true } },
    },
  });
  if (!os) return "Registro não encontrado. Atualize a página.";
  // A visita concluída vem antes: reabrir a OS não resolveria, e a pessoa só descobriria depois de reabrir
  if (os.atividades.some((a) => a.status === "CONCLUIDA")) return `Há visita concluída neste cliente. ${os.status === "CANCELADA" ? "Para outro cliente, use Clonar OS." : SAIDA}`;
  if (os.status === "CONCLUIDA" || os.status === "CANCELADA") return "OS concluída ou cancelada não troca de cliente. Reabra a OS antes.";
  const n = os._count;
  if (os.canalAbertura || os.origem === "PORTAL_CLIENTE") return `O próprio cliente abriu esta OS. ${SAIDA}`;
  if (os.orcamentoOrigemId || n.orcamentos || n.orcamentosNascidos) return `A OS está ligada a orçamento deste cliente. ${SAIDA}`;
  if (os.origem === "RECORRENTE" || n.pmocExecucoes || n.pmocOcorrencias || n.pmocOcorrenciasCorretivas) return `A OS veio do contrato ou do PMOC deste cliente. ${SAIDA}`;
  if (os.projetoVinculo) return `A OS está em uma obra deste cliente. ${SAIDA}`;
  if (os.garantiaDeOsId || n.retornosAtendidos) return `A OS atende garantia ou retorno deste cliente. ${SAIDA}`;
  if (n.comentariosExternos) return `Há conversa com este cliente na OS. ${SAIDA}`;
  if (n.equipamentosRemovidos || await temRegistroEmEquipamento(db, osId)) return `Há atendimento registrado em equipamento deste cliente. ${SAIDA}`;
  return null;
}

/** Algo já feito em um equipamento da OS: marcado, com resposta, foto, material ou anexo */
async function temRegistroEmEquipamento(db: Db, osId: string): Promise<boolean> {
  const daOs = { atividade: { ordemServicoId: osId } };
  const contagens = await Promise.all([
    db.atividadeEquipamento.count({ where: { ...daOs, OR: [{ feito: true }, { limpezaIniciadaEm: { not: null } }, { situacao: { not: null } }, { observacao: { not: null } }, { necessidade: { not: null } }] } }),
    db.checklistResposta.count({ where: daOs }),
    db.respostaFormularioEquipamento.count({ where: daOs }),
    db.fotoAtendimento.count({ where: daOs }),
    db.atividadeMaterial.count({ where: { ...daOs, equipamentoId: { not: null } } }),
    db.osAnexo.count({ where: { ordemServicoId: osId, equipamentoId: { not: null } } }),
    db.servicoAdicional.count({ where: { ordemServicoId: osId } }),
  ]);
  return contagens.some((c) => c > 0);
}

/** O que a tela mostra antes de salvar: se dá para trocar e o que a troca leva junto */
export async function previaDaTroca(empresaId: string, osId: string): Promise<{ motivo: string | null; equipamentos: number; linkEnviado: boolean }> {
  const daOs = { ordemServicoId: osId };
  const [motivo, vinculos, links, aceite, compartilhada] = await Promise.all([
    motivoNaoTrocarCliente(empresaId, osId),
    prisma.atividadeEquipamento.findMany({ where: { atividade: daOs }, select: { equipamentoId: true }, distinct: ["equipamentoId"] }),
    prisma.relatorioLink.count({ where: { empresaId, atividade: daOs, canceladoEm: null } }),
    prisma.osAceite.count({ where: { ...daOs, empresaId, enviadoEm: { not: null } } }),
    prisma.osHistorico.count({ where: { ...daOs, acao: ACAO_COMPARTILHADA } }),
  ]);
  return { motivo, equipamentos: vinculos.length, linkEnviado: links + aceite + compartilhada > 0 };
}

/**
 * Tira da OS o que é do cliente antigo e cancela os links, dentro da transação que grava o cliente novo. O contrato é o
 * escolhido na tela, já conferido. Devolve quantos equipamentos saíram.
 */
export async function soltarDoClienteAntigo(tx: Prisma.TransactionClient, o: { empresaId: string; usuarioId: string; osId: string; contratoId: string | null }): Promise<number> {
  const { empresaId, usuarioId, osId, contratoId } = o;
  // Conferido de novo aqui dentro: a visita pode ter sido concluída enquanto a gaveta estava aberta
  const motivo = await motivoNaoTrocarCliente(empresaId, osId, tx);
  if (motivo) throw new ErroTrocaDeCliente(motivo);
  const atividades = (await tx.atividadeOs.findMany({ where: { ordemServicoId: osId, empresaId }, select: { id: true } })).map((a) => a.id);
  const saiu = await tx.atividadeEquipamento.findMany({ where: { atividadeId: { in: atividades } }, select: { equipamentoId: true }, distinct: ["equipamentoId"] });
  await tx.atividadeEquipamento.deleteMany({ where: { atividadeId: { in: atividades } } });
  await tx.relatorioLink.updateMany({ where: { empresaId, atividadeId: { in: atividades }, canceladoEm: null }, data: { canceladoEm: new Date(), canceladoPorId: usuarioId } });
  for (const id of atividades) await tx.atividadeOs.update({ where: { id }, data: { tokenRelatorio: novoTokenRelatorio() } });
  for (const r of await tx.relatorioOs.findMany({ where: { empresaId, ordemServicoId: osId }, select: { id: true } }))
    await tx.relatorioOs.update({ where: { id: r.id }, data: { tokenPublico: randomUUID(), contratoId } });
  // O pedido de assinatura recomeça: endereço novo e nenhum envio (o que já foi enviado segue no histórico)
  for (const a of await tx.osAceite.findMany({ where: { empresaId, ordemServicoId: osId, situacao: "PENDENTE" }, select: { id: true } }))
    await tx.osAceite.update({ where: { id: a.id }, data: { token: randomBytes(24).toString("base64url"), contatoId: null, enviadoEm: null, enviadoCanal: null, enviadoPara: null, envios: 0 } });
  return saiu.length;
}

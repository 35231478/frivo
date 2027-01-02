/**
 * D-80: a OS cancelada guarda o que o técnico fez, sem sinal, antes da hora do cancelamento. Ela não reabre, não é cobrada
 * e não baixa estoque (lib/execucao/materiais-campo). O histórico da OS e o sino avisam o escritório, que decide: reabrir
 * ou manter cancelada. O que foi feito depois do cancelamento segue recusado (MSG_OS_CANCELADA).
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { arred } from "@/lib/estoque/regras";

export const ACAO_ANTES_DO_CANCELAMENTO = "Serviço feito antes do cancelamento";

/** Quando a OS foi cancelada, pela linha do histórico que todo cancelamento grava; null = não se sabe */
export async function horaDoCancelamento(osId: string): Promise<Date | null> {
  const l = await prisma.osHistorico.findFirst({
    where: { ordemServicoId: osId, acao: { not: "Status da atividade alterado" }, OR: [{ detalhes: { contains: "→ CANCELADA" } }, { acao: "OS cancelada" }] }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true },
  });
  return l?.criadoEm ?? null;
}

const n = (q: number, um: string, varios: string) => (q ? [`${q} ${q === 1 ? um : varios}`] : []);
const lista = (x: string[]) => (x.length > 1 ? `${x.slice(0, -1).join(", ")} e ${x[x.length - 1]}` : x[0] ?? "");

/** A linha da visita no histórico da OS, com o que está guardado até agora. Devolve true quando ela nasceu neste envio. */
export async function registrarFeitoAntesDoCancelamento(p: { empresaId: string; usuarioId: string; atividadeId: string }): Promise<boolean> {
  const a = await prisma.atividadeOs.findFirst({
    where: { id: p.atividadeId, empresaId: p.empresaId },
    select: { titulo: true, status: true, iniciadaEm: true, concluidaEm: true, ordemServicoId: true, ordemServico: { select: { status: true } } },
  });
  const cancelada = a?.ordemServico.status === "CANCELADA" ? await horaDoCancelamento(a.ordemServicoId) : null;
  if (!a || !cancelada) return false;
  const daVisita = { empresaId: p.empresaId, atividadeId: p.atividadeId };
  const [fotosEq, fotosOs, respostas, assinou, materiais] = await Promise.all([
    prisma.fotoAtendimento.count({ where: daVisita }),
    prisma.osAnexo.count({ where: { atividadeId: p.atividadeId, ordemServico: { empresaId: p.empresaId } } }),
    prisma.checklistResposta.count({ where: daVisita }),
    prisma.osAceite.count({ where: { ...daVisita, situacao: "CONFIRMADO" } }),
    prisma.atividadeMaterial.findMany({ where: { ...daVisita, removidoEm: null }, select: { quantidade: true, baixado: true, osMaterialId: true, produtoId: true, doCliente: true } }),
  ]);
  const semBaixa = materiais.filter((m) => m.produtoId && !m.doCliente && !m.osMaterialId && arred(Number(m.quantidade) - Number(m.baixado)) > 0).length;
  const dia = chaveDiaBR(cancelada);
  const hora = (d: Date) => (chaveDiaBR(d) === dia ? `às ${horaBR(d)}` : `em ${formatarData(d, "dd/MM")} às ${horaBR(d)}`);
  const visita = [a.iniciadaEm && `iniciada ${hora(a.iniciadaEm)}`, a.status === "CONCLUIDA" && a.concluidaEm ? `concluída ${hora(a.concluidaEm)}` : "sem conclusão"].filter((x): x is string => !!x);
  const guardado = [...n(fotosEq + fotosOs, "foto", "fotos"), ...n(respostas, "resposta", "respostas"), ...n(materiais.length, "material", "materiais"), ...(assinou ? ["a assinatura do cliente"] : [])];
  const inicio = `"${a.titulo}": `;
  const detalhes = `${inicio}${lista(visita)}, antes do cancelamento de ${formatarData(cancelada, "dd/MM")} às ${horaBR(cancelada)}.${guardado.length ? ` Guardado: ${lista(guardado)}.` : ""}${semBaixa ? " Material sem baixa no estoque e sem cobrança." : ""} A OS continua cancelada.`;
  // Uma linha por visita e cancelamento: o dia chega em vários envios, e a linha acompanha
  const linha = await prisma.osHistorico.findFirst({
    where: { ordemServicoId: a.ordemServicoId, usuarioId: p.usuarioId, acao: ACAO_ANTES_DO_CANCELAMENTO, detalhes: { startsWith: inicio }, criadoEm: { gte: cancelada } }, select: { id: true, detalhes: true },
  });
  if (linha) { if (linha.detalhes !== detalhes) await prisma.osHistorico.update({ where: { id: linha.id }, data: { detalhes } }); return false; }
  await prisma.osHistorico.create({ data: { ordemServicoId: a.ordemServicoId, usuarioId: p.usuarioId, acao: ACAO_ANTES_DO_CANCELAMENTO, detalhes, criadoEm: new Date() } });
  return true;
}

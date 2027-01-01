import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { osJaFaturada } from "@/lib/faturamento-os";
import { marcaDeConclusao } from "@/lib/os/conclusao-atividade";
import { marcaDeInicio } from "@/lib/tecnico/andamento";
import { MOTIVO_REABERTA, PREFIXO_REABERTURA } from "@/lib/pausas/regras";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { ROTULO_ESTADO_ATIVIDADE } from "@/lib/os/estado-atividade";
import {
  MSG_ATIVIDADE_NAO_CONCLUIDA, MSG_NADA_CONCLUIDO, impedimentosDaReabertura, textoDescartados,
  type FatosReabrir, type ImpedimentoReabrir,
} from "@/lib/os/reabrir";

/**
 * REABRIR OS no servidor (as regras e as mensagens estão em lib/os/reabrir.ts). A rota confere a permissão
 * (ordens.reabrir), o escopo e o motivo; aqui ficam os fatos do banco, o descarte e a reabertura.
 */

/** Nota que conta como emitida (ou a caminho): a mesma regra da trava de edição (lib/os/trava-edicao-server) */
const NOTA_VIVA = { notIn: ["REJEITADO", "CANCELADO", "INTERROMPIDO"] };

export interface AlvoReabertura {
  os: { id: string; numero: string; status: string; statusManual: boolean };
  /** A atividade a reabrir; null = OS concluída à mão sem atividade concluída (só a OS volta) */
  atividade: { id: string; titulo: string; status: string; iniciadaEm: Date | null; concluidaEm: Date | null } | null;
}

/**
 * O que reabrir: a atividade pedida (precisa estar concluída) ou, sem ela, a última atividade concluída da OS.
 * OS concluída à mão sem atividade concluída: só a OS. Sem nada concluído: erro.
 */
export async function alvoDaReabertura(osId: string, empresaId: string, atividadeId?: string | null): Promise<AlvoReabertura | { erro: string; status: number }> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true, numero: true, status: true, statusManual: true } });
  if (!os) return { erro: "Registro não encontrado. Atualize a página.", status: 404 };
  const sel = { id: true, titulo: true, status: true, iniciadaEm: true, concluidaEm: true } as const;
  if (atividadeId) {
    const atividade = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ordemServicoId: osId, empresaId }, select: sel });
    if (!atividade) return { erro: "Registro não encontrado. Atualize a página.", status: 404 };
    if (atividade.status !== "CONCLUIDA") return { erro: MSG_ATIVIDADE_NAO_CONCLUIDA, status: 409 };
    return { os, atividade };
  }
  const atividade = await prisma.atividadeOs.findFirst({
    where: { ordemServicoId: osId, empresaId, status: "CONCLUIDA" },
    orderBy: [{ concluidaEm: { sort: "desc", nulls: "last" } }, { atualizadoEm: "desc" }],
    select: sel,
  });
  if (atividade) return { os, atividade };
  if (os.status === "CONCLUIDA") return { os, atividade: null };
  return { erro: MSG_NADA_CONCLUIDO, status: 409 };
}

/** Os fatos do banco que decidem a reabertura (cada um vira um impedimento em lib/os/reabrir.ts) */
export async function fatosDaReabertura(osId: string, atividadeId: string | null): Promise<FatosReabrir> {
  const [relatorio, envio, link, os, fatura, lancamentos] = await Promise.all([
    // Relatório da atividade ou o geral da OS que já saiu do rascunho (enviado, aprovado, reprovado)
    prisma.relatorioOs.findFirst({
      where: { ordemServicoId: osId, status: { not: "RASCUNHO" }, OR: [{ escopo: "GERAL" }, ...(atividadeId ? [{ escopo: "ATIVIDADE" as const, atividadeId }] : [])] },
      orderBy: { atualizadoEm: "desc" },
      // Relatório único (d): o número mostrado é o da OS (o REL-n fica só no banco)
      select: { atualizadoEm: true, ordemServico: { select: { numero: true } } },
    }),
    // O relatório da atividade mandado ao cliente (WhatsApp/e-mail, à mão ou automático); o que falhou não conta
    atividadeId ? prisma.relatorioEnvio.findFirst({
      where: { atividadeId, situacao: { not: "FALHOU" } },
      orderBy: { criadoEm: "desc" },
      select: { criadoEm: true, destino: true, destinatarioNome: true },
    }) : null,
    // O link do relatório da atividade que alguém de fora já abriu (compartilhado à mão)
    atividadeId ? prisma.relatorioLink.findFirst({
      where: { atividadeId, canceladoEm: null, abertoEm: { not: null } },
      orderBy: { abertoEm: "desc" },
      select: { abertoEm: true },
    }) : null,
    prisma.ordemServico.findUnique({
      where: { id: osId },
      select: { aceite: { select: { situacao: true, nome: true, confirmadoEm: true, enviadoEm: true, enviadoCanal: true, envios: true } } },
    }),
    osJaFaturada(osId),
    prisma.comissaoLancamento.findMany({
      where: { comissao: { ordemServicoId: osId } },
      select: { valor: true, fechamentoId: true, comissaoId: true, comissao: { select: { beneficiarioNome: true } } },
    }),
  ]);
  const nota = await prisma.notaFiscal.findFirst({
    where: { status: NOTA_VIVA, OR: [{ ordemServicoId: osId }, ...(fatura ? [{ medicaoId: fatura.id }] : [])] },
    orderBy: { criadoEm: "desc" },
    select: { numero: true },
  });

  // Comissão liberada: o saldo dos lançamentos de cada comissão da OS (liberação menos estorno) acima de zero, ou
  // um lançamento que já entrou num fechamento
  const porComissao = new Map<string, { saldo: number; nome: string; fechado: boolean }>();
  for (const l of lancamentos) {
    const c = porComissao.get(l.comissaoId) ?? { saldo: 0, nome: l.comissao.beneficiarioNome, fechado: false };
    c.saldo += Number(l.valor);
    c.fechado ||= !!l.fechamentoId;
    porComissao.set(l.comissaoId, c);
  }
  const liberadas = [...porComissao.values()].filter((c) => c.saldo > 0.004 || c.fechado);
  const comissaoLiberada = liberadas.length
    ? { valor: Math.round(liberadas.reduce((s, c) => s + Math.max(c.saldo, 0), 0) * 100) / 100, pessoas: [...new Set(liberadas.map((c) => c.nome))] }
    : null;

  const relatorioEnviado = relatorio
    ? { numero: relatorio.ordemServico.numero, quando: relatorio.atualizadoEm.toISOString(), destino: null }
    : envio
      ? { numero: null, quando: envio.criadoEm.toISOString(), destino: envio.destinatarioNome || envio.destino }
      : link
        ? { numero: null, quando: link.abertoEm!.toISOString(), destino: null }
        : null;

  const a = os?.aceite;
  return {
    relatorioEnviado,
    aceite: a ? { ...a, confirmadoEm: a.confirmadoEm?.toISOString() ?? null, enviadoEm: a.enviadoEm?.toISOString() ?? null } : null,
    fatura: fatura ? { id: fatura.id, numero: fatura.numero, avulsa: fatura.avulsa } : null,
    comissaoLiberada,
    nfse: nota ? { numero: nota.numero } : null,
  };
}

export async function impedimentosReabrir(osId: string, atividadeId: string | null): Promise<ImpedimentoReabrir[]> {
  return impedimentosDaReabertura(await fatosDaReabertura(osId, atividadeId));
}

export interface ResultadoReabertura {
  statusOs: string | null;
  descartados: { relatorios: number; aceite: boolean };
  /** A atividade como ficou (a lista da tela acompanha sem recarregar); null = só a OS voltou */
  atividade: { id: string; status: string; iniciadaEm: Date | null; concluidaEm: Date | null } | null;
}

/**
 * Reabre: descarta o que a conclusão gerou e ninguém viu (relatório da atividade e o geral em rascunho; o aceite
 * pendente nunca enviado), volta a atividade para Em andamento, tira a OS de Concluída (e do ajuste manual) e
 * anota no histórico o motivo, quem e quando. A atividade volta pausada desde a conclusão, até o colaborador retomar. Depois, o status automático da OS segue as atividades.
 * Quem chama já conferiu os impedimentos; aqui o aceite só é apagado se continua pendente e nunca enviado.
 */
export async function reabrir(alvo: AlvoReabertura, empresaId: string, usuarioId: string, motivo: string, agora: Date = new Date()): Promise<ResultadoReabertura> {
  const { os, atividade } = alvo;
  let reaberta: ResultadoReabertura["atividade"] = null;
  const descartados = await prisma.$transaction(async (tx) => {
    const rel = await tx.relatorioOs.deleteMany({
      where: { ordemServicoId: os.id, empresaId, status: "RASCUNHO", OR: [{ escopo: "GERAL" }, ...(atividade ? [{ escopo: "ATIVIDADE" as const, atividadeId: atividade.id }] : [])] },
    });
    const ace = await tx.osAceite.deleteMany({ where: { ordemServicoId: os.id, empresaId, situacao: "PENDENTE", envios: 0, enviadoEm: null } });
    if (atividade) {
      reaberta = await tx.atividadeOs.update({
        where: { id: atividade.id },
        select: { id: true, status: true, iniciadaEm: true, concluidaEm: true },
        // O início de verdade fica: as horas já trabalhadas continuam contando (custo, relatório, comissão)
        data: { status: "EM_ANDAMENTO", ...marcaDeConclusao(atividade.status, "EM_ANDAMENTO", agora), ...(atividade.iniciadaEm ? {} : marcaDeInicio(atividade.status, "EM_ANDAMENTO", agora)) },
      });
      // Da conclusão até alguém retomar ninguém trabalhou: a espera é pausa, não hora de serviço
      const parada = (atividade.iniciadaEm && atividade.concluidaEm) || agora;
      await tx.atividadePausa.updateMany({ where: { atividadeId: atividade.id, fim: null }, data: { fim: parada } });
      await tx.atividadePausa.create({
        // O motivo de quem reabriu vai na pausa: o colaborador o lê no app antes de retomar, sem sinal também
        data: { empresaId, atividadeId: atividade.id, motivo: MOTIVO_REABERTA, observacao: motivo, impedimento: false, inicio: parada, pausadoPorId: usuarioId, clientId: `${PREFIXO_REABERTURA}${randomUUID()}` },
      });
    }
    // A OS sai de Concluída (e do ajuste manual, que prenderia a situação): o automático decide em seguida
    await tx.ordemServico.update({
      where: { id: os.id },
      data: { statusManual: false, dataConclusao: null, ...(os.status === "CONCLUIDA" && { status: "EM_ANDAMENTO" }) },
    });
    const d = { relatorios: rel.count, aceite: ace.count > 0 };
    const descartado = textoDescartados(d);
    const rotulo = (s: string) => ROTULO_ESTADO_ATIVIDADE[s as keyof typeof ROTULO_ESTADO_ATIVIDADE] ?? s;
    await tx.osHistorico.create({
      data: {
        ordemServicoId: os.id,
        usuarioId,
        acao: "OS reaberta",
        detalhes: [atividade ? `Atividade "${atividade.titulo}" reaberta.` : "OS reaberta.", `Motivo: ${motivo}`, descartado].filter(Boolean).join(" "),
        alteracoes: {
          ...(atividade && { atividadeId: atividade.id }),
          motivo,
          descartados: d,
          mudancas: atividade
            ? [{ campo: "Status", antes: rotulo("CONCLUIDA"), depois: rotulo("EM_ANDAMENTO") }]
            : [{ campo: "Status da OS", antes: "Concluída", depois: "Em andamento" }],
        },
        criadoEm: agora,
      },
    });
    return d;
  });
  const statusOs = await sincronizarStatusOs(os.id, empresaId, usuarioId);
  return { statusOs, descartados, atividade: reaberta };
}

/**
 * HOJE NA OBRA — a leitura (só consulta): as visitas de hoje, o material que falta para as etapas dos próximos 7 dias e os
 * impedimentos abertos da obra. Cada número sai da mesma regra da tela de origem:
 *  - visitas: a situação da Linha do tempo (lib/operacao/situacao) e o "dia de hoje" do escritório (lib/os/em-curso-server);
 *  - material: a coluna "falta" da aba Materiais no horizonte da semana (lib/projetos/materiais-server);
 *  - impedimento: o das Pendências (lib/pausas/servidor).
 * `escopo` é o "Ver só os próprios" de OS: a pessoa não vê aqui a visita que não vê na lista.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { situacaoDaAtividade } from "@/lib/operacao/situacao";
import { ondeDiaDeHoje } from "@/lib/os/em-curso-server";
import { whereImpedimentoAberto } from "@/lib/pausas/servidor";
import { HORIZONTE_SEMANA, materiaisDaObra, obraTemMaterial } from "@/lib/projetos/materiais-server";
import type { HojeNaObra } from "@/lib/projetos/hoje-na-obra";

export async function hojeNaObra(empresaId: string, projetoId: string, escopo: Prisma.OrdemServicoWhereInput = {}, agora = new Date()): Promise<HojeNaObra> {
  const os: Prisma.OrdemServicoWhereInput = { AND: [{ empresaId, status: { not: "CANCELADA" }, projetoVinculo: { is: { projetoId, empresaId } } }, escopo] };
  const daOs = { select: { id: true, numero: true, projetoVinculo: { select: { etapa: { select: { nome: true } } } } } } as const;
  const [deHoje, impedidas, materiais] = await Promise.all([
    ondeDiaDeHoje(empresaId, agora).then((dia) => prisma.atividadeOs.findMany({
      where: { AND: [dia, { empresaId, status: { not: "CANCELADA" }, ordemServico: os }] },
      orderBy: [{ dataAgendada: "asc" }, { criadoEm: "asc" }],
      select: {
        id: true, status: true, dataAgendada: true, semHorario: true,
        tecnico: { select: { id: true, nome: true } }, equipe: { select: { nome: true } },
        tecnicosEquipe: { select: { tecnico: { select: { id: true, nome: true } } }, orderBy: { criadoEm: "asc" } },
        pausas: { where: { fim: null }, select: { impedimento: true } },
        avisosCliente: { orderBy: { registradoEm: "desc" }, take: 6, select: { evento: true, registradoEm: true } },
        ordemServico: daOs,
      },
    })),
    prisma.atividadeOs.findMany({
      where: { AND: [whereImpedimentoAberto(empresaId), { ordemServico: os }] },
      select: { id: true, pausas: { where: { fim: null, impedimento: true }, orderBy: { inicio: "asc" }, take: 1, select: { motivo: true, observacao: true, inicio: true } }, ordemServico: daOs },
    }),
    obraTemMaterial(empresaId, projetoId).then((tem) => (tem ? materiaisDaObra(empresaId, projetoId, HORIZONTE_SEMANA, agora) : null)),
  ]);
  const hoje = chaveDiaBR(agora);
  const daObra = (o: { id: string; numero: string; projetoVinculo: { etapa: { nome: string } | null } | null }) => ({ osId: o.id, numero: o.numero, etapa: o.projetoVinculo?.etapa?.nome ?? null });
  return {
    visitas: deHoje.map((a) => {
      const pessoas = new Map([...(a.tecnico ? [a.tecnico] : []), ...a.tecnicosEquipe.map((t) => t.tecnico)].map((t) => [t.id, t.nome]));
      return {
        id: a.id, ...daObra(a.ordemServico),
        equipe: a.equipe ? rotuloEquipe(a.equipe.nome) : null, pessoas: [...pessoas.values()],
        hora: a.dataAgendada && !a.semHorario && chaveDiaBR(a.dataAgendada) === hoje ? horaBR(a.dataAgendada) : null,
        situacao: situacaoDaAtividade({ status: a.status, temExecutor: pessoas.size > 0 || !!a.equipe, avisosCliente: a.avisosCliente, pausasAbertas: a.pausas }, agora),
      };
    }),
    materiais: materiais && materiais.linhas.filter((l) => l.faltaHorizonte > 0).map((l) => ({
      produtoId: l.produtoId, descricao: l.descricao, quantidade: l.faltaHorizonte, unidade: l.unidade,
      etapa: l.etapas.length === 1 ? l.etapas[0].nome : null,
    })),
    impedimentos: impedidas.flatMap((a) => a.pausas.map((p) => ({ id: a.id, ...daObra(a.ordemServico), motivo: p.motivo, observacao: p.observacao, desde: p.inicio.toISOString() })))
      .sort((x, y) => x.desde.localeCompare(y.desde)),
  };
}

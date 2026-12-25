/**
 * Veículo da equipe nas OS (25/12) — trocar o veículo da equipe ou o veículo padrão do colaborador pergunta, com a caixa
 * marcada, "Levar o veículo às N OS futuras não iniciadas" (o mesmo jeito da D-19).
 * Só a OS da empresa que ainda não começou, sem veículo ou com o que saiu do vínculo; o escolhido à mão fica. O veículo que
 * vem de outra equipe muda também as OS dela. A contagem da tela e a gravação usam o mesmo plano. Sem push.
 */
import { Prisma, StatusOS } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { inicioHojeBR } from "@/lib/fuso";
import { sugerirVeiculo, type VeiculoResumo } from "@/lib/veiculo-sugestao";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { SELECT_VEICULO_RESUMO, placasDe } from "@/lib/veiculos/sugerido-server";
import type { VeiculoNasFuturas } from "@/lib/veiculos/veiculo-futuras";

type Db = Prisma.TransactionClient | typeof prisma;

/** De quem são as OS, o que sai delas (além das vazias) e o que entra (null = ficam sem veículo) */
export interface MudancaDeVeiculo { equipeId: string | null; tecnicoId: string | null; nome: string; sai: string[]; entra: string | null }

const comoAtivos = (vs: VeiculoResumo[]) => vs.map((v) => ({ ...v, status: "ATIVO" }));

/** A equipe passa a ter exatamente estes veículos. Chamar ANTES de gravar o vínculo. */
export async function mudancaDaEquipe(db: Db, empresaId: string, equipeId: string, veiculoIds: string[]): Promise<MudancaDeVeiculo[]> {
  const veiculos = await db.veiculo.findMany({ where: { empresaId, OR: [{ equipeId: { not: null } }, { id: { in: veiculoIds } }] }, select: SELECT_VEICULO_RESUMO });
  const ficam = new Set(veiculoIds);
  const depois = veiculos.map((v) => ({ ...v, equipeId: ficam.has(v.id) ? equipeId : v.equipeId === equipeId ? null : v.equipeId }));
  const mudaram = veiculos.filter((v, i) => v.equipeId !== depois[i].equipeId);
  // A equipe de onde o veículo veio também muda
  const equipes = [...new Set([equipeId, ...mudaram.map((v) => v.equipeId)].filter((x): x is string => !!x))];
  if (!mudaram.length) return [];
  const nomes = new Map((await db.equipe.findMany({ where: { empresaId, id: { in: equipes } }, select: { id: true, nome: true } })).map((e) => [e.id, rotuloEquipe(e.nome)]));
  const sugerido = (id: string, vs: VeiculoResumo[]) => sugerirVeiculo({ equipeId: id, responsavelId: null }, vs, () => null).veiculoId;
  return equipes.filter((id) => nomes.has(id)).map((id) => {
    // O que continua na equipe e em uso não sai da OS (acrescentar um segundo veículo não troca o primeiro)
    const continua = new Set(depois.filter((v) => v.equipeId === id && v.status === "ATIVO").map((v) => v.id));
    const antes = [sugerido(id, veiculos), sugerido(id, comoAtivos(veiculos))].filter((x): x is string => !!x && !continua.has(x));
    return { equipeId: id, tecnicoId: null, nome: nomes.get(id)!, sai: [...new Set(antes)], entra: sugerido(id, depois) };
  });
}

/** O colaborador passa a ter este veículo padrão. Chamar ANTES de gravar a ficha. */
export async function mudancaDoColaborador(db: Db, empresaId: string, tecnicoId: string, veiculoId: string | null): Promise<MudancaDeVeiculo[]> {
  const t = await db.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { nome: true, veiculoId: true } });
  if (!t || t.veiculoId === veiculoId) return [];
  const novo = veiculoId ? await db.veiculo.findMany({ where: { empresaId, id: veiculoId }, select: SELECT_VEICULO_RESUMO }) : [];
  const { veiculoId: entra } = sugerirVeiculo({ equipeId: null, responsavelId: tecnicoId }, novo, () => veiculoId);
  return [{ equipeId: null, tecnicoId, nome: t.nome, sai: t.veiculoId ? [t.veiculoId] : [], entra }];
}

/** As visitas que a mudança alcança: de hoje em diante, nada começou, sem "A caminho" e sem veículo ou com o que saiu */
async function alcancadas(db: Db, empresaId: string, m: MudancaDeVeiculo, agora: Date) {
  const veiculo: Prisma.AtividadeOsWhereInput[] = [...(m.entra ? [{ veiculoId: null }] : []), ...(m.sai.length ? [{ veiculoId: { in: m.sai } }] : [])];
  if (!veiculo.length) return [];
  const hoje = inicioHojeBR(agora);
  return db.atividadeOs.findMany({
    where: {
      empresaId, status: "AGENDADA", iniciadaEm: null, arquivadaEm: null, dataAgendada: { gte: hoje }, OR: veiculo,
      ...(m.equipeId ? { equipeId: m.equipeId } : { tecnicoId: m.tecnicoId, equipeId: null }),
      equipamentos: { none: { feito: true } }, avisosCliente: { none: { registradoEm: { gte: hoje } } },
      ordemServico: { status: { in: [StatusOS.ABERTA, StatusOS.AGUARDANDO_ATENDIMENTO, StatusOS.AGENDADA] } },
    },
    select: { id: true, veiculoId: true, ordemServicoId: true },
  });
}

/** O que a caixa da tela mostra: quantas OS mudam e com que veículo ficam as de cada um */
export async function contarVeiculoNasFuturas(empresaId: string, mudancas: MudancaDeVeiculo[], agora = new Date()): Promise<VeiculoNasFuturas> {
  const placa = await placasDe(prisma, empresaId, mudancas.map((m) => m.entra));
  const grupos: VeiculoNasFuturas["grupos"] = [];
  const todas = new Set<string>();
  for (const m of mudancas) {
    const os = new Set((await alcancadas(prisma, empresaId, m, agora)).map((a) => a.ordemServicoId));
    os.forEach((id) => todas.add(id));
    if (os.size) grupos.push({ nome: m.nome, n: os.size, placa: m.entra ? placa(m.entra) : null });
  }
  return { n: todas.size, grupos };
}

/** Leva o veículo às OS futuras, com o registro no Histórico de cada uma. Chamar DEPOIS de gravar. Devolve quantas OS. */
export async function levarVeiculoAsFuturas(ator: { empresaId: string; usuarioId: string }, mudancas: MudancaDeVeiculo[], agora = new Date()): Promise<number> {
  if (!mudancas.length) return 0;
  const { empresaId, usuarioId } = ator;
  return prisma.$transaction(async (tx) => {
    const placa = await placasDe(tx, empresaId, mudancas.flatMap((m) => [m.entra, ...m.sai]));
    const todas = new Set<string>();
    for (const m of mudancas) {
      const visitas = await alcancadas(tx, empresaId, m, agora);
      const linhas = new Map<string, Prisma.OsHistoricoCreateManyInput>();
      for (const de of new Set(visitas.map((v) => v.veiculoId))) {
        const grupo = visitas.filter((v) => v.veiculoId === de);
        // O veículo e a situação de novo no where: a que alguém mudou nesse meio tempo fica como está
        const feitas = await tx.atividadeOs.updateManyAndReturn({
          where: { id: { in: grupo.map((v) => v.id) }, empresaId, status: "AGENDADA", veiculoId: de }, data: { veiculoId: m.entra }, select: { id: true, ordemServicoId: true },
        });
        for (const f of feitas) {
          linhas.set(f.ordemServicoId, {
            ordemServicoId: f.ordemServicoId, usuarioId, acao: m.equipeId ? "Veículo trocado pela equipe" : "Veículo trocado pelo colaborador",
            detalhes: `${m.nome}: ${placa(de)} → ${placa(m.entra)}`,
            alteracoes: { atividadeId: f.id, mudancas: [{ campo: "Veículo", antes: placa(de), depois: placa(m.entra) }] },
          });
        }
      }
      // sem-empresa: as OS são as que a atualização acima devolveu, já com a empresa no where
      if (linhas.size) await tx.osHistorico.createMany({ data: [...linhas.values()] });
      for (const id of linhas.keys()) todas.add(id);
    }
    return todas.size;
  }, { timeout: 60_000, maxWait: 20_000 });
}

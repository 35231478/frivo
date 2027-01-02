/**
 * PMOC — Etapa 2: cronograma, lado do servidor. Carrega o estado do plano, pede o PLANO às regras
 * puras (lib/pmoc-cronograma) e aplica numa transação só, sob uma trava por plano
 * (`pg_advisory_xact_lock`, o mesmo padrão da numeração): dois "Reagendar" ao mesmo tempo esperam um
 * pelo outro, e a chave única das execuções fecha a porta para OS duplicada.
 *
 * As OS nascem como as recorrentes dos contratos: número pelo contador da empresa, status AGENDADA,
 * origem RECORRENTE, uma atividade com o tipo de OS e a data — e os equipamentos na atividade, como
 * em qualquer OS aberta à mão. Por isso aparecem no calendário e na lista de OS sem nada a mais.
 */
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { agendarLote, notificarAtribuicao, notificarOsCancelada, notificarReagendamento } from "@/lib/push/eventos";
import { deslocarPrazo, prazoPadrao } from "@/lib/os/prazo-execucao";
import { reservarNumeros } from "@/lib/numeracao-server";
import { motivoBloqueioInativacao } from "@/lib/os-server";
import { chaveDiaBR, inicioHojeBR } from "@/lib/fuso";
import { horaAoRemarcar, naHora } from "@/lib/calendario/hora-padrao";
import { horaPadraoDaEmpresa } from "@/lib/calendario/hora-padrao-server";
import { lugaresDasVisitas } from "@/lib/calendario/fila-de-visitas-server";
import { horaDeMinutos } from "@/lib/atendimento/prazo";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { STATUS_FINAIS_OS } from "@/lib/os/prazo-execucao";
import { contratoNoTipo, executorDoItem, type EquipeDoContrato } from "@/lib/pmoc-executor";
import { composicaoParaGerar, dadosDaComposicao, fraseDaReserva } from "@/lib/pmoc-executor-server";
import { cobertoPeloPlano, dataBR, dataISO, hojeISO } from "@/lib/pmoc";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { ACAO_JUSTIFICOU, ACAO_RETIROU_JUSTIFICATIVA, justificativasDoHistorico } from "@/lib/pmoc-mes";
import { plural } from "@/lib/texto/plural";
import { SELECT_COMECOU, visitaComecou } from "@/lib/os/comecou";
import {
  comDescricaoDoContrato, descricaoDaOs, entregaDosEquipamentos, equipamentoNoItem, equipamentosSemCronograma, execucaoPendente, execucoesDesejadas, periodoDaOs, planejarCronograma,
  nomeComPmoc, resumirPlano, soCriar, soDoEquipamento, type EntregaDaObra, type EstadoCronograma, type ExecucaoExistente, type ItemCronograma, type MotivoSemGerar, type OsDaExecucao,
  type PlanoCronograma, type ResumoPlano,
} from "@/lib/pmoc-cronograma";

type Db = Prisma.TransactionClient | typeof prisma;

export const SELECT_ITEM_CRONOGRAMA = {
  id: true, ativo: true, tipoEquipamentoId: true, equipamentoId: true, tipoOsId: true, dataInicio: true, intervaloMeses: true, diaExecucao: true,
  fimSemana: true, criadoEm: true, tecnicoId: true, equipeId: true,
  tipoOs: { select: { id: true, nome: true, ativo: true, prazoExecucaoDias: true, usarEquipeContrato: true } },
  tecnico: { select: { id: true, nome: true } }, equipe: { select: { id: true, nome: true } },
  tipoEquipamento: { select: { id: true, nome: true } },
  equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, ativo: true } },
} as const;

export interface PlanoCarregado {
  id: string; nome: string; empresaId: string; clienteId: string;
  /** O contrato ligado ao plano: a OS gerada leva o contrato (relatório de manutenções, material de campo, saída de Ativo) */
  contratoId: string | null;
  contrato: ({ descricaoServicos: string | null; replicarDescricaoOs: boolean } & EquipeDoContrato) | null;
  /** PMOC B-1: o técnico OU a equipe padrão do plano */
  executorPlano: { tecnicoPadraoId: string | null; equipePadraoId: string | null };
  estado: EstadoCronograma;
  tipoOsNome: Map<string, string>;
  /** Prazo de execução padrão de cada tipo de OS, em dias a partir do dia agendado (null = sem padrão) */
  tipoOsPrazo: Map<string, number | null>;
  /** Os itens como vieram do banco (com tipo de OS, tipo de equipamento e equipamento) */
  linhas: LinhaCronograma[];
}
type LinhaCronograma = Prisma.PmocCronogramaGetPayload<{ select: typeof SELECT_ITEM_CRONOGRAMA }>;

/** Quem executa as OS do item: o do item, o do plano ou a equipe do contrato, nesta ordem */
export const executorDaLinha = (c: Pick<PlanoCarregado, "executorPlano" | "contrato">, linha: Pick<LinhaCronograma, "tecnicoId" | "equipeId" | "tipoOs">) =>
  executorDoItem(linha, c.executorPlano, contratoNoTipo(c.contrato, linha.tipoOs));

/** Tudo o que o planejamento precisa saber do plano (null = plano não existe nesta empresa) */
export async function carregarCronograma(db: Db, pmocId: string, empresaId: string): Promise<PlanoCarregado | null> {
  const pmoc = await db.pmoc.findFirst({
    where: { id: pmocId, empresaId },
    select: {
      id: true, nome: true, empresaId: true, clienteId: true, status: true, ativo: true, dataInicio: true, dataExpiracao: true,
      tecnicoPadraoId: true, equipePadraoId: true, contratoId: true, contrato: { select: { status: true, descricaoServicos: true, replicarDescricaoOs: true, equipePreventivaId: true, tecnicoPreventivaId: true, equipeReservaId: true, tecnicoReservaId: true } },
      equipamentos: { select: { equipamento: { select: { id: true, ativo: true, unidadeId: true, tipoEquipamentoId: true, tipo: true, unidade: { select: { clienteId: true } } } } } },
      cronograma: { select: { ...SELECT_ITEM_CRONOGRAMA }, orderBy: { criadoEm: "asc" } },
      execucoes: { select: { id: true, cronogramaId: true, equipamentoId: true, periodo: true, dataPrevista: true, ordemServicoId: true } },
      historico: { where: { acao: { in: [ACAO_JUSTIFICOU, ACAO_RETIROU_JUSTIFICATIVA] } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { acao: true, detalhes: true } },
    },
  });
  if (!pmoc) return null;
  const [tipos, ordens, feriados] = await Promise.all([
    db.tipoEquipamentoCustom.findMany({ where: { empresaId }, select: { id: true, chaveEnum: true } }),
    carregarOs(db, [...new Set(pmoc.execucoes.map((x) => x.ordemServicoId).filter((id): id is string => !!id))]),
    feriadosDaEmpresa(db, empresaId),
  ]);
  const justificativas = justificativasDoHistorico(pmoc.historico);
  if (justificativas.size) for (const os of ordens.values()) { const j = justificativas.get(os.numero); if (j) os.justificativa = j; }
  const itens: ItemCronograma[] = pmoc.cronograma.map((i) => ({
    id: i.id, ativo: i.ativo, tipoEquipamentoId: i.tipoEquipamentoId, equipamentoId: i.equipamentoId, tipoOsId: i.tipoOsId,
    dataInicio: dataISO(i.dataInicio)!, intervaloMeses: i.intervaloMeses, diaExecucao: i.diaExecucao,
    fimSemana: i.fimSemana, criadoEm: i.criadoEm.toISOString(),
  }));
  const execucoes: ExecucaoExistente[] = pmoc.execucoes.map((x) => ({
    id: x.id, cronogramaId: x.cronogramaId, equipamentoId: x.equipamentoId, periodo: x.periodo, dataPrevista: x.dataPrevista.toISOString(),
    os: x.ordemServicoId ? ordens.get(x.ordemServicoId) ?? null : null,
  }));
  return {
    id: pmoc.id, nome: pmoc.nome, empresaId: pmoc.empresaId, clienteId: pmoc.clienteId, contratoId: pmoc.contratoId, contrato: pmoc.contrato,
    executorPlano: { tecnicoPadraoId: pmoc.tecnicoPadraoId, equipePadraoId: pmoc.equipePadraoId },
    estado: {
      pmoc: { status: pmoc.status, ativo: pmoc.ativo, dataInicio: dataISO(pmoc.dataInicio)!, dataExpiracao: dataISO(pmoc.dataExpiracao)!, contrato: pmoc.contrato },
      // Só conta o equipamento ativo e do MESMO cliente (lib/pmoc › cobertoPeloPlano): o que mudou de cliente
      // ou foi inativado fica fora das OS novas, como o inativo sempre ficou
      itens, tipos, execucoes, feriados,
      equipamentos: pmoc.equipamentos.map(({ equipamento: e }) => ({
        id: e.id, unidadeId: e.unidadeId, tipoEquipamentoId: e.tipoEquipamentoId, tipo: e.tipo, ativo: cobertoPeloPlano(e, pmoc.clienteId),
      })),
    },
    tipoOsNome: new Map(pmoc.cronograma.map((i) => [i.tipoOsId, i.tipoOs.nome])),
    tipoOsPrazo: new Map(pmoc.cronograma.map((i) => [i.tipoOsId, i.tipoOs.prazoExecucaoDias])),
    linhas: pmoc.cronograma,
  };
}

/** As OS das execuções, com a atividade gerada (a primeira) e os equipamentos dela */
export async function carregarOs(db: Db, ids: string[], agora: Date = new Date()): Promise<Map<string, OsDaExecucao>> {
  if (!ids.length) return new Map();
  const ordens = await db.ordemServico.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, numero: true, status: true, planoVisitas: { select: { id: true } },
      atividades: { orderBy: { criadoEm: "asc" }, select: { id: true, ...SELECT_COMECOU, avisosCliente: { select: { evento: true, registradoEm: true } }, equipamentos: { select: { equipamentoId: true, feito: true, observacao: true } } } },
    },
  });
  return new Map(ordens.map((o) => {
    // OS dividida em VISITAS (lib/os/visitas): os equipamentos estão espalhados pelas atividades — conta
    // todas as não canceladas, e o reagendamento do cronograma não mexe nela (`emVisitas`)
    const emVisitas = !!o.planoVisitas;
    const a = o.atividades[0];
    const consideradas = emVisitas ? o.atividades.filter((x) => x.status !== "CANCELADA") : a ? [a] : [];
    const vinculos = consideradas.flatMap((x) => x.equipamentos);
    // Não atendido numa visita e feito em outra = feito (quem decide é a regra: lib/pmoc-cumprimento)
    const naoAtendidos = Object.fromEntries(vinculos.flatMap((e) => (!e.feito && e.observacao?.trim() ? [[e.equipamentoId, e.observacao.trim()]] : [])));
    return [o.id, {
      id: o.id, numero: o.numero, status: o.status, atividadeId: a?.id ?? null, atividadeStatus: a?.status ?? null,
      dataAgendada: a?.dataAgendada?.toISOString() ?? null,
      equipamentoIds: [...new Set(vinculos.map((e) => e.equipamentoId))], feitos: [...new Set(vinculos.filter((e) => e.feito).map((e) => e.equipamentoId))],
      ...(Object.keys(naoAtendidos).length ? { naoAtendidos } : {}),
      ...(emVisitas ? { emVisitas } : {}),
      ...(consideradas.some((x) => visitaComecou(x, agora)) ? { comecou: true } : {}),
      ...(consideradas.some((x) => x.avisosCliente.some((v) => v.registradoEm >= inicioHojeBR(agora))) ? { aCaminho: true } : {}),
    }];
  }));
}

export interface AtorCronograma { empresaId: string; usuarioId: string; /** Tem "Ordens de serviço › Excluir" (cancelar/inativar OS)? */ podeCancelarOs: boolean }
export interface ResultadoCronograma {
  motivo: MotivoSemGerar | null;
  /** OS criadas agora */
  criadas: { id: string; numero: string }[];
  /** Equipamentos incluídos em OS que já existiam */
  incluidos: number;
  /** OS que mudaram de data */
  movidas: number;
  /** Equipamentos retirados de OS que continuam valendo */
  retirados: number;
  /** OS canceladas por terem ficado sem equipamento */
  canceladas: number;
  /** OS com data mudada à mão: ficaram como estavam */
  mantidas: number;
  /** OS que ficariam sem equipamento, mas quem pediu não pode cancelar OS (ou a OS já está no financeiro) */
  aCancelar: number;
  /** PMOC B-1: OS futuras que estavam sem técnico e receberam o executor do plano (ou do item) */
  atribuidas: number;
}

const brDe = (d: Date | string) => dataBR(chaveDiaBR(d));

/**
 * Aplica o cronograma à agenda. `modo`:
 *  - "criar": só cria o que falta (roda sozinho ao publicar o plano e ao salvar o cronograma);
 *  - "reagendar": o plano completo (cria, muda datas, retira equipamentos e cancela OS vazias).
 * null = plano não existe nesta empresa.
 */
export async function executarCronograma(pmocId: string, ator: AtorCronograma, modo: "criar" | "reagendar", agora: Date = new Date(), soEquipamento?: string): Promise<ResultadoCronograma | null> {
  // Os técnicos escalados são avisados do que mudou nas OS que já existiam (depois de gravar; muitas juntas, um resumo)
  const avisos: (() => Promise<unknown>)[] = [];
  const feito = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-cronograma:${pmocId}`}))`;
    const c = await carregarCronograma(tx, pmocId, ator.empresaId);
    if (!c) return null;
    const completo = planejarCronograma(c.estado, agora);
    // D-18: `soEquipamento` = só o que falta para esse equipamento (o reativado volta às OS futuras), nada mais do plano
    const plano: PlanoCronograma = soEquipamento ? soDoEquipamento(soCriar(completo), soEquipamento) : modo === "criar" ? soCriar(completo) : completo;
    // 17/12 ("não pode haver OS sem horário"): a visita gerada ou remarcada fica na hora padrão da agenda da empresa
    const horaPadrao = await horaPadraoDaEmpresa(c.empresaId, tx);
    const r: ResultadoCronograma = { motivo: plano.motivo, criadas: [], incluidos: 0, movidas: 0, retirados: 0, canceladas: 0, mantidas: plano.mantidas.length, aCancelar: 0, atribuidas: 0 };
    const itemPorId = new Map(c.estado.itens.map((i) => [i.id, i]));
    const historico = (ordemServicoId: string, acao: string, detalhes: string) => tx.osHistorico.create({ data: { ordemServicoId, usuarioId: ator.usuarioId, acao, detalhes } });
    // PMOC B-1: quem executa as OS de cada item (o do item, o do plano ou a equipe do contrato), resolvido uma vez por item
    const linhaPorId = new Map(c.linhas.map((l) => [l.id, l]));
    const composicoes = new Map<string, Awaited<ReturnType<typeof composicaoParaGerar>> | null>();
    const composicaoDoItem = async (itemId: string) => {
      if (!composicoes.has(itemId)) {
        const linha = linhaPorId.get(itemId);
        const ex = linha ? executorDaLinha(c, linha) : null;
        composicoes.set(itemId, ex && linha ? await composicaoParaGerar(tx, c.empresaId, ex, linha.tipoOsId) : null);
      }
      return composicoes.get(itemId)!;
    };

    // 1. OS novas: uma por (item, competência, local), com todos os equipamentos na atividade
    const numeros = await reservarNumeros(tx, c.empresaId, "os", plano.criar.length);
    // D-20: as visitas do mesmo técnico no mesmo dia entram em fila pela duração, dentro do expediente; o que não cabe
    // vai para outro dia com expediente (a execução guarda o dia do cronograma: o "Reagendar" não a puxa de volta)
    const nomesUnidade = new Map((plano.criar.length ? await tx.unidade.findMany({ where: { id: { in: [...new Set(plano.criar.map((n) => n.unidadeId))] } }, select: { id: true, nome: true } }) : []).map((u) => [u.id, u.nome]));
    // A fila também não passa do fim da vigência
    const limites = { de: hojeISO(agora) > c.estado.pmoc.dataInicio ? hojeISO(agora) : c.estado.pmoc.dataInicio, ate: c.estado.pmoc.dataExpiracao };
    const naFila: { chave: string; dia: string; tecnicos: string[]; nome: string; local: { id: string }; limites: typeof limites }[] = [];
    for (const [i, nova] of plano.criar.entries()) {
      const comp = await composicaoDoItem(nova.itemId);
      naFila.push({ chave: String(i), dia: chaveDiaBR(nova.data), tecnicos: comp && "responsavel" in comp ? [comp.responsavel, ...comp.outros] : [], nome: nomesUnidade.get(nova.unidadeId) ?? "", local: { id: nova.unidadeId }, limites });
    }
    const ordemFila = [...naFila].sort((a, b) => a.dia.localeCompare(b.dia) || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
    const lugares = await lugaresDasVisitas(tx, c.empresaId, ordemFila, horaPadrao);
    for (const [i, nova] of plano.criar.entries()) {
      const tipoOsId = itemPorId.get(nova.itemId)!.tipoOsId;
      const titulo = c.tipoOsNome.get(tipoOsId) ?? "Manutenção preventiva";
      const comp = await composicaoDoItem(nova.itemId);
      const executor = comp && "responsavel" in comp ? dadosDaComposicao(comp) : {};
      const semExecutor = !comp ? "" : "motivo" in comp ? ` Sem técnico: ${comp.motivo}.` : fraseDaReserva(comp);
      const lugar = lugares.get(String(i));
      const diaVisita = lugar?.dia ?? chaveDiaBR(nova.data);
      const horaVisita = lugar ? horaDeMinutos(lugar.inicioMin) : horaPadrao;
      // O dia previsto anda junto quando a fila passou a visita para outro dia
      const previsto = lugar?.passou ? new Date(nova.data.getTime() + (Date.parse(diaVisita) - Date.parse(chaveDiaBR(nova.data)))) : nova.data;
      const passou = lugar?.passou ? ` Passou para ${dataBR(diaVisita)}: não cabia na jornada de ${dataBR(chaveDiaBR(nova.data))}.` : "";
      const os = await tx.ordemServico.create({
        data: {
          empresaId: c.empresaId, numero: numeros[i], clienteId: c.clienteId, unidadeId: nova.unidadeId, criadoPorId: ator.usuarioId,
          // O plano ligado a um contrato passa o contrato para a OS (anotação do dono, 30/11 — decisão C.2)
          contratoId: c.contratoId, tipoOsId,
          status: "AGENDADA", origem: "RECORRENTE", periodoRecorrencia: periodoDaOs(nova.periodo), prioridade: "NORMAL",
          descricao: comDescricaoDoContrato(descricaoDaOs(titulo, c.nome, nova.periodo), c.contrato), previsaoConclusao: previsto,
          prazoExecucao: prazoPadrao(previsto, c.tipoOsPrazo.get(tipoOsId)),
          atividades: { create: {
            // A visita nasce no dia do cronograma, na hora padrão da agenda (antes: o meio-dia "sem horário")
            empresaId: c.empresaId, tipoOsId, titulo, status: "AGENDADA", dataAgendada: naHora(diaVisita, horaVisita), semHorario: false, ...executor,
            equipamentos: { create: nova.equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
          } },
          historico: { create: { usuarioId: ator.usuarioId, acao: "OS gerada pelo cronograma do PMOC", detalhes: `Plano ${c.nome}, competência ${nova.periodo}: ${plural(nova.equipamentoIds.length, "equipamento", "equipamentos")}.${semExecutor}${passou}` } },
        },
        select: { id: true, numero: true },
      });
      await tx.pmocExecucao.createMany({
        data: nova.equipamentoIds.map((equipamentoId) => ({ pmocId: c.id, cronogramaId: nova.itemId, equipamentoId, periodo: nova.periodo, dataPrevista: nova.data, ordemServicoId: os.id })),
      });
      r.criadas.push(os);
    }

    // 2. Equipamento que faltava numa OS que já existe (ainda não iniciada) do mesmo item/competência/local
    const incluidosPorOs = new Map<string, number>();
    for (const inc of plano.incluir) {
      await tx.atividadeEquipamento.createMany({ data: [{ atividadeId: inc.atividadeId, equipamentoId: inc.equipamentoId }], skipDuplicates: true });
      await tx.pmocExecucao.create({ data: { pmocId: c.id, cronogramaId: inc.itemId, equipamentoId: inc.equipamentoId, periodo: inc.periodo, dataPrevista: inc.data, ordemServicoId: inc.osId } });
      incluidosPorOs.set(inc.osId, (incluidosPorOs.get(inc.osId) ?? 0) + 1);
      r.incluidos++;
    }
    for (const [osId, n] of incluidosPorOs) await historico(osId, "Equipamento incluído pelo cronograma do PMOC", `Plano ${c.nome}: ${plural(n, "equipamento incluído", "equipamentos incluídos")}.`);

    // 3. OS cuja data o cronograma mudou
    for (const m of plano.mover) {
      // O novo dia com a hora que a visita já tinha; a que não tinha (antiga "sem horário") recebe a hora padrão
      const atual = await tx.atividadeOs.findUnique({ where: { id: m.atividadeId }, select: { dataAgendada: true, semHorario: true } });
      await tx.atividadeOs.update({ where: { id: m.atividadeId }, data: { dataAgendada: naHora(m.para, horaAoRemarcar(atual, horaPadrao)), semHorario: false } });
      avisos.push(() => notificarReagendamento(c.empresaId, m.atividadeId, atual?.dataAgendada ?? null));
      // a data prevista muda; o prazo próprio (se houver) anda junto, os mesmos dias
      const antes = await tx.ordemServico.findUnique({ where: { id: m.osId }, select: { prazoExecucao: true } });
      await tx.ordemServico.update({ where: { id: m.osId }, data: { previsaoConclusao: m.para, ...(antes?.prazoExecucao ? { prazoExecucao: deslocarPrazo(antes.prazoExecucao, m.de, m.para) } : {}) } });
      await tx.pmocExecucao.updateMany({ where: { id: { in: m.execucaoIds } }, data: { dataPrevista: m.para } });
      await historico(m.osId, "OS reagendada pelo cronograma do PMOC", `Plano ${c.nome}: de ${brDe(m.de)} para ${brDe(m.para)}.`);
      r.movidas++;
    }

    // Quem substituiu: o tipo de OS do item de maior intervalo que passou a atender o equipamento no mês
    const servicoDe = (itemId: string) => c.tipoOsNome.get(itemPorId.get(itemId)?.tipoOsId ?? "") ?? "outro serviço";
    const servicos = (rets: typeof plano.retirar) => [...new Set(rets.map((x) => servicoDe(x.substituidoPor!)))].sort().join(", ");

    // 4. OS que ficam sem equipamento: cancela (= inativa, a regra da casa) — se quem pediu pode e nada trava
    const naoCanceladas = new Set<string>();
    for (const osId of plano.cancelar) {
      const bloqueio = ator.podeCancelarOs ? await motivoBloqueioInativacao(osId) : "sem permissão";
      if (bloqueio) { naoCanceladas.add(osId); r.aCancelar++; continue; }
      const antes = await tx.ordemServico.findUnique({ where: { id: osId }, select: { status: true } });
      await tx.ordemServico.update({ where: { id: osId }, data: { status: "CANCELADA" } });
      avisos.push(() => notificarOsCancelada(c.empresaId, osId));
      // Ficou vazia porque TODOS os equipamentos passaram para um serviço de maior intervalo? O motivo diz qual.
      const daOs = plano.retirar.filter((x) => x.osId === osId);
      const porque = daOs.length && daOs.every((x) => x.substituidoPor) ? `substituída por ${servicos(daOs)} nesta competência` : "nenhum equipamento a atender nesta competência";
      await historico(osId, "OS inativada (cancelada)", `${antes?.status ?? ""} → CANCELADA — Motivo: cronograma do ${nomeComPmoc(c.nome)} (${porque}).`);
      r.canceladas++;
    }
    const canceladas = new Set(plano.cancelar.filter((id) => !naoCanceladas.has(id)));

    // 5. Equipamento que saiu do cronograma. Na OS cancelada, o conteúdo fica (reabrir devolve tudo);
    //    na que não pôde ser cancelada, nada muda (a execução continua lá até alguém cancelar).
    const retiradosPorOs = new Map<string, typeof plano.retirar>();
    for (const ret of plano.retirar) {
      if (naoCanceladas.has(ret.osId)) continue;
      await tx.pmocExecucao.delete({ where: { id: ret.execucaoId } });
      if (canceladas.has(ret.osId)) continue;
      await tx.atividadeEquipamento.deleteMany({ where: { atividadeId: ret.atividadeId, equipamentoId: ret.equipamentoId, feito: false } });
      retiradosPorOs.set(ret.osId, [...(retiradosPorOs.get(ret.osId) ?? []), ret]);
      r.retirados++;
    }
    for (const [osId, rets] of retiradosPorOs) {
      // Dois motivos diferentes, duas linhas no histórico: o que passou para outro serviço e o que saiu do cronograma
      const cedidos = rets.filter((x) => x.substituidoPor), fora = rets.length - cedidos.length;
      if (cedidos.length) await historico(osId, "Equipamento retirado pelo cronograma do PMOC", `Plano ${c.nome}: ${plural(cedidos.length, "equipamento retirado", "equipamentos retirados")} (nesta competência, ${cedidos.length === 1 ? "atendido" : "atendidos"} por ${servicos(cedidos)}).`);
      if (fora) await historico(osId, "Equipamento retirado pelo cronograma do PMOC", `Plano ${c.nome}: ${plural(fora, "equipamento retirado", "equipamentos retirados")} (inativo ou fora do cronograma).`);
    }
    // 6. PMOC B-1: OS futuras do plano, ainda não iniciadas e SEM ninguém (nem técnico nem equipe), recebem o executor
    //    do item. Nunca troca quem alguém já escolheu à mão, nem mexe em OS iniciada, passada ou fechada.
    if (soEquipamento) return r;
    const hoje = inicioHojeBR(agora);
    const execPorAtividade = new Map<string, string>();
    for (const x of c.estado.execucoes) if (x.os?.atividadeId) execPorAtividade.set(x.os.atividadeId, x.cronogramaId);
    const semNinguem = execPorAtividade.size ? await tx.atividadeOs.findMany({
      where: {
        id: { in: [...execPorAtividade.keys()] }, status: "AGENDADA", tecnicoId: null, equipeId: null, dataAgendada: { gte: hoje },
        ordemServico: { status: { notIn: [...STATUS_FINAIS_OS] } },
      },
      select: { id: true, ordemServicoId: true, veiculoId: true },
    }) : [];
    for (const a of semNinguem) {
      const itemId = execPorAtividade.get(a.id)!, comp = await composicaoDoItem(itemId);
      if (!comp || !("responsavel" in comp)) continue;
      await tx.atividadeOs.update({ where: { id: a.id }, data: { tecnicoId: comp.responsavel, equipeId: comp.equipeId, veiculoId: a.veiculoId ?? comp.veiculoId } });
      if (comp.outros.length) await tx.atividadeTecnico.createMany({ data: comp.outros.map((tecnicoId) => ({ atividadeId: a.id, tecnicoId })), skipDuplicates: true });
      await historico(a.ordemServicoId, "Executor atribuído pelo cronograma do PMOC", `Plano ${c.nome}: a OS estava sem técnico e recebeu o executor ${comp.equipeId ? "(equipe) " : ""}${executorDaLinha(c, linhaPorId.get(itemId)!)?.origem === "CONTRATO" ? "do contrato" : "do plano"}.${fraseDaReserva(comp)}`);
      avisos.push(() => notificarAtribuicao(a.id, [comp.responsavel, ...comp.outros].filter((t): t is string => !!t)));
      r.atribuidas++;
    }
    return r;
  }, { timeout: 120_000, maxWait: 20_000 });
  await agendarLote(avisos);
  return feito;
}

/* ───────── leitura para a aba ───────── */

export interface ItemCronogramaTela extends ItemCronograma {
  tipoOs: { id: string; nome: string; ativo: boolean };
  tipoEquipamento: { id: string; nome: string } | null;
  equipamento: { id: string; nome: string | null; marca: string; modelo: string; patrimonio: string | null; ativo: boolean } | null;
  /** Equipamentos ativos do plano que entram neste item */
  equipamentos: number;
  /** Próxima execução em que o item de fato gera OS ("AAAA-MM-DD"), já contando a substituição; null = nenhuma */
  proxima: string | null;
  /** Execuções futuras (equipamento × competência) que este item cede a um item de maior intervalo */
  substituidas: number;
  /** PMOC B-1: o técnico OU a equipe próprios do item (vazios = vale o padrão do plano) */
  tecnicoId: string | null; equipeId: string | null;
  tecnico: { id: string; nome: string } | null; equipe: { id: string; nome: string } | null;
}
export interface OsDoCronograma {
  id: string; numero: string; status: string;
  /** Instante agendado (ISO) */
  data: string | null;
  periodo: string; itemId: string; tipoOs: string; local: string | null; equipamentos: number;
  /** Ainda não começou (o reagendamento pode mexer) */
  pendente: boolean;
}
export interface CronogramaTela {
  itens: ItemCronogramaTela[];
  /** Ids dos equipamentos ativos do plano fora de todos os itens */
  semCronograma: string[];
  /** OS geradas: as que ainda vão acontecer primeiro (por data), depois as passadas (da mais nova) */
  ordens: OsDoCronograma[];
  totais: { futuras: number; passadas: number };
  /** Os feriados da empresa, para as próximas datas do item na tela (os nacionais já contam) */
  feriados: { datas: string[]; todoAno: string[] };
  motivo: MotivoSemGerar | null;
  /** O que "Reagendar atividades" faria agora */
  previa: ResumoPlano;
  /** A entrega da obra que instalou os equipamentos do plano: a primeira preventiva sugerida sai dela */
  entrega?: EntregaDaObra | null;
  /** O que o formulário do item oferece (só o que é desta empresa e deste plano) */
  opcoes: OpcoesCronograma;
  /** PMOC B-1: o executor padrão do plano ("Técnico Fulano" / "Equipe X"), para o item mostrar o que herda */
  executorPlano: string | null;
  /** Com o plano em branco, a Equipe da preventiva do contrato ligado (null = o contrato não tem) */
  executorContrato?: string | null;
}
export interface OpcoesCronograma {
  /** `usarEquipeContrato` false: o item deste tipo não herda a equipe do contrato */
  tiposOs: { id: string; nome: string; usarEquipeContrato?: boolean | null }[];
  /** Tipos que têm pelo menos um equipamento ativo no plano */
  tiposEquipamento: { id: string; nome: string; equipamentos: number }[];
  /** Equipamentos ativos do plano */
  equipamentos: { id: string; rotulo: string; local: string | null }[];
}

/** A obra que instalou o equipamento, para a primeira preventiva */
export const SELECT_ENTREGA = { projeto: { select: { numero: true, situacao: true, dataEntrega: true } } } as const;
export const entregaDoEquipamento = (p: { numero: string; situacao: string; dataEntrega: Date | null } | null): EntregaDaObra | null =>
  p?.dataEntrega && ["ENTREGUE", "ENCERRADO"].includes(p.situacao) ? { dia: dataISO(p.dataEntrega)!, obra: p.numero } : null;

const MAX_OS_NA_TELA = 200;

export async function lerCronograma(pmocId: string, empresaId: string, agora: Date = new Date()): Promise<CronogramaTela | null> {
  const c = await carregarCronograma(prisma, pmocId, empresaId);
  if (!c) return null;
  const hoje = hojeISO(agora);
  // O que cada item gera de hoje em diante, já com a substituição (o mesmo cálculo do plano)
  const { desejado, substituidas } = execucoesDesejadas(c.estado, agora);
  const proximaDoItem = new Map<string, string>();
  for (const q of desejado.values()) {
    const dia = chaveDiaBR(q.data);
    if (dia >= hoje && dia < (proximaDoItem.get(q.item.id) ?? "9999")) proximaDoItem.set(q.item.id, dia);
  }
  const cedidasDoItem = new Map<string, number>();
  for (const q of substituidas) if (chaveDiaBR(q.data) >= hoje) cedidasDoItem.set(q.item.id, (cedidasDoItem.get(q.item.id) ?? 0) + 1);
  const itens: ItemCronogramaTela[] = c.linhas.filter((l) => l.ativo).map((l) => {
    const item = c.estado.itens.find((i) => i.id === l.id)!;
    return {
      ...item, tipoOs: l.tipoOs, tipoEquipamento: l.tipoEquipamento, equipamento: l.equipamento,
      // PMOC B-1: quem executa as OS deste item (o do item, quando troca o padrão do plano)
      tecnicoId: l.tecnicoId, equipeId: l.equipeId, tecnico: l.tecnico, equipe: l.equipe,
      equipamentos: c.estado.equipamentos.filter((e) => e.ativo && equipamentoNoItem(item, e, c.estado.tipos)).length,
      proxima: proximaDoItem.get(item.id) ?? null, substituidas: cedidasDoItem.get(item.id) ?? 0,
    };
  });

  // OS geradas: agrupa as execuções por OS
  const porOs = new Map<string, { x: ExecucaoExistente; n: number; pendente: boolean }>();
  for (const x of c.estado.execucoes) {
    if (!x.os) continue;
    const atual = porOs.get(x.os.id);
    const pendente = execucaoPendente(x, hoje);
    if (atual) { atual.n++; atual.pendente = atual.pendente || pendente; } else porOs.set(x.os.id, { x, n: 1, pendente });
  }
  const locais = porOs.size
    ? new Map((await prisma.ordemServico.findMany({ where: { id: { in: [...porOs.keys()] } }, select: { id: true, unidade: { select: { nome: true } } } })).map((o) => [o.id, o.unidade?.nome ?? null]))
    : new Map<string, string | null>();
  const todas: OsDoCronograma[] = [...porOs.values()].map(({ x, n, pendente }) => ({
    id: x.os!.id, numero: x.os!.numero, status: x.os!.status, data: x.os!.dataAgendada, periodo: x.periodo, itemId: x.cronogramaId,
    tipoOs: c.tipoOsNome.get(c.estado.itens.find((i) => i.id === x.cronogramaId)?.tipoOsId ?? "") ?? "", local: locais.get(x.os!.id) ?? null, equipamentos: n, pendente,
  }));
  const dia = (o: OsDoCronograma) => (o.data ? chaveDiaBR(o.data) : "");
  const futuras = todas.filter((o) => dia(o) >= hoje).sort((a, b) => dia(a).localeCompare(dia(b)) || a.numero.localeCompare(b.numero));
  const passadas = todas.filter((o) => dia(o) < hoje).sort((a, b) => dia(b).localeCompare(dia(a)) || a.numero.localeCompare(b.numero));
  const plano = planejarCronograma(c.estado, agora);
  const [tiposOs, tiposEquip, doPlano] = await Promise.all([
    prisma.tipoOs.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, usarEquipeContrato: true }, orderBy: { nome: "asc" } }),
    prisma.tipoEquipamentoCustom.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, chaveEnum: true }, orderBy: { nome: "asc" } }),
    prisma.pmocEquipamento.findMany({
      where: { pmocId, equipamento: { ativo: true, unidade: { clienteId: c.clienteId } } }, orderBy: { criadoEm: "asc" },
      select: { equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, unidade: { select: { nome: true } }, ...SELECT_ENTREGA } } },
    }),
  ]);
  const ativos = c.estado.equipamentos.filter((e) => e.ativo);
  const executorPlano = await nomeDoExecutorPlano(c.executorPlano);
  const opcoes: OpcoesCronograma = {
    tiposOs,
    tiposEquipamento: tiposEquip
      .map((t) => ({ id: t.id, nome: t.nome, equipamentos: ativos.filter((e) => equipamentoNoItem({ tipoEquipamentoId: t.id, equipamentoId: null }, e, c.estado.tipos)).length }))
      .filter((t) => t.equipamentos > 0),
    equipamentos: doPlano.map(({ equipamento: e }) => ({
      id: e.id, rotulo: [e.patrimonio, nomeOuFabricante(e)].filter(Boolean).join(" · "), local: e.unidade?.nome ?? null,
    })),
  };
  return {
    opcoes, itens, semCronograma: equipamentosSemCronograma(c.estado.itens, c.estado.equipamentos, c.estado.tipos),
    ordens: [...futuras, ...passadas].slice(0, MAX_OS_NA_TELA), totais: { futuras: futuras.length, passadas: passadas.length },
    feriados: { datas: [...(c.estado.feriados?.datas ?? [])], todoAno: [...(c.estado.feriados?.todoAno ?? [])] },
    motivo: plano.motivo, previa: resumirPlano(plano),
    entrega: entregaDosEquipamentos(doPlano.map(({ equipamento }) => ({ entrega: entregaDoEquipamento(equipamento.projeto) }))),
    executorPlano,
    executorContrato: executorPlano ? null : await nomeDoExecutorPlano({ tecnicoPadraoId: c.contrato?.tecnicoPreventivaId ?? null, equipePadraoId: c.contrato?.equipePreventivaId ?? null }),
  };
}

/** "Rita Campos" / "Equipe Norte" / null: o padrão do plano, pelo nome */
async function nomeDoExecutorPlano(e: { tecnicoPadraoId: string | null; equipePadraoId: string | null }): Promise<string | null> {
  if (e.tecnicoPadraoId) return (await prisma.tecnico.findUnique({ where: { id: e.tecnicoPadraoId }, select: { nome: true } }))?.nome ?? null;
  if (e.equipePadraoId) {
    const eq = await prisma.equipe.findUnique({ where: { id: e.equipePadraoId }, select: { nome: true } });
    return eq ? rotuloEquipe(eq.nome) : null;
  }
  return null;
}

/** OS futuras, ainda não iniciadas, geradas pelo cronograma do plano (para o aviso de inativar o plano) */
export async function osFuturasDoPlano(pmocId: string, empresaId: string, agora: Date = new Date()): Promise<number> {
  const c = await carregarCronograma(prisma, pmocId, empresaId);
  if (!c) return 0;
  const hoje = hojeISO(agora);
  return new Set(c.estado.execucoes.filter((x) => execucaoPendente(x, hoje)).map((x) => x.os!.id)).size;
}

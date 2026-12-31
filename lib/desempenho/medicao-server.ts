/**
 * DESEMPENHO — a MEDIÇÃO do mês, direto do que a operação já grava (nada é digitado para o escore):
 *
 *  - NO PRAZO: atividades concluídas no mês ("concluida_em"), comparando o dia da conclusão com o
 *    prazo da atividade ou, sem prazo, com o dia agendado. A atividade atrasada de uma OS com
 *    "atraso justificado" pela gestão fica fora da conta;
 *  - RELATÓRIO COMPLETO: por equipamento atendido, a MESMA regra que libera a conclusão no app
 *    (lib/execucao/pendencias) + foto antes e depois — só os itens do checklist que já existiam
 *    quando a atividade foi concluída (item criado depois não torna incompleto um relatório antigo);
 *  - AVALIAÇÃO: as notas do aceite do cliente (lib/os/aceite-server);
 *  - PENALIDADES: só as que a revisão marcou "CONTA" na competência.
 *
 * Uma leitura por mês para a empresa inteira (poucas consultas, sem laço por atividade).
 */
import { SELECT_CONDICOES, condicaoDoCampo } from "@/lib/formularios/condicoes-server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { comFormularios, vinculosDosTipos } from "@/lib/formularios/modelo-novo";
import { completo, faltasEquipamento, paraPendencia, type FormularioExecucao, type ItemExecucao, type RespostaItem, type StatusItem, type TipoResposta } from "@/lib/execucao/pendencias";
import { avaliacoesPorTecnico, osAvaliadas } from "@/lib/os/aceite-server";
import { ITENS_QUE_VALEM } from "./itens-validos";
import { itensDoPerfil, PERFIL_PADRAO, perfilDoTipoOs, SELECT_PERFIL_TIPO_OS } from "@/lib/os/perfil-tipo-os";
import { itensDoLado } from "@/lib/checklist/lado-unidade";
import { ladosDosEquipamentos } from "@/lib/checklist/lado-unidade-server";
import { tipoDoItem } from "@/lib/checklist/tipo";
import { SEM_CHECKLIST } from "@/lib/checklist/modelos-server";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { horasSemDobra } from "@/lib/projetos/horas-simultaneas-server";
import { atrasoDaAtividade, concluidaNoPrazo, ehRetorno, periodoDaCompetencia, temAntesEDepois, type AtividadeMedida, type OsAvaliadaMedida, type PenalidadesQueContam } from "./regras";

export interface MedicaoDoMes {
  competencia: string;
  atividades: AtividadeMedida[];
  /** Média e quantidade de avaliações por colaborador (cada OS avaliada conta uma vez para quem a executou) */
  avaliacoes: Map<string, { media: number; avaliacoes: number }>;
  /** As OS avaliadas, para a visão das equipes de um encarregado */
  avaliadas: OsAvaliadaMedida[];
  penalidades: Map<string, PenalidadesQueContam>;
}

const chave = (...partes: (string | null)[]) => partes.join("|");
const numero = (v: { toNumber(): number } | null) => (v === null ? null : v.toNumber());

export async function medirMes(empresaId: string, competencia: string): Promise<MedicaoDoMes> {
  const periodo = periodoDaCompetencia(competencia);
  const [atividades, porTecnico, avaliadas, contam] = await Promise.all([
    prisma.atividadeOs.findMany({
      where: { empresaId, status: "CONCLUIDA", concluidaEm: { gte: periodo.de, lt: periodo.ate }, ordemServico: { status: { not: "CANCELADA" } } },
      select: {
        id: true, ordemServicoId: true, equipeId: true, tipoOsId: true, prazo: true, dataAgendada: true, concluidaEm: true, iniciadaEm: true,
        // A9: quem estava (os presentes informados pelo app) e as pausas, para as horas de cada um
        ...SELECT_QUEM_CONTA, pausas: { select: { inicio: true, fim: true, motivo: true } },
        // O número da OS e a justificativa do atraso (motivo, explicação, quem e quando)
        ordemServico: { select: {
          numero: true, chamadoNumero: true, atrasoJustificadoMotivo: true, atrasoJustificadoObs: true, atrasoJustificadoEm: true,
          atrasoJustificadoPor: { select: { nome: true } },
        } },
      },
    }),
    avaliacoesPorTecnico(empresaId, periodo),
    osAvaliadas(empresaId, periodo),
    prisma.desempenhoPenalidade.groupBy({ by: ["tecnicoId", "tipo"], where: { empresaId, competencia, situacao: "CONTA", ...ITENS_QUE_VALEM }, _count: { _all: true } }),
  ]);

  const penalidades = new Map<string, PenalidadesQueContam>();
  for (const g of contam) {
    const p = penalidades.get(g.tecnicoId) ?? { retornos: 0, reclamacoes: 0 };
    if (ehRetorno(g.tipo)) p.retornos += g._count._all; else p.reclamacoes += g._count._all;
    penalidades.set(g.tecnicoId, p);
  }

  const [relatorios, horas] = await Promise.all([
    relatoriosDasAtividades(empresaId, atividades.map((a) => ({ id: a.id, tipoOsId: a.tipoOsId, concluidaEm: a.concluidaEm! }))),
    horasSemDobra(prisma, empresaId, atividades),
  ]);
  return {
    competencia,
    atividades: atividades.map((a) => {
      // A9: quem executou é quem estava (os presentes informados pelo app; sem a informação, todos os escolhidos)
      const executores = quemConta(a);
      return {
        id: a.id, ordemServicoId: a.ordemServicoId, equipeId: a.equipeId,
        executores,
        horas: Object.fromEntries(executores.flatMap((t) => { const h = horas.get(`${a.id}|${t}`); return h ? [[t, h]] : []; })),
        noPrazo: concluidaNoPrazo(a),
        // O atraso que a gestão justificou na OS sai da métrica (lib/desempenho/regras › medirAtividades)
        atraso: atrasoDaAtividade(a, { ...a.ordemServico, numero: a.ordemServico.chamadoNumero ?? a.ordemServico.numero }),
        equipamentos: relatorios.get(a.id) ?? [],
      };
    }),
    avaliacoes: new Map(porTecnico.map((t) => [t.tecnicoId, { media: t.media, avaliacoes: t.avaliacoes }])),
    avaliadas: avaliadas.map((o) => ({ ordemServicoId: o.ordemServicoId, avaliacao: o.avaliacao, executores: o.executores.map((e) => e.id), equipeIds: o.equipeIds })),
    penalidades,
  };
}

/** Por atividade, cada equipamento ATENDIDO: o relatório dele está completo (regra do app)? Tem foto antes e depois? */
export async function relatoriosDasAtividades(
  empresaId: string, atividades: { id: string; tipoOsId: string | null; concluidaEm: Date }[],
  /** Dentro de uma transação, a dela: pedir outra conexão com a trava na mão para o servidor inteiro quando a fila enche */
  db: Prisma.TransactionClient = prisma,
): Promise<Map<string, { completo: boolean; antesEDepois: boolean; equipamentoId: string }[]>> {
  const saida = new Map<string, { completo: boolean; antesEDepois: boolean; equipamentoId: string }[]>();
  const ids = atividades.map((a) => a.id);
  if (!ids.length) return saida;
  const vinculos = await db.atividadeEquipamento.findMany({
    where: { atividadeId: { in: ids }, feito: true },
    select: { atividadeId: true, equipamento: { select: { id: true, tipoEquipamentoId: true } } },
  });
  if (!vinculos.length) return saida;
  const tipoIds = [...new Set(vinculos.map((v) => v.equipamento.tipoEquipamentoId).filter((x): x is string => !!x))];
  const tipoOsIds = [...new Set(atividades.map((a) => a.tipoOsId).filter((x): x is string => !!x))];

  const [itens, respostas, comAudio, fotos, mappings, respForm, comArquivo] = await Promise.all([
    tipoIds.length ? db.checklistTipoItem.findMany({
      where: { tipoEquipamentoId: { in: tipoIds }, ativo: true },
      select: { id: true, tipoEquipamentoId: true, modeloId: true, texto: true, pedirFoto: true, pedirObservacao: true, ativo: true, tipoResposta: true, formatoResposta: true, unidade: true, criadoEm: true },
    }) : Promise.resolve([]),
    db.checklistResposta.findMany({
      where: { atividadeId: { in: ids } },
      select: { id: true, atividadeId: true, equipamentoId: true, itemId: true, status: true, observacao: true, valor: true, unidade: true },
    }),
    // Só QUAIS respostas têm áudio (o áudio em si não é lido)
    db.checklistResposta.findMany({ where: { atividadeId: { in: ids }, audioUrl: { not: null } }, select: { id: true } }),
    db.fotoAtendimento.findMany({ where: { atividadeId: { in: ids } }, select: { atividadeId: true, equipamentoId: true, itemId: true, momento: true } }),
    // Formulários, modelo único: os vínculos do modelo novo; sem a cópia feita, os de form_type_mappings
    vinculosDosTipos(empresaId, tipoOsIds, tipoIds, db).then((v) => comFormularios(v.filter((x) => x.obrigatorioConcluir), (fids) => db.formularioTemplate.findMany({
      where: { empresaId, id: { in: fids }, ativo: true },
      select: { id: true, nome: true, campos: { where: { ativo: true }, select: { id: true, label: true, tipo: true, ativo: true, obrigatorio: true, condicoes: SELECT_CONDICOES } } },
    }))),
    db.respostaFormularioEquipamento.findMany({
      where: { atividadeId: { in: ids } },
      select: { atividadeId: true, equipamentoId: true, formularioId: true, campoId: true, resposta: true },
    }),
    // Só QUAIS campos têm arquivo (o arquivo em si não é lido)
    db.respostaFormularioEquipamento.findMany({
      where: { atividadeId: { in: ids }, arquivoUrl: { not: null } },
      select: { atividadeId: true, equipamentoId: true, formularioId: true, campoId: true },
    }),
  ]);

  const audios = new Set(comAudio.map((r) => r.id));
  const arquivos = new Set(comArquivo.map((r) => chave(r.atividadeId, r.equipamentoId, r.formularioId, r.campoId)));
  const itensDoTipo = new Map<string, typeof itens>();
  for (const i of itens) itensDoTipo.set(i.tipoEquipamentoId, [...(itensDoTipo.get(i.tipoEquipamentoId) ?? []), i]);
  const respostasDe = new Map<string, typeof respostas>();
  for (const r of respostas) { const k = chave(r.atividadeId, r.equipamentoId); respostasDe.set(k, [...(respostasDe.get(k) ?? []), r]); }
  const fotosDe = new Map<string, typeof fotos>();
  for (const f of fotos) { const k = chave(f.atividadeId, f.equipamentoId); fotosDe.set(k, [...(fotosDe.get(k) ?? []), f]); }
  const formDe = new Map(mappings.map((m) => [chave(m.tipoOsId, m.tipoEquipamentoId), m.formularioTemplate]));
  const respFormDe = new Map<string, typeof respForm>();
  for (const r of respForm) { const k = chave(r.atividadeId, r.equipamentoId, r.formularioId); respFormDe.set(k, [...(respFormDe.get(k) ?? []), r]); }
  const atividadeDe = new Map(atividades.map((a) => [a.id, a]));
  // D10: o modelo de checklist congelado de cada atividade × tipo (sem registro = o geral, o que valia antes dos modelos)
  // T2 (12): congelada "sem checklist" (o tipo de OS não usa o geral e não tem modelo próprio) = nenhum item cobrado
  const congelados = await db.atividadeChecklistModelo.findMany({ where: { atividadeId: { in: ids } }, select: { atividadeId: true, tipoEquipamentoId: true, modeloId: true, semChecklist: true } });
  const modeloDe = new Map(congelados.map((c) => [chave(c.atividadeId, c.tipoEquipamentoId), c.semChecklist ? SEM_CHECKLIST : c.modeloId]));
  // T2 (8): o perfil do tipo de OS de cada atividade — com as abas Antes/Depois, "Foto antes"/"Foto depois" não são do
  // checklist (a mesma regra do app); sem tipo, o de sempre
  const perfis = new Map((tipoOsIds.length ? await db.tipoOs.findMany({ where: { empresaId, id: { in: tipoOsIds } }, select: { id: true, ...SELECT_PERFIL_TIPO_OS } }) : [])
    .map((t) => [t.id, perfilDoTipoOs(t)]));

  // VRF e multi-split: a interna não deve o que é da externa, e a externa não deve o que é da interna (a mesma regra do app)
  const lados = await ladosDosEquipamentos(empresaId, vinculos.map((v) => v.equipamento.id), db);

  for (const v of vinculos) {
    const a = atividadeDe.get(v.atividadeId)!;
    const e = v.equipamento;
    // Só o que o checklist do tipo já pedia quando a atividade foi concluída
    const modeloDaAtividade = e.tipoEquipamentoId ? modeloDe.get(chave(a.id, e.tipoEquipamentoId)) ?? null : null;
    const perfil = (a.tipoOsId && perfis.get(a.tipoOsId)) || PERFIL_PADRAO;
    const respondidos = respostasDe.get(chave(a.id, e.id)) ?? [];
    const itensDaEpoca: ItemExecucao[] = itensDoLado(itensDoPerfil(e.tipoEquipamentoId ? itensDoTipo.get(e.tipoEquipamentoId) ?? [] : [], perfil), lados.get(e.id), (id) => respondidos.some((r) => r.itemId === id))
      .filter((i) => i.modeloId === modeloDaAtividade && i.criadoEm.getTime() <= a.concluidaEm.getTime())
      .map((i) => ({ id: i.id, texto: i.texto, pedirFoto: i.pedirFoto, pedirObservacao: i.pedirObservacao, ativo: i.ativo, tipoResposta: tipoDoItem(i) as TipoResposta, unidade: i.unidade }));
    const resp: Record<string, RespostaItem> = Object.fromEntries(respondidos.map((r) => [r.itemId, {
      status: (r.status as StatusItem | null) ?? null, observacao: r.observacao, valor: numero(r.valor), unidade: r.unidade, audio: audios.has(r.id),
    }]));
    const minhasFotos = fotosDe.get(chave(a.id, e.id)) ?? [];
    const modelo = a.tipoOsId && e.tipoEquipamentoId ? formDe.get(chave(a.tipoOsId, e.tipoEquipamentoId)) : undefined;
    const formulario: FormularioExecucao | null = modelo ? {
      id: modelo.id, nome: modelo.nome, obrigatorioConcluir: true,
      campos: modelo.campos.map(({ condicoes, ...c }) => ({ ...c, condicao: condicaoDoCampo({ condicoes }) })),
      respostas: Object.fromEntries(modelo.campos.map((c) => {
        const r = (respFormDe.get(chave(a.id, e.id, modelo.id)) ?? []).find((x) => x.campoId === c.id);
        return [c.id, { resposta: r?.resposta ?? null, arquivoUrl: arquivos.has(chave(a.id, e.id, modelo.id, c.id)) ? "arquivo" : null }];
      })),
    } : null;
    const entrada = paraPendencia({ feito: true, equipamento: { id: e.id, titulo: "", tag: null, local: null }, itens: itensDaEpoca, respostas: resp, fotos: minhasFotos, formulario });
    saida.set(a.id, [...(saida.get(a.id) ?? []), { completo: completo(faltasEquipamento(entrada)), antesEDepois: temAntesEDepois(minhasFotos), equipamentoId: e.id }]);
  }
  return saida;
}

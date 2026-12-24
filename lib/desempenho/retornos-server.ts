/**
 * RETORNO e OS DE GARANTIA: a leitura única, usada pela lista "A revisar" do Desempenho (./penalidades-server) e pela aba
 * Climatização dos Relatórios do Operacional. Aqui só se acha o fato; quem usa decide o que faz com ele.
 *
 *  - Retorno: OS de um tipo marcado como retorno, no mesmo equipamento, até N dias depois do último serviço feito nele
 *    (./regras › origemDoRetorno). Não é retorno a OS nascida de ocorrência ou de orçamento aprovado, nem a que veio
 *    depois de o serviço anterior ter registrado o problema (atenção no checklist, ocorrência ou serviço adicional).
 *  - Garantia: a OS marcada como garantia de outra (lib/garantia), que volta para quem fez o serviço original.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { origemDoRetorno, type ServicoNoEquipamento } from "./regras";

export const DIA_MS = 86_400_000;
/** Os ids vão ao banco em lotes: a lista de uma empresa grande passa do limite de parâmetros de uma consulta */
const LOTE = 5000;
async function emLotes<T>(ids: readonly string[], ler: (lote: string[]) => Promise<T[]>): Promise<T[]> {
  const todos: T[] = [];
  for (let i = 0; i < ids.length; i += LOTE) for (const x of await ler(ids.slice(i, i + LOTE))) todos.push(x);
  return todos;
}

/**
 * A ocorrência que o TÉCNICO registrou no serviço (Desempenho e Comissões usam a mesma definição). A ocorrência
 * automática da OS ("OS") é o problema RELATADO pelo cliente, não algo que o técnico registrou. A RECLAMAÇÃO do cliente
 * ligada à OS também não (tipo vazio é ocorrência antiga, que continua contando).
 */
export const ocorrenciaDoTecnico = (empresaId: string) => (
  { empresaId, ativo: true, origem: { not: "OS" }, AND: [{ OR: [{ tipo: null }, { tipo: { not: "RECLAMACAO" } }] }] } satisfies Prisma.PmocOcorrenciaWhereInput
);

export interface Faixa { gte?: Date; lt?: Date }
interface OsQueVoltou { id: string; numero: string; criadoEm: Date }
export interface Retorno {
  os: OsQueVoltou; equipamentoId: string;
  equipamento: { nome: string | null; marca: string | null; modelo: string | null; patrimonio: string | null };
  /** O serviço de onde a OS volta e quem o fez */
  origem: { ordemServicoId: string; numero: string; feitoEm: Date; executores: string[] };
}

/** Os retornos abertos na faixa (sem `gte`, desde sempre). `os` restringe as OS que voltaram. */
export async function retornosNoEquipamento(empresaId: string, p: { faixa: Faixa; dias: number; os?: Prisma.OrdemServicoWhereInput }): Promise<Retorno[]> {
  const tipos = (await prisma.desempenhoTipoRetorno.findMany({ where: { empresaId }, select: { tipoOsId: true } })).map((t) => t.tipoOsId);
  if (!tipos.length) return [];
  const { faixa, dias } = p;
  const corretivas = await lerListaInteira((j) => prisma.atividadeOs.findMany({
    where: {
      empresaId, tipoOsId: { in: tipos }, status: { not: "CANCELADA" },
      // OS nascida de ocorrência registrada ou de orçamento aprovado é serviço previsto, não retorno
      ordemServico: {
        empresaId, status: { not: "CANCELADA" }, ...((faixa.gte || faixa.lt) && { criadoEm: faixa }), orcamentoOrigemId: null, pmocOcorrenciasCorretivas: { none: {} },
        ...(p.os && { AND: [p.os] }),
      },
    },
    orderBy: { id: "asc" }, select: { ordemServico: { select: { id: true, numero: true, criadoEm: true, equipamentoId: true } }, equipamentos: { select: { equipamentoId: true } } }, ...j,
  }), LOTE);
  // Uma entrada por (OS corretiva, equipamento)
  const alvos = new Map<string, { os: OsQueVoltou; equipamentoId: string }>();
  for (const { ordemServico: os, equipamentos } of corretivas) {
    for (const equipamentoId of [os.equipamentoId, ...equipamentos.map((e) => e.equipamentoId)]) {
      if (equipamentoId) alvos.set(`${os.id}:${equipamentoId}`, { os: { id: os.id, numero: os.numero, criadoEm: os.criadoEm }, equipamentoId });
    }
  }
  if (!alvos.size) return [];

  const servicos = await emLotes([...new Set([...alvos.values()].map((a) => a.equipamentoId))], (lote) => prisma.atividadeEquipamento.findMany({
    where: {
      equipamentoId: { in: lote }, feito: true, feitoEm: faixa.gte ? { gte: new Date(faixa.gte.getTime() - dias * DIA_MS) } : { not: null },
      atividade: { empresaId, status: "CONCLUIDA", ordemServico: { status: { not: "CANCELADA" } } },
    },
    select: {
      equipamentoId: true, feitoEm: true, atividadeId: true,
      equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true } },
      atividade: { select: { ordemServicoId: true, ...SELECT_QUEM_CONTA, ordemServico: { select: { numero: true } } } },
    },
  }));
  type Servico = (typeof servicos)[number];
  const porEquipamento = new Map<string, Servico[]>();
  for (const s of servicos) { const l = porEquipamento.get(s.equipamentoId); if (l) l.push(s); else porEquipamento.set(s.equipamentoId, [s]); }

  // Para cada OS corretiva, o serviço de onde ela "volta"
  const candidatos: { alvo: { os: OsQueVoltou; equipamentoId: string }; origem: Servico }[] = [];
  for (const alvo of alvos.values()) {
    const lista = porEquipamento.get(alvo.equipamentoId) ?? [];
    const pura: (ServicoNoEquipamento & { i: number })[] = lista.map((s, i) => ({ atividadeId: s.atividadeId, ordemServicoId: s.atividade.ordemServicoId, feitoEm: s.feitoEm!, i }));
    const origem = origemDoRetorno(pura, { ordemServicoId: alvo.os.id, abertaEm: alvo.os.criadoEm }, dias) as (ServicoNoEquipamento & { i: number }) | null;
    if (origem) candidatos.push({ alvo, origem: lista[origem.i] });
  }
  if (!candidatos.length) return [];

  // O serviço anterior que REGISTROU o problema: a OS que veio depois não é retorno
  const atividadeIds = [...new Set(candidatos.map((c) => c.origem.atividadeId))];
  const osIds = [...new Set(candidatos.map((c) => c.origem.atividade.ordemServicoId))];
  const doTecnico = ocorrenciaDoTecnico(empresaId);
  const daOcorrencia = { atividadeId: true, ordemServicoId: true, equipamentoId: true } as const;
  const [atencoes, porAtividade, porOs, adicionais] = await Promise.all([
    emLotes(atividadeIds, (lote) => prisma.checklistResposta.findMany({ where: { atividadeId: { in: lote }, status: "ATENCAO" }, select: { atividadeId: true, equipamentoId: true } })),
    emLotes(atividadeIds, (lote) => prisma.pmocOcorrencia.findMany({ where: { ...doTecnico, atividadeId: { in: lote } }, select: daOcorrencia })),
    emLotes(osIds, (lote) => prisma.pmocOcorrencia.findMany({ where: { ...doTecnico, ordemServicoId: { in: lote } }, select: daOcorrencia })),
    emLotes(atividadeIds, (lote) => prisma.servicoAdicional.findMany({ where: { empresaId, atividadeId: { in: lote } }, select: { atividadeId: true, equipamentoId: true } })),
  ]);
  // Sem equipamento, o registro vale para todos os da atividade (ou da OS)
  const registrou = new Set<string>();
  const TODOS = "*";
  for (const r of atencoes) registrou.add(`${r.atividadeId}|${r.equipamentoId}`);
  for (const o of [...porAtividade, ...porOs]) for (const id of [o.atividadeId, o.ordemServicoId]) if (id) registrou.add(`${id}|${o.equipamentoId ?? TODOS}`);
  for (const s of adicionais) registrou.add(`${s.atividadeId}|${s.equipamentoId ?? TODOS}`);

  return candidatos.flatMap(({ alvo, origem }) => {
    const { atividade, equipamento, feitoEm } = origem;
    if ([origem.atividadeId, atividade.ordemServicoId].some((id) => registrou.has(`${id}|${alvo.equipamentoId}`) || registrou.has(`${id}|${TODOS}`))) return [];
    return [{ ...alvo, equipamento, origem: { ordemServicoId: atividade.ordemServicoId, numero: atividade.ordemServico.numero, feitoEm: feitoEm!, executores: quemConta(atividade) } }];
  });
}

export interface Garantia { os: OsQueVoltou; origem: { ordemServicoId: string; numero: string; concluidaEm: Date | null; executores: string[] } }

/** As OS de garantia abertas na faixa, com o serviço original (canceladas não contam) */
export async function osDeGarantia(empresaId: string, p: { faixa: Faixa; os?: Prisma.OrdemServicoWhereInput }): Promise<Garantia[]> {
  const { faixa } = p;
  const oss = await lerListaInteira((j) => prisma.ordemServico.findMany({
    where: { empresaId, emGarantia: true, garantiaDeOsId: { not: null }, status: { not: "CANCELADA" }, ...((faixa.gte || faixa.lt) && { criadoEm: faixa }), ...(p.os && { AND: [p.os] }) },
    orderBy: { id: "asc" },
    select: {
      id: true, numero: true, criadoEm: true,
      garantiaDeOs: { select: { id: true, numero: true, status: true, dataConclusao: true, atividades: { where: { status: "CONCLUIDA" }, select: SELECT_QUEM_CONTA } } },
    }, ...j,
  }));
  return oss.flatMap(({ garantiaDeOs: o, ...os }) => (!o || o.status === "CANCELADA" ? [] : [{
    os, origem: { ordemServicoId: o.id, numero: o.numero, concluidaEm: o.dataConclusao, executores: [...new Set(o.atividades.flatMap(quemConta))] },
  }]));
}

/**
 * D-29 — lê o conteúdo do mês (o que o RT aprova) e diz se ele mudou depois da aprovação. As regras: lib/pmoc-aprovacao-conteudo.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { dataISO } from "@/lib/pmoc";
import { cumprimentoDoPlano, textoDaExecucao } from "@/lib/pmoc-cumprimento";
import { descricaoEquipamento, equipamentosDoRegistro } from "@/lib/pmoc-documento";
import type { DocumentoCarregado } from "@/lib/pmoc-documento-server";
import { ROTULO_GERAL } from "@/lib/pmoc-ocorrencias";
import { fimDoMes, type AtendimentoDoMes } from "@/lib/pmoc-relatorio-mensal";
import { compararConteudo, conteudoDoBanco, tituloDaAlteracao, type AlteracaoDoMes, type ConteudoDoMes, soDosEquipamentos } from "@/lib/pmoc-aprovacao-conteudo";

export type AtendimentoComTecnico = AtendimentoDoMes & { tecnicoId: string | null };

/** Quando o técnico atendeu cada equipamento nas OS do mês (a atividade cancelada não conta) */
export async function atendimentosDasOs(osIds: string[]): Promise<AtendimentoComTecnico[]> {
  if (!osIds.length) return [];
  const linhas = await prisma.atividadeEquipamento.findMany({
    where: { atividade: { ordemServicoId: { in: osIds }, status: { not: "CANCELADA" } } },
    orderBy: { criadoEm: "asc" },
    select: { equipamentoId: true, feito: true, feitoEm: true, observacao: true, atividade: { select: { ordemServicoId: true, tecnicoId: true, tecnico: { select: { nome: true } } } } },
  });
  // OS em visitas: o mesmo equipamento pode estar em mais de uma atividade — vale a que foi feita (a mais recente)
  const porChave = new Map<string, AtendimentoComTecnico>();
  for (const l of linhas) {
    const k = `${l.atividade.ordemServicoId}|${l.equipamentoId}`;
    const atual = porChave.get(k);
    const este: AtendimentoComTecnico = {
      osId: l.atividade.ordemServicoId, equipamentoId: l.equipamentoId,
      feitoEm: l.feito && l.feitoEm ? l.feitoEm.toISOString() : null, tecnico: l.feito ? l.atividade.tecnico?.nome ?? null : null,
      tecnicoId: l.feito ? l.atividade.tecnicoId : null, observacao: l.observacao,
    };
    if (!atual || (este.feitoEm && (!atual.feitoEm || este.feitoEm > atual.feitoEm))) porChave.set(k, { ...este, observacao: este.observacao ?? atual?.observacao ?? null });
    else if (!atual.observacao && este.observacao) atual.observacao = este.observacao;
  }
  return [...porChave.values()];
}

/** As OS das execuções dos meses pedidos */
export const osDosMeses = (c: DocumentoCarregado, meses: string[]) =>
  [...new Set(c.dados.estado.execucoes.filter((x) => meses.includes(x.periodo) && x.os).map((x) => x.os!.id))];

/** A marca das respostas de cada OS (checklist e formulários; das fotos, só a quantidade), calculada no banco */
async function marcaDasRespostas(osIds: string[]): Promise<Record<string, string>> {
  if (!osIds.length) return {};
  const linhas = await prisma.$queryRaw<{ os: string; marca: string }[]>(Prisma.sql`
    SELECT t.os, md5(string_agg(t.r, E'\\n' ORDER BY t.r COLLATE "C")) AS marca FROM (
      SELECT a.ordem_servico_id AS os, md5(jsonb_build_array('c', r.equipamento_id, r.item_id, r.atividade_id, r.status::text, r.observacao, r.valor, r.fora_da_faixa)::text) AS r
        FROM checklist_respostas r JOIN atividades_os a ON a.id = r.atividade_id
       WHERE a.ordem_servico_id IN (${Prisma.join(osIds)}) AND a.status <> 'CANCELADA'
      UNION ALL
      SELECT a.ordem_servico_id, md5(jsonb_build_array('f', p.id, r.campo_id, r.valor, r.valor_numero, r.observacao, r.fora_da_faixa,
               CASE WHEN jsonb_typeof(r.arquivos::jsonb) = 'array' THEN jsonb_array_length(r.arquivos::jsonb) ELSE 0 END)::text)
        FROM formulario_respostas r JOIN formulario_preenchimentos p ON p.id = r.preenchimento_id JOIN atividades_os a ON a.id = p.atividade_id
       WHERE a.ordem_servico_id IN (${Prisma.join(osIds)}) AND a.status <> 'CANCELADA'
    ) t GROUP BY t.os`);
  return Object.fromEntries(linhas.map((l) => [l.os, l.marca]));
}

/** O conteúdo de cada mês pedido, como está agora (uma leitura para todos) */
export async function conteudoDosMeses(c: DocumentoCarregado, meses: string[], atendimentos?: AtendimentoComTecnico[]): Promise<Map<string, ConteudoDoMes>> {
  const saida = new Map<string, ConteudoDoMes>();
  if (!meses.length) return saida;
  const osIds = osDosMeses(c, meses);
  const ordenados = [...meses].sort();
  const [atend, respostas, ocorrencias] = await Promise.all([
    atendimentos ?? atendimentosDasOs(osIds),
    marcaDasRespostas(osIds),
    prisma.pmocOcorrencia.findMany({
      where: { pmocId: c.pmocId, ativo: true, data: { gte: new Date(`${ordenados[0]}-01T00:00:00Z`), lte: new Date(`${fimDoMes(ordenados.at(-1)!)}T00:00:00Z`) } },
      orderBy: [{ data: "asc" }, { criadoEm: "asc" }], select: { id: true, data: true, descricao: true, gravidade: true, equipamentoId: true },
    }),
  ]);
  const { dados } = c, hoje = chaveDiaBR(dados.geradoEm);
  const eq = new Map(equipamentosDoRegistro(dados).map((e) => [e.id, [e.patrimonio?.trim(), descricaoEquipamento(e)].filter(Boolean).join(" · ")]));
  const rotulo = (id: string | null) => (id ? eq.get(id) ?? "equipamento retirado do plano" : ROTULO_GERAL);
  const porChave = new Map(atend.map((a) => [`${a.osId}|${a.equipamentoId}`, a]));
  for (const mes of meses) {
    const { execucoes } = cumprimentoDoPlano(dados.estado.execucoes.filter((x) => x.periodo === mes), dados.pmoc, hoje);
    const linhas = execucoes.map((x) => {
      const a = x.osId ? porChave.get(`${x.osId}|${x.equipamentoId}`) : undefined;
      return {
        k: `${x.cronogramaId}|${x.equipamentoId}`, eq: rotulo(x.equipamentoId), osId: x.osId, os: x.osNumero, dia: x.dia,
        // Cancelada antes ou depois do dia é a mesma coisa para quem aprovou: não vira diferença só porque o dia passou
        situacao: textoDaExecucao(x.situacao === "CANCELADA" ? { ...x, situacao: "NAO_REALIZADA" } : x),
        tecnicoId: a?.tecnicoId ?? null, tecnico: a?.tecnico ?? null, observacao: a?.observacao ?? null,
      };
    });
    const doMes = new Set(linhas.flatMap((l) => (l.osId ? [l.osId] : [])));
    saida.set(mes, {
      v: 1, linhas,
      respostas: Object.fromEntries(Object.entries(respostas).filter(([id]) => doMes.has(id))),
      ocorrencias: ocorrencias.filter((o) => dataISO(o.data)!.startsWith(mes)).map((o) => ({ id: o.id, dia: dataISO(o.data)!, eq: rotulo(o.equipamentoId), descricao: o.descricao, gravidade: o.gravidade })),
    });
  }
  return saida;
}

/** As ações do histórico da OS que mexem na execução (o envio, o comentário e a cobrança não dizem quando ela mudou) */
const ACAO_DE_EXECUCAO = /^(OS (editada|reaberta|reagendada|conclu|cancelada|inativada|reativada)|Status|Atividade|Equipamento|Visita|Formul|Respost|Checklist|Hor[áa]rios|Dia )/i;

/** O dia ("AAAA-MM-DD", Brasília) da última mudança depois da aprovação; null = nada registrou quando foi */
async function diaDaMudanca(osIds: string[], ocorrenciaIds: string[], depoisDe: Date): Promise<string | null> {
  const depois = { gt: depoisDe };
  const atividade = { ordemServicoId: { in: osIds } };
  const [hist, feito, checklist, formulario, ocorrencia, os] = await Promise.all([
    prisma.osHistorico.findMany({ where: { ...atividade, criadoEm: depois }, orderBy: { criadoEm: "desc" }, select: { acao: true, criadoEm: true }, take: 200 }),
    prisma.atividadeEquipamento.aggregate({ where: { atividade, feitoEm: depois }, _max: { feitoEm: true } }),
    prisma.checklistResposta.aggregate({ where: { atividade, atualizadoEm: depois }, _max: { atualizadoEm: true } }),
    prisma.formularioResposta.aggregate({ where: { preenchimento: { atividade }, atualizadoEm: depois }, _max: { atualizadoEm: true } }),
    prisma.pmocOcorrencia.aggregate({ where: { id: { in: ocorrenciaIds }, atualizadoEm: depois }, _max: { atualizadoEm: true } }),
    prisma.ordemServico.aggregate({ where: { id: { in: osIds }, atualizadoEm: depois }, _max: { atualizadoEm: true } }),
  ]);
  const certas = [hist.find((h) => ACAO_DE_EXECUCAO.test(h.acao))?.criadoEm, feito._max.feitoEm, checklist._max.atualizadoEm, formulario._max.atualizadoEm, ocorrencia._max.atualizadoEm]
    .filter((d): d is Date => !!d);
  const em = certas.length ? new Date(Math.max(...certas.map((d) => d.getTime()))) : os._max.atualizadoEm;
  return em ? chaveDiaBR(em) : null;
}

/** Os dois lados da comparação só com o que é dos locais dados: quem recebe o relatório de um local não vê os equipamentos dos outros */
async function soDosLocais(lados: ConteudoDoMes[], empresaId: string, unidadeIds: string[]): Promise<ConteudoDoMes[]> {
  const ocorrencias = await prisma.pmocOcorrencia.findMany({
    where: { id: { in: [...new Set(lados.flatMap((c) => c.ocorrencias.map((o) => o.id)))] }, empresaId }, select: { id: true, equipamentoId: true },
  });
  const pedidos = new Set([...lados.flatMap((c) => c.linhas.map((l) => l.k.split("|")[1])), ...ocorrencias.flatMap((o) => (o.equipamentoId ? [o.equipamentoId] : []))]);
  const meus = await prisma.equipamento.findMany({ where: { id: { in: [...pedidos] }, empresaId, unidadeId: { in: unidadeIds } }, select: { id: true } });
  const ids = new Set(meus.map((e) => e.id)), daOcorrencia = new Map(ocorrencias.map((o) => [o.id, o.equipamentoId]));
  return lados.map((c) => soDosEquipamentos(c, ids, daOcorrencia));
}

/** Os locais de um documento ou relatório de parte do plano (null = o plano inteiro) */
export interface LocaisDaComparacao { empresaId: string; unidadeIds: string[] }

/** O registro do mês mudou depois da aprovação, no plano inteiro ou só nos `locais`? (a de antes desta regra não compara: não) */
export async function mudouDepoisDaAprovacao(conteudo: unknown, doMes: ConteudoDoMes | undefined, locais?: LocaisDaComparacao | null): Promise<boolean> {
  const guardado = conteudoDoBanco(conteudo);
  if (!guardado || !doMes || !compararConteudo(guardado, doMes).mudancas.length) return false;
  if (!locais) return true;
  const [antes, agora] = await soDosLocais([guardado, doMes], locais.empresaId, locais.unidadeIds);
  return compararConteudo(antes, agora).mudancas.length > 0;
}

/** O que mudou no mês depois da aprovação, no plano inteiro ou só nos `locais` (null = nada, ou a aprovação é de antes desta regra) */
export async function alteracaoDepoisDaAprovacao(a: { conteudo: unknown; aprovadoEm: Date }, doMes: ConteudoDoMes | undefined, locais?: LocaisDaComparacao | null): Promise<AlteracaoDoMes | null> {
  const guardado = conteudoDoBanco(a.conteudo);
  if (!guardado || !doMes) return null;
  const [antes, agora] = locais ? await soDosLocais([guardado, doMes], locais.empresaId, locais.unidadeIds) : [guardado, doMes];
  const { mudancas, osIds, ocorrenciaIds } = compararConteudo(antes, agora);
  if (!mudancas.length) return null;
  return { titulo: tituloDaAlteracao(await diaDaMudanca(osIds, ocorrenciaIds, a.aprovadoEm)), mudancas };
}

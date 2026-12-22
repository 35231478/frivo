/**
 * Frivo IA no app: os fatos do "Antes de começar" no banco, para o retrato da atividade (vale sem sinal). As regras e o
 * texto moram em lib/tecnico/antes-de-comecar.ts; aqui só as consultas, sempre pela empresa:
 *  - o local é a unidade da OS (OS sem unidade: o mesmo cliente, também sem unidade), como o "Atendimento anterior";
 *  - reclamações e ocorrências só com Ocorrências ligada na empresa; a desta visita e a que esta OS atende não entram;
 *  - chamados do cliente: as outras OS do local abertas pelo Portal, pelo QR Code ou pelo WhatsApp, ainda não fechadas
 *    (sem o rodapé de contato do QR Code);
 *  - medições: só com Equipamentos ligado e Equipamentos › Visualizar (a mesma regra do histórico da ficha);
 *  - tudo dos últimos 365 dias. Valor em reais e telefone não saem (limparTexto).
 *  - Fase 4: o número da OS de cada registro, para o "Onde ver" da linha.
 * Módulo Frivo IA desligado: null (o bloco não aparece).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { configOcorrencias } from "@/lib/ocorrencias/quem-trata-server";
import { ABERTA } from "@/lib/ocorrencias/servidor";
import { ORIGENS_SOLICITACAO, separarDescricao } from "@/lib/solicitacoes";
import { nomeEquipamento } from "@/lib/execucao/vinculos";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { montarLinhas, type AntesDeComecarRetrato, type FatosAntes, type TipoOcorrenciaPendente } from "@/lib/tecnico/antes-de-comecar";
import type { OrigemOS, StatusOS } from "@prisma/client";

/** Até quantos dias para trás o bloco procura */
export const DIAS_ANTES_DE_COMECAR = 365;
const STATUS_ABERTOS: StatusOS[] = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"];
const TIPOS_PENDENTES: TipoOcorrenciaPendente[] = ["PARADO", "IMPEDIMENTO", "ATENCAO"];

/** A data sem hora (@db.Date) ao meio-dia UTC: no fuso do Brasil continua o mesmo dia */
const diaIso = (d: Date) => `${d.toISOString().slice(0, 10)}T12:00:00.000Z`;
const nomeCurto = (e: { nome: string | null; marca: string; modelo: string }) => e.nome?.trim() || nomeEquipamento(e);
const SELECT_NOME = { nome: true, marca: true, modelo: true } as const;
type OsDaOcorrencia = { numero: string; empresaId: string } | null;
/** Fase 4: a OS onde a ocorrência foi registrada (a da visita; sem ela, a OS ligada), só da mesma empresa */
function osDaOcorrencia(x: { atividade: { ordemServico: OsDaOcorrencia } | null; ordemServico: OsDaOcorrencia }, empresaId: string): string | null {
  const os = x.atividade?.ordemServico ?? x.ordemServico;
  return os && os.empresaId === empresaId ? os.numero : null;
}

export interface OpcoesAntes {
  /**
   * O "Atendimento anterior" do retrato: havendo o cartão, a linha da última visita é ELE (a data e o título; o toque
   * abre o cartão), para a tela não mostrar duas "últimas visitas" com datas diferentes
   */
  anterior: { id: string; titulo: string; concluidaEm: string | null; outraOs?: string } | null;
  /** A visita está encerrada como "Não concluída" agora (o app já mostra): o motivo não se repete aqui */
  naoConcluidaAgora: boolean;
  quem: { permissoes: unknown; role?: string | null };
  agora?: Date;
}

/** Os fatos do local desta OS (sem os textos) */
export async function fatosAntesDeComecar(empresaId: string, osId: string, atividadeId: string, o: OpcoesAntes): Promise<FatosAntes | null> {
  const agora = o.agora ?? new Date();
  const desde = new Date(agora.getTime() - DIAS_ANTES_DE_COMECAR * 86_400_000);
  const [os, vinculos, modulos, ocorr] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { clienteId: true, unidadeId: true, equipamentoId: true } }),
    prisma.atividadeEquipamento.findMany({ where: { atividade: { ordemServicoId: osId, empresaId } }, select: { equipamentoId: true } }),
    mapaDeModulos(empresaId, ["equipamentos"]),
    configOcorrencias(empresaId),
  ]);
  if (!os) return null;
  const local = os.unidadeId ? { unidadeId: os.unidadeId } : { clienteId: os.clienteId, unidadeId: null };
  const idsOs = [...new Set([os.equipamentoId, ...vinculos.map((v) => v.equipamentoId)].filter((x): x is string => !!x))];
  const verMedicoes = modulos.equipamentos && pode(o.quem.permissoes as Permissoes, "equipamentos", "visualizar", o.quem.role ?? undefined);

  const [ultima, ocorrencias, chamados, pausa, medicoes] = await Promise.all([
    prisma.atividadeOs.findFirst({
      where: { empresaId, status: "CONCLUIDA", id: { not: atividadeId }, concluidaEm: { gte: desde, lte: agora }, ordemServico: { empresaId, ...local } },
      orderBy: [{ concluidaEm: "desc" }, { id: "asc" }],
      select: {
        id: true, titulo: true, resumo: true, concluidaEm: true, recadoProxima: true, recadoProximaEm: true, ordemServico: { select: { numero: true } },
        equipamentos: { select: { situacao: true, necessidade: true, feitoEm: true, equipamento: { select: { ...SELECT_NOME, empresaId: true } } } },
      },
    }),
    ocorr.ligadas ? prisma.pmocOcorrencia.findMany({
      where: {
        empresaId, ...ABERTA, ...local, tipo: { in: ["RECLAMACAO", ...TIPOS_PENDENTES] }, data: { gte: desde },
        // a aberta nesta visita e a que esta OS veio resolver já estão na tela (o "diferente de" do banco perde o vazio)
        AND: [{ OR: [{ atividadeId: null }, { atividadeId: { not: atividadeId } }] }, { OR: [{ osCorretivaId: null }, { osCorretivaId: { not: osId } }] }],
      },
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
      take: 20,
      select: {
        tipo: true, descricao: true, data: true, equipamento: { select: SELECT_NOME },
        // Fase 4: a OS onde foi registrada (a da visita; sem ela, a OS ligada), para o "Onde ver"
        atividade: { select: { ordemServico: { select: { numero: true, empresaId: true } } } }, ordemServico: { select: { numero: true, empresaId: true } },
      },
    }) : Promise.resolve([]),
    prisma.ordemServico.findMany({
      where: { empresaId, ...local, id: { not: osId }, origem: { in: [...ORIGENS_SOLICITACAO] as OrigemOS[] }, status: { in: STATUS_ABERTOS }, criadoEm: { gte: desde } },
      orderBy: { criadoEm: "desc" },
      take: 10,
      select: { numero: true, chamadoNumero: true, descricao: true, chamadoAbertoEm: true, criadoEm: true },
    }),
    o.naoConcluidaAgora ? Promise.resolve(null) : prisma.atividadePausa.findFirst({
      where: { empresaId, atividadeId, naoConcluida: true, atividade: { status: { in: ["AGENDADA", "EM_ANDAMENTO"] } } },
      orderBy: { inicio: "desc" },
      select: { motivo: true, observacao: true, inicio: true, fim: true },
    }),
    verMedicoes && idsOs.length ? prisma.$queryRaw<{ equipamento_id: string; texto_item: string; valor: Prisma.Decimal | null; unidade: string | null; fora_da_faixa: boolean; quando: Date; os: string }[]>`
      WITH ult AS (
        SELECT DISTINCT ON (ae.equipamento_id) ae.equipamento_id, a.id AS atividade_id, a.concluida_em AS quando
        FROM atividade_equipamentos ae JOIN atividades_os a ON a.id = ae.atividade_id
        WHERE a.empresa_id = ${empresaId} AND ae.equipamento_id IN (${Prisma.join(idsOs)}) AND a.id <> ${atividadeId}
          AND a.status = 'CONCLUIDA' AND a.concluida_em >= ${desde} AND a.concluida_em <= ${agora}
        ORDER BY ae.equipamento_id, a.concluida_em DESC, a.id
      )
      SELECT r.equipamento_id, r.texto_item, r.valor, r.unidade, r.fora_da_faixa, u.quando, o.numero AS os
      FROM ult u JOIN checklist_respostas r ON r.atividade_id = u.atividade_id AND r.equipamento_id = u.equipamento_id
        JOIN atividades_os a2 ON a2.id = u.atividade_id JOIN ordens_servico o ON o.id = a2.ordem_servico_id AND o.empresa_id = ${empresaId}
      WHERE r.empresa_id = ${empresaId} AND (r.fora_da_faixa OR r.status = 'ATENCAO')
      ORDER BY u.quando DESC, r.fora_da_faixa DESC, r.texto_item
      LIMIT 20
    ` : Promise.resolve([]),
  ]);

  const nomes = medicoes.length
    ? new Map((await prisma.equipamento.findMany({ where: { empresaId, id: { in: [...new Set(medicoes.map((m) => m.equipamento_id))] } }, select: { id: true, ...SELECT_NOME } }))
      .map((e) => [e.id, nomeCurto(e)]))
    : new Map<string, string>();
  const quandoUltima = ultima?.concluidaEm?.toISOString() ?? null;
  const osUltima = ultima?.ordemServico.numero ?? null;
  return {
    reclamacoes: ocorrencias.filter((x) => x.tipo === "RECLAMACAO").map((x) => ({ descricao: x.descricao, data: diaIso(x.data), os: osDaOcorrencia(x, empresaId) })),
    chamados: chamados.map((c) => ({ numero: c.chamadoNumero || c.numero, descricao: separarDescricao(c.descricao ?? "").texto, abertoEm: (c.chamadoAbertoEm ?? c.criadoEm).toISOString(), os: c.numero })),
    ocorrencias: ocorrencias.filter((x) => x.tipo !== "RECLAMACAO").map((x) => ({
      tipo: x.tipo as TipoOcorrenciaPendente, descricao: x.descricao, data: diaIso(x.data), equipamento: x.equipamento ? nomeCurto(x.equipamento) : null, os: osDaOcorrencia(x, empresaId),
    })),
    situacoes: (ultima?.equipamentos ?? [])
      // o equipamento de outra empresa (vínculo torto) não aparece
      .filter((e) => e.equipamento.empresaId === empresaId && (e.situacao === "PARADO" || e.situacao === "COM_RESTRICAO" || e.necessidade?.trim()))
      .map((e) => ({
        equipamento: nomeCurto(e.equipamento), situacao: e.situacao === "PARADO" || e.situacao === "COM_RESTRICAO" ? e.situacao : null,
        necessidade: e.necessidade?.trim() || null, data: (e.feitoEm?.toISOString() ?? quandoUltima)!, os: osUltima,
      })),
    naoConcluida: pausa ? { motivo: pausa.motivo, observacao: pausa.observacao, data: (pausa.fim ?? pausa.inicio).toISOString() } : null,
    // O recado da anterior já está no cartão "Atendimento anterior"
    recado: ultima?.recadoProxima?.trim() && ultima.id !== o.anterior?.id ? { texto: ultima.recadoProxima, data: (ultima.recadoProximaEm?.toISOString() ?? quandoUltima)!, os: osUltima } : null,
    medicoes: medicoes.map((m) => ({
      equipamento: nomes.get(m.equipamento_id) ?? "Equipamento", item: m.texto_item, valor: m.valor == null ? null : Number(m.valor), unidade: m.unidade,
      foraDaFaixa: m.fora_da_faixa, data: m.quando.toISOString(), os: m.os,
    })),
    ultimaVisita: o.anterior?.concluidaEm ? { atividadeId: o.anterior.id, data: o.anterior.concluidaEm, titulo: o.anterior.titulo, resumo: null, os: o.anterior.outraOs ?? null }
      : ultima && quandoUltima ? { atividadeId: ultima.id, data: quandoUltima, titulo: ultima.titulo, resumo: ultima.resumo?.trim() || null, os: osUltima } : null,
  };
}

/** O bloco do retrato: null com o módulo Frivo IA desligado ou sem nenhum fato */
export async function antesDeComecarParaRetrato(empresaId: string, osId: string, atividadeId: string, o: OpcoesAntes): Promise<AntesDeComecarRetrato | null> {
  const { [MODULO_IA]: ligado } = await mapaDeModulos(empresaId, [MODULO_IA]);
  if (!ligado) return null;
  const fatos = await fatosAntesDeComecar(empresaId, osId, atividadeId, o);
  if (!fatos) return null;
  const linhas = montarLinhas(fatos, o.anterior?.id ?? null);
  return linhas.length ? { linhas } : null;
}

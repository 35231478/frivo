import { ficouParaDepois, temTempo } from "@/lib/rotinas/tempo";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { soEmUso } from "@/lib/rotinas/servidor";
import { pode, permissoesDoUsuario } from "@/lib/permissoes";
import { aFaturarDoMes, gerarFaturasDoMes } from "@/lib/faturamento/faturar-mes-server";
import {
  avisoDoResumo, chaveCompetencia, chavesValidas, competenciaDoAutomatico, competenciaPadrao, DIA_CORTE_PADRAO, limitarDia, marcacaoInicial, rodadaInterrompida,
  type AFaturar, type Competencia, type ResumoAutomatico,
} from "@/lib/faturamento/faturar-mes";

/**
 * Faturar o mês (PR4): a geração automática, na rotina diária (app/api/cron/faturar-contratos).
 * Só a empresa que ligou "Faturar o mês sozinho" (Configurações; desligado por padrão), no dia escolhido, o mês que
 * acabou, uma vez por competência. Faz o mesmo que o "Gerar faturas" com tudo o que vem marcado, em nome de quem
 * ligou (precisa continuar ativo e com Financeiro › Medições; a NFS-e só sai se tiver Financeiro › Fiscal). Grava o
 * resumo, que o sino mostra por alguns dias. Erro numa empresa não para as outras.
 */
/**
 * Quem responde pela geração automática, se ainda pode: ativo, da empresa e com Financeiro › Medições. Null = não pode
 * mais (a rodada recusa; a tela avisa e o próximo Salvar passa para quem salvou — caçada de configurações C-2).
 */
export async function responsavelValido(empresaId: string, usuarioId: string | null) {
  const u = usuarioId
    ? await prisma.usuario.findFirst({
        where: { id: usuarioId, empresaId, ativo: true },
        select: { id: true, nome: true, role: true, perfilAcesso: { select: { permissoes: true, ativo: true } } },
      })
    : null;
  const permissoes = u ? permissoesDoUsuario(u) : null;
  return u && pode(permissoes, "financeiro", "medicoes", u.role) ? { ...u, permissoes } : null;
}

export async function faturarMesDaEmpresa(empresaId: string, usuarioId: string | null, comp: Competencia): Promise<ResumoAutomatico> {
  const competencia = chaveCompetencia(comp);
  const u = await responsavelValido(empresaId, usuarioId);
  const permissoes = u?.permissoes ?? null;
  if (!u) {
    return { competencia, faturas: 0, total: 0, fora: 0, erro: "Quem ligou a geração automática não está mais ativo ou perdeu a permissão de faturar. Ligue de novo em Configurações." };
  }
  const dados = await aFaturarDoMes(empresaId, comp);
  // O contrato com faturamento automático que aparece aqui teve a fatura cancelada por alguém: só uma pessoa refaz
  const automaticos = await prisma.contrato.findMany({ where: { empresaId, faturamentoAutomatico: true }, select: { id: true } });
  const deles = new Set(automaticos.map((c) => `contrato:${c.id}`));
  const marcadas = new Set([...marcacaoInicial(dados)].filter((chave) => !deles.has(chave)));
  const selecao = dados.clientes.map((c) => ({ clienteId: c.id, chaves: chavesValidas(c, marcadas) })).filter((s) => s.chaves.length);
  if (!selecao.length) return { competencia, faturas: 0, total: 0, fora: 0 };
  const r = await gerarFaturasDoMes({
    empresaId, usuarioId: u.id, competencia: comp, selecao, podeEmitirNota: pode(permissoes, "financeiro", "fiscal", u.role),
  });
  return { competencia, faturas: r.faturas.length, total: r.total, fora: r.fora.length };
}

async function gerarEGuardar(c: { empresaId: string; faturarMesAutoPorId: string | null }, comp: Competencia): Promise<ResumoAutomatico> {
  let resumo: ResumoAutomatico;
  try {
    resumo = await faturarMesDaEmpresa(c.empresaId, c.faturarMesAutoPorId, comp);
  } catch (err) {
    console.error("[faturar-mes-auto]", c.empresaId, err);
    resumo = { competencia: chaveCompetencia(comp), faturas: 0, total: 0, fora: 0, erro: "A geração automática falhou. Abra o Faturar o mês e gere à mão." };
  }
  await prisma.configuracao.update({
    where: { empresaId: c.empresaId },
    data: { faturarMesUltimoResumo: resumo as unknown as Prisma.InputJsonValue },
  });
  return resumo;
}

export async function rodarFaturarMesAutomatico(agora: Date = new Date()) {
  // sem-empresa: rotina do Frivo; lê as empresas com o faturamento automático e anda uma por vez
  const cfgs = await prisma.configuracao.findMany({
    where: { faturarMesAuto: true },
    select: { empresaId: true, faturarMesDia: true, faturarMesUltima: true, faturarMesUltimaEm: true, faturarMesUltimoResumo: true, faturarMesAutoPorId: true },
  });
  const emUso = new Set(await soEmUso(cfgs.map((c) => c.empresaId), agora));
  const feitas: { empresaId: string; resumo: ResumoAutomatico }[] = [];
  for (const c of cfgs) {
    if (!emUso.has(c.empresaId)) continue;
    const comp = competenciaDoAutomatico({ auto: true, dia: c.faturarMesDia, ultima: c.faturarMesUltima }, agora);
    if (!temTempo()) { ficouParaDepois(); continue; }
    const interrompida = comp ? null : rodadaInterrompida(
      { ultima: c.faturarMesUltima, em: c.faturarMesUltimaEm, resumo: (c.faturarMesUltimoResumo ?? null) as ResumoAutomatico | null }, agora);
    if (interrompida) {
      // Parou no meio: gera o que faltou (o que já saiu não está mais a faturar). Só uma rodada assume
      const assumiu = await prisma.configuracao.updateMany({
        where: { empresaId: c.empresaId, faturarMesAuto: true, faturarMesUltima: c.faturarMesUltima, faturarMesUltimaEm: c.faturarMesUltimaEm },
        data: { faturarMesUltimaEm: agora },
      });
      if (assumiu.count) feitas.push({ empresaId: c.empresaId, resumo: await gerarEGuardar(c, interrompida) });
      continue;
    }
    if (!comp) continue;
    // Marca a competência ANTES de gerar: uma segunda chamada da rotina no mesmo dia não gera de novo
    const marcou = await prisma.configuracao.updateMany({
      where: { empresaId: c.empresaId, faturarMesAuto: true, OR: [{ faturarMesUltima: null }, { faturarMesUltima: { not: chaveCompetencia(comp) } }] },
      data: { faturarMesUltima: chaveCompetencia(comp), faturarMesUltimaEm: agora },
    });
    if (!marcou.count) continue;
    feitas.push({ empresaId: c.empresaId, resumo: await gerarEGuardar(c, comp) });
  }
  return { faturarMes: feitas.length };
}

/** PR4: a competência que o "Faturar o mês" abre, pelo dia de corte da empresa (padrão 10) */
export async function competenciaPadraoDaEmpresa(empresaId: string, agora: Date = new Date()): Promise<Competencia> {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { faturarMesCorte: true } });
  return competenciaPadrao(agora, limitarDia(cfg?.faturarMesCorte, DIA_CORTE_PADRAO));
}

/**
 * O "A faturar" que a tela abre sem mês escolhido: o mês padrão; se nele não sobrou nada (dezembro já faturado, em 4 de
 * janeiro), o mês atual, quando ele tem o que faturar. A geração automática segue só o mês padrão.
 */
export async function aFaturarAoAbrir(empresaId: string, agora: Date = new Date()): Promise<AFaturar> {
  const padrao = await competenciaPadraoDaEmpresa(empresaId, agora);
  const dados = await aFaturarDoMes(empresaId, padrao);
  const atual = competenciaPadrao(agora, 0);
  if (dados.clientes.length || (padrao.ano === atual.ano && padrao.mes === atual.mes)) return dados;
  const doAtual = await aFaturarDoMes(empresaId, atual);
  return doAtual.clientes.length ? doAtual : dados;
}

/** PR4: o aviso do sino — a geração automática dos últimos dias (com fatura ou com erro); null = nada a avisar */
export async function avisoDoFaturarMes(empresaId: string, agora: Date = new Date()): Promise<ResumoAutomatico | null> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { faturarMesUltimaEm: true, faturarMesUltimoResumo: true } });
  return avisoDoResumo(c?.faturarMesUltimaEm ?? null, (c?.faturarMesUltimoResumo ?? null) as ResumoAutomatico | null, agora);
}

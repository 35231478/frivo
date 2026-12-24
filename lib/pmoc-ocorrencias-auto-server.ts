/**
 * PMOC — OCORRÊNCIAS AUTOMÁTICAS (servidor). As regras puras estão em lib/pmoc-ocorrencias-auto.ts.
 *
 *  - `sincronizarOcorrenciaDaResposta`: chamada depois de gravar uma resposta (ou a foto de um item) do checklist.
 *    "Atenção"/fora da faixa em equipamento coberto por plano vigente → a ocorrência (idempotente pela resposta);
 *    a resposta corrigida para conforme desfaz a ocorrência que o escritório ainda não viu.
 *  - `sincronizarOcorrenciasDaOs`: chamada depois de qualquer mudança da OS (criação, atividades, status,
 *    cancelamento). Uma ocorrência por equipamento coberto; situação e resolução seguem a OS enquanto o escritório
 *    não mexer nelas; o resto (texto) segue a OS só até o escritório mexer na ocorrência.
 *  - `previaDoPeriodo` / `trazerDoPeriodo`: o retroativo, só com a confirmação do escritório.
 *
 * Nada aqui pode derrubar quem chamou (app, OS): os ganchos usam `semDerrubar`.
 *
 * Loja de Módulos: com o PMOC DESLIGADO os dois ganchos não fazem nada (nem criam, nem mexem) — `if`, nunca
 * erro: a OS e o checklist seguem normalmente. Religando, a próxima mudança de cada OS volta a sincronizar a
 * dela; o que aconteceu no intervalo só entra pelo "trazer do período", com a confirmação do escritório.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { temModulo } from "@/lib/modulos/servidor";
import { conteudoFotoAtendimento, SELECT_LEITURA_FOTO_ATENDIMENTO } from "@/lib/arquivos/foto-atendimento";
import { cobertoPeloPlano, dataISO, hojeISO } from "@/lib/pmoc";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { ErroOcorrencia } from "@/lib/pmoc-ocorrencias-server";
import { LABELS_SITUACAO, ROTULO_GERAL, rotuloDoEquipamento, TAMANHO_MAX_ANEXO_OCORRENCIA, TIPOS_ANEXO_OCORRENCIA, type SituacaoOcorrencia } from "@/lib/pmoc-ocorrencias";
import {
  ACAO_AUTO_APP, ACAO_AUTO_DESFEITA, ACAO_AUTO_FORA_DA_OS, ACAO_AUTO_LOCAL_COM_EQUIPAMENTO, ACAO_AUTO_OS, ACAO_AUTO_RETIRADA, ACAO_AUTO_SITUACAO, ACAO_AUTO_VOLTOU, ACAO_TRAZIDAS,
  GRAVIDADE_PADRAO_APP, GRAVIDADES_DO_SINO, ORIGEM_APP, ORIGEM_CHECKLIST, ORIGEM_OS, ORIGENS_AUTOMATICAS, ORIGENS_DO_CHECKLIST, origemDoCanal, type CanalDoChecklist,
  descricaoDaOs, descricaoDaResposta, gravidadeDaPrioridade, osGeraOcorrencia, resolucaoDaOs, respostaPedeOcorrencia, situacaoDaOs,
} from "@/lib/pmoc-ocorrencias-auto";

type Db = Prisma.TransactionClient | typeof prisma;
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Os ganchos nunca derrubam o fluxo de quem chamou (a resposta do técnico, a OS): o erro só vai para o log */
export async function semDerrubar(oque: string, fazer: () => Promise<unknown>): Promise<void> {
  try { await fazer(); }
  catch (e) { console.error(`Ocorrência automática do PMOC (${oque}) não foi gravada`, e); }
}

/**
 * O plano VIGENTE (publicado, ativo, começado e não expirado no `diaIso`) que cobre o equipamento: ele está no plano,
 * ativo e no cliente do plano. Com mais de um (não deveria: B-1), o que vence por último.
 */
export async function planoVigenteDoEquipamento(db: Db, empresaId: string, equipamentoId: string, diaIso: string): Promise<{ id: string; clienteId: string } | null> {
  return (await planosVigentesDosEquipamentos(db, empresaId, [equipamentoId], diaIso)).get(equipamentoId) ?? null;
}

/** O mesmo, para todos de uma vez: a OS de 200 equipamentos fazia 4 idas ao banco por equipamento (800 por abertura) */
export async function planosVigentesDosEquipamentos(db: Db, empresaId: string, equipamentoIds: string[], diaIso: string): Promise<Map<string, { id: string; clienteId: string }>> {
  if (!equipamentoIds.length) return new Map();
  const d = dia(diaIso);
  const ligacoes = await db.pmocEquipamento.findMany({
    where: { equipamentoId: { in: equipamentoIds }, pmoc: { empresaId, ativo: true, status: "PUBLICADO", dataInicio: { lte: d }, dataExpiracao: { gte: d } } },
    select: { equipamentoId: true, pmoc: { select: { id: true, clienteId: true, dataExpiracao: true } }, equipamento: { select: { ativo: true, unidade: { select: { clienteId: true } } } } },
  });
  const planos = new Map<string, { id: string; clienteId: string }>();
  for (const l of ligacoes.filter((x) => cobertoPeloPlano(x.equipamento, x.pmoc.clienteId)).sort((a, b) => b.pmoc.dataExpiracao.getTime() - a.pmoc.dataExpiracao.getTime()))
    if (!planos.has(l.equipamentoId)) planos.set(l.equipamentoId, { id: l.pmoc.id, clienteId: l.pmoc.clienteId });
  return planos;
}

/**
 * Item 4 (PMOC 12/2026): o plano VIGENTE do LOCAL (publicado, ativo, começado e não expirado no `diaIso`), do mesmo
 * cliente. Serve à OS sem equipamento: ela entra como ocorrência do local ("Geral da unidade"). Com mais de um plano
 * no local (permitido: um por sistema), o que vence por último.
 */
export async function planoVigenteDoLocal(db: Db, empresaId: string, unidadeId: string, clienteId: string, diaIso: string): Promise<{ id: string; clienteId: string } | null> {
  const d = dia(diaIso);
  return db.pmoc.findFirst({
    where: { empresaId, unidadeId, clienteId, ativo: true, status: "PUBLICADO", dataInicio: { lte: d }, dataExpiracao: { gte: d } },
    orderBy: [{ dataExpiracao: "desc" }, { criadoEm: "asc" }], select: { id: true, clienteId: true },
  });
}

const detalheCurto = (descricao: string, equipamento: string | null) => `${equipamento ?? "Geral"}: ${descricao.replace(/\s+/g, " ")}`.slice(0, 400);
const ehDuplicado = (e: unknown) => (e as { code?: string })?.code === "P2002";

/* ───────── 1. a resposta do checklist ───────── */

/** A foto do item, como anexo da ocorrência (só data URL de imagem até o limite do anexo; o resto fica sem anexo) */
function anexoDaFoto(url: string | null | undefined, item: string) {
  if (!url) return { anexo: null, anexoNome: null, anexoTipo: null, anexoTamanho: null };
  const m = /^data:([^;,]+);base64,([\s\S]*)$/.exec(url);
  const tipo = m?.[1] ?? "";
  const tamanho = m ? Math.floor((m[2].length * 3) / 4) : 0;
  if (!m || !(TIPOS_ANEXO_OCORRENCIA as readonly string[]).includes(tipo) || tamanho > TAMANHO_MAX_ANEXO_OCORRENCIA)
    return { anexo: null, anexoNome: null, anexoTipo: null, anexoTamanho: null };
  const ext = tipo === "image/png" ? "png" : tipo === "application/pdf" ? "pdf" : "jpg";
  const nome = `foto-${item.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60) || "item"}.${ext}`;
  return { anexo: url, anexoNome: nome, anexoTipo: tipo, anexoTamanho: tamanho };
}

const SELECT_RESPOSTA = {
  id: true, status: true, observacao: true, textoItem: true, valor: true, unidade: true, faixaMin: true, faixaMax: true, foraDaFaixa: true, respondidoEm: true,
  atividade: { select: { ordemServicoId: true } },
  respondidoPor: { select: { role: true } },
} satisfies Prisma.ChecklistRespostaSelect;
type Resposta = Prisma.ChecklistRespostaGetPayload<{ select: typeof SELECT_RESPOSTA }>;
const paraRegra = (r: Resposta) => ({
  status: r.status, observacao: r.observacao, textoItem: r.textoItem, valor: r.valor === null ? null : Number(r.valor), unidade: r.unidade,
  faixaMin: r.faixaMin === null ? null : Number(r.faixaMin), faixaMax: r.faixaMax === null ? null : Number(r.faixaMax), foraDaFaixa: r.foraDaFaixa,
});

/**
 * A última foto do item, como data URL, no banco ou no armazenamento de arquivos (R1). `tem` sem `url`: a foto existe,
 * mas o armazenamento não respondeu agora.
 */
async function fotoDoItem(db: Db, a: { empresaId: string; atividadeId: string; equipamentoId: string; itemId: string }): Promise<{ tem: boolean; url: string | null }> {
  const f = await db.fotoAtendimento.findFirst({ where: { atividadeId: a.atividadeId, equipamentoId: a.equipamentoId, itemId: a.itemId }, orderBy: { criadoEm: "desc" }, select: SELECT_LEITURA_FOTO_ATENDIMENTO });
  return f ? { tem: true, url: await conteudoFotoAtendimento(a.empresaId, f) } : { tem: false, url: null };
}

/** Cria a ocorrência da resposta no plano (usada pelo gancho e pelo "Trazer do período") */
async function criarDaResposta(tx: Db, a: { empresaId: string; pmocId: string; resposta: Resposta; atividadeId: string; equipamentoId: string; itemId: string; usuarioId: string | null; vista: Date | null; historico: boolean; origem: string }) {
  const foto = await fotoDoItem(tx, a);
  const descricao = descricaoDaResposta(paraRegra(a.resposta));
  const o = await tx.pmocOcorrencia.create({
    data: {
      empresaId: a.empresaId, pmocId: a.pmocId, equipamentoId: a.equipamentoId, data: dia(hojeISO(a.resposta.respondidoEm ?? new Date())), descricao,
      gravidade: GRAVIDADE_PADRAO_APP, situacao: "ABERTA", origem: a.origem, ordemServicoId: a.resposta.atividade.ordemServicoId, atividadeId: a.atividadeId,
      checklistRespostaId: a.resposta.id, criadoPorId: a.usuarioId, vistaEm: a.vista, ...anexoDaFoto(foto.url, a.resposta.textoItem),
    },
    select: { id: true, equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true } } },
  });
  if (a.historico) await registrarHistorico(tx, { pmocId: a.pmocId, usuarioId: a.usuarioId, acao: ACAO_AUTO_APP, detalhes: detalheCurto(descricao, o.equipamento ? rotuloDoEquipamento(o.equipamento) : null) });
  return o.id;
}

/**
 * Depois de gravar a resposta (ou a foto) de UM item de UM equipamento numa atividade. Idempotente: chamar de novo
 * (reenvio do app offline) não duplica — a ocorrência é única pela resposta.
 */
export async function sincronizarOcorrenciaDaResposta(a: { empresaId: string; atividadeId: string; equipamentoId: string; itemId: string; usuarioId: string | null; canal?: CanalDoChecklist }): Promise<void> {
  if (!(await temModulo(a.empresaId, "pmoc"))) return;
  const r = await prisma.checklistResposta.findUnique({
    where: { atividadeId_equipamentoId_itemId: { atividadeId: a.atividadeId, equipamentoId: a.equipamentoId, itemId: a.itemId } }, select: SELECT_RESPOSTA,
  });
  const atual = r ? await prisma.pmocOcorrencia.findUnique({
    where: { checklistRespostaId: r.id },
    select: { id: true, pmocId: true, origem: true, vistaEm: true, ativo: true, descricao: true, anexoNome: true, empresaId: true },
  }) : null;
  if (atual && atual.empresaId !== a.empresaId) return;

  // Voltou a conforme (ou não pede mais): desfaz a automática que o escritório ainda não viu
  if (!r || !respostaPedeOcorrencia(r)) {
    if (!atual || !(ORIGENS_DO_CHECKLIST as readonly string[]).includes(atual.origem) || atual.vistaEm) return;
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.pmocOcorrencia.deleteMany({ where: { id: atual.id, vistaEm: null } });
      if (count) await registrarHistorico(tx, { pmocId: atual.pmocId, usuarioId: a.usuarioId, acao: ACAO_AUTO_DESFEITA, detalhes: atual.descricao.slice(0, 400) });
    });
    return;
  }

  // Já existe: enquanto ninguém do escritório mexeu, o texto e a foto acompanham o que o técnico completa
  if (atual) {
    if (atual.vistaEm || !atual.ativo || !(ORIGENS_DO_CHECKLIST as readonly string[]).includes(atual.origem)) return;
    const foto = await fotoDoItem(prisma, a);
    const descricao = descricaoDaResposta(paraRegra(r));
    // R1: a foto está no armazenamento e ele não respondeu agora: a foto da ocorrência fica como está (só o texto segue)
    if (foto.tem && !foto.url) {
      if (descricao !== atual.descricao) await prisma.pmocOcorrencia.updateMany({ where: { id: atual.id, vistaEm: null }, data: { descricao } });
      return;
    }
    const anexo = anexoDaFoto(foto.url, r.textoItem);
    if (descricao === atual.descricao && anexo.anexoNome === atual.anexoNome && foto.tem === !!atual.anexoNome) return;
    await prisma.pmocOcorrencia.updateMany({ where: { id: atual.id, vistaEm: null }, data: { descricao, ...anexo } });
    return;
  }

  const plano = await planoVigenteDoEquipamento(prisma, a.empresaId, a.equipamentoId, hojeISO(r.respondidoEm ?? new Date()));
  if (!plano) return;
  try {
    await prisma.$transaction((tx) => criarDaResposta(tx, { ...a, pmocId: plano.id, resposta: r, vista: null, historico: true, origem: origemDoCanal(a.canal) }));
  } catch (e) {
    if (!ehDuplicado(e)) throw e; // o mesmo envio chegou duas vezes ao mesmo tempo: a outra já criou
  }
}

/* ───────── 2. a OS corretiva ou o chamado ───────── */

const SELECT_OS = {
  id: true, numero: true, status: true, origem: true, periodoRecorrencia: true, descricao: true, prioridade: true, criadoEm: true, chamadoAbertoEm: true,
  dataConclusao: true, clienteId: true, unidadeId: true, equipamentoId: true, orcamentoOrigemId: true,
  atividades: { select: { id: true, status: true, resumo: true, equipamentos: { select: { equipamentoId: true, observacao: true } } } },
  _count: { select: { pmocExecucoes: true } },
} satisfies Prisma.OrdemServicoSelect;
type Os = Prisma.OrdemServicoGetPayload<{ select: typeof SELECT_OS }>;

const equipamentosDaOs = (os: Os) => [...new Set([os.equipamentoId, ...os.atividades.flatMap((t) => t.equipamentos.map((e) => e.equipamentoId))].filter((x): x is string => !!x))];
const diaDaAbertura = (os: Os) => hojeISO(os.chamadoAbertoEm ?? os.criadoEm);
const fimDaOs = (os: Os, equipamentoId: string | null) => {
  const situacao = situacaoDaOs(os.status);
  if (situacao !== "RESOLVIDA") return { situacao, resolvidaEm: null, resolucao: null };
  const resolucao = resolucaoDaOs(os.atividades.map((t) => ({ status: t.status, resumo: t.resumo, observacaoDoEquipamento: t.equipamentos.find((e) => e.equipamentoId === equipamentoId)?.observacao ?? null })));
  return { situacao, resolvidaEm: dia(hojeISO(os.dataConclusao ?? new Date())), resolucao };
};
const geraOcorrencia = (os: Os) => osGeraOcorrencia({ origem: os.origem, periodoRecorrencia: os.periodoRecorrencia, temExecucaoPmoc: os._count.pmocExecucoes > 0 });

/** A OS nasceu de uma ocorrência: é a corretiva gerada dela, ou veio do orçamento gerado dela */
async function osDeOcorrencia(os: { id: string; orcamentoOrigemId: string | null }): Promise<boolean> {
  // A34: a Ocorrência fora do PMOC (tipo gravado) não conta; a corretiva dela entra no livro do plano como toda OS
  return (await prisma.pmocOcorrencia.count({ where: { tipo: null, OR: [{ osCorretivaId: os.id }, ...(os.orcamentoOrigemId ? [{ orcamentoId: os.orcamentoOrigemId }] : [])] } })) > 0;
}

/** Cria a ocorrência da OS para UM equipamento no plano (usada pelo gancho e pelo "Trazer do período") */
async function criarDaOs(tx: Db, a: { empresaId: string; pmocId: string; os: Os; equipamentoId: string | null; usuarioId: string | null; vista: Date | null; historico: boolean }) {
  const fim = fimDaOs(a.os, a.equipamentoId);
  const descricao = descricaoDaOs(a.os.descricao);
  const o = await tx.pmocOcorrencia.create({
    data: {
      empresaId: a.empresaId, pmocId: a.pmocId, equipamentoId: a.equipamentoId, data: dia(diaDaAbertura(a.os)), descricao, gravidade: gravidadeDaPrioridade(a.os.prioridade),
      situacao: fim.situacao ?? "ABERTA", resolvidaEm: fim.resolvidaEm, resolucao: fim.resolucao, origem: ORIGEM_OS, ordemServicoId: a.os.id,
      criadoPorId: a.usuarioId, vistaEm: a.vista,
    },
    select: { id: true, equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true } } },
  });
  if (a.historico) await registrarHistorico(tx, { pmocId: a.pmocId, usuarioId: a.usuarioId, acao: ACAO_AUTO_OS, detalhes: `${a.os.numero} · ${detalheCurto(descricao, o.equipamento ? rotuloDoEquipamento(o.equipamento) : null)}`.slice(0, 400) });
  return o.id;
}

/**
 * Depois de qualquer mudança da OS. Idempotente (chamar de novo sem mudança não grava nada) e serializado por OS
 * (duas mudanças ao mesmo tempo não criam duas ocorrências).
 */
export async function sincronizarOcorrenciasDaOs(osId: string, empresaId: string, usuarioId: string | null = null): Promise<void> {
  if (!(await temModulo(empresaId, "pmoc"))) return;
  const os = await lerPorPartes({ where: { id: osId, empresaId }, select: SELECT_OS } satisfies Prisma.OrdemServicoFindFirstArgs, (a) => prisma.ordemServico.findFirst(a), 2);
  if (!os || !geraOcorrencia(os)) return;
  const equips = equipamentosDaOs(os);
  const [deOcorrencia, automaticas, comPlano] = await Promise.all([
    osDeOcorrencia(os),
    prisma.pmocOcorrencia.count({ where: { empresaId, ordemServicoId: os.id, origem: ORIGEM_OS } }),
    equips.length ? planosVigentesDosEquipamentos(prisma, empresaId, equips, diaDaAbertura(os)).then((m) => m.size > 0)
      : os.unidadeId ? planoVigenteDoLocal(prisma, empresaId, os.unidadeId, os.clienteId, diaDaAbertura(os)).then((pl) => !!pl) : false,
  ]);
  // A OS gerada de uma ocorrência (ou do orçamento gerado de uma) não vira outra: o problema já está registrado nela
  if (deOcorrencia) return;
  // Sem ocorrência automática desta OS e sem plano vigente que cubra os equipamentos (ou o local), não há o que criar nem
  // o que atualizar (o caso comum): nem abre a transação
  if (!automaticas && !comPlano) return;
  // Item 4: a OS SEM equipamento entra como ocorrência do LOCAL (equipamento vazio = "Geral da unidade") quando o local
  // tem plano vigente. Os alvos: cada equipamento da OS, ou o local (null) quando ela não tem nenhum.
  const alvos: (string | null)[] = equips.length ? equips : [null];

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-ocorrencia-os:${os.id}`}))`;
    const autos = await tx.pmocOcorrencia.findMany({
      where: { empresaId, ordemServicoId: os.id, origem: ORIGEM_OS },
      select: { id: true, pmocId: true, equipamentoId: true, ativo: true, vistaEm: true, situacaoManual: true, descricao: true, situacao: true, resolvidaEm: true, resolucao: true },
    });
    const situacao = situacaoDaOs(os.status);

    // OS cancelada: as automáticas saem (ficam na trilha e nas "Excluídas")
    if (situacao === null) {
      for (const o of autos.filter((x) => x.ativo)) {
        await tx.pmocOcorrencia.update({ where: { id: o.id }, data: { ativo: false } });
        await registrarHistorico(tx, { pmocId: o.pmocId, usuarioId, acao: ACAO_AUTO_RETIRADA, detalhes: `${os.numero} · ${o.descricao.replace(/\s+/g, " ")}`.slice(0, 400) });
      }
      return;
    }

    // Os que ainda não têm ocorrência: o plano e a ocorrência ligada à mão de todos, numa consulta cada
    const semOcorrencia = alvos.filter((id) => !autos.some((x) => x.equipamentoId === id));
    const equipsSem = semOcorrencia.filter((id): id is string => !!id);
    const manuais = new Set(semOcorrencia.length ? (await tx.pmocOcorrencia.findMany({
      where: { empresaId, ordemServicoId: os.id, origem: { notIn: [...ORIGENS_AUTOMATICAS] }, ativo: true, tipo: null }, select: { equipamentoId: true },
    })).map((x) => x.equipamentoId) : []);
    const planos = await planosVigentesDosEquipamentos(tx, empresaId, equipsSem, diaDaAbertura(os));

    for (const equipamentoId of alvos) {
      const o = autos.find((x) => x.equipamentoId === equipamentoId);
      const fim = fimDaOs(os, equipamentoId);
      if (!o) {
        // Nada de duplicar a ocorrência que o escritório já ligou à mesma OS e equipamento (ou ao local, sem equipamento)
        if (manuais.has(equipamentoId)) continue;
        const plano = equipamentoId
          ? planos.get(equipamentoId)
          : os.unidadeId ? await planoVigenteDoLocal(tx, empresaId, os.unidadeId, os.clienteId, diaDaAbertura(os)) : null;
        if (!plano || plano.clienteId !== os.clienteId) continue;
        await criarDaOs(tx, { empresaId, pmocId: plano.id, os, equipamentoId, usuarioId, vista: null, historico: true });
        continue;
      }
      const dados: Prisma.PmocOcorrenciaUpdateInput = {};
      // Saiu pelo cancelamento (ou pela saída do equipamento) e a OS voltou: volta junto — a que o escritório excluiu, não
      if (!o.ativo) {
        if (o.vistaEm) continue;
        dados.ativo = true;
      }
      // O texto segue a OS só até o escritório mexer na ocorrência
      const descricao = descricaoDaOs(os.descricao);
      if (!o.vistaEm && descricao !== o.descricao) dados.descricao = descricao;
      // Situação e resolução seguem a OS enquanto o escritório não mexer nelas
      const mudouSituacao = !o.situacaoManual && fim.situacao !== o.situacao;
      if (!o.situacaoManual && (mudouSituacao || dataISO(fim.resolvidaEm) !== dataISO(o.resolvidaEm) || fim.resolucao !== o.resolucao)) {
        Object.assign(dados, { situacao: fim.situacao!, resolvidaEm: fim.resolvidaEm, resolucao: fim.resolucao });
      }
      if (!Object.keys(dados).length) continue;
      await tx.pmocOcorrencia.update({ where: { id: o.id }, data: dados });
      if (dados.ativo) await registrarHistorico(tx, { pmocId: o.pmocId, usuarioId, acao: ACAO_AUTO_VOLTOU, detalhes: `${os.numero} · ${descricao.replace(/\s+/g, " ")}`.slice(0, 400) });
      else if (mudouSituacao) await registrarHistorico(tx, { pmocId: o.pmocId, usuarioId, acao: ACAO_AUTO_SITUACAO, detalhes: `${os.numero}: ${LABELS_SITUACAO[o.situacao as SituacaoOcorrencia]} → ${LABELS_SITUACAO[fim.situacao!]}` });
    }

    // O equipamento saiu da OS: a automática dele sai também (a que o escritório já viu, fica). A do local (sem
    // equipamento) sai quando a OS ganha equipamento: o problema passa a ser registrado em cada equipamento coberto.
    for (const o of autos.filter((x) => x.ativo && !x.vistaEm && !alvos.includes(x.equipamentoId))) {
      await tx.pmocOcorrencia.update({ where: { id: o.id }, data: { ativo: false } });
      await registrarHistorico(tx, { pmocId: o.pmocId, usuarioId, acao: o.equipamentoId ? ACAO_AUTO_FORA_DA_OS : ACAO_AUTO_LOCAL_COM_EQUIPAMENTO, detalhes: `${os.numero} · ${o.descricao.replace(/\s+/g, " ")}`.slice(0, 400) });
    }
  }, { timeout: 60_000, maxWait: 10_000 }); // 200 equipamentos passam dos 5 s de sempre, e a transação caía no meio
}

/* ───────── 3. trazer do período (o retroativo, com confirmação) ───────── */

/** A resposta antiga não guarda o canal: respondida por um técnico, veio do app; senão, do escritório (Checklist) */
const origemDaRespostaAntiga = (r: { respondidoPor: { role: string } | null }) =>
  (!r.respondidoPor || r.respondidoPor.role === "TECNICO" ? ORIGEM_APP : ORIGEM_CHECKLIST) as typeof ORIGEM_APP | typeof ORIGEM_CHECKLIST;

export interface ItemDoPeriodo {
  /** "R:<resposta>" ou "O:<os>:<equipamento>" ("O:<os>:local" = a OS sem equipamento, geral da unidade) */
  chave: string;
  origem: typeof ORIGEM_APP | typeof ORIGEM_CHECKLIST | typeof ORIGEM_OS;
  data: string;
  equipamento: string;
  descricao: string;
  os: { id: string; numero: string } | null;
}

/** O plano desta empresa com a janela da vigência até hoje; null = não existe (ou ainda não começou) */
async function janelaDoPlano(pmocId: string, empresaId: string, agora: Date) {
  const p = await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: { id: true, clienteId: true, unidadeId: true, ativo: true, dataInicio: true, dataExpiracao: true, equipamentos: { select: { equipamentoId: true } } } });
  if (!p) return null;
  const hoje = hojeISO(agora);
  const ate = dataISO(p.dataExpiracao)! < hoje ? dataISO(p.dataExpiracao)! : hoje;
  return { plano: p, de: dataISO(p.dataInicio)!, ate, equips: p.equipamentos.map((e) => e.equipamentoId) };
}

async function candidatosDoPeriodo(pmocId: string, empresaId: string, agora: Date) {
  const j = await janelaDoPlano(pmocId, empresaId, agora);
  if (!j) return null;
  const vazio = { janela: j, respostas: [] as (Resposta & { atividadeId: string; equipamentoId: string; itemId: string; equipamento: string })[], ordens: [] as { os: Os; equipamentoId: string | null; equipamento: string }[] };
  if (j.de > j.ate) return vazio;
  const inicio = dia(j.de), fim = new Date(dia(j.ate).getTime() + 86_400_000);
  const equipamentos = j.equips.length ? await prisma.equipamento.findMany({ where: { id: { in: j.equips }, empresaId }, select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, ativo: true, unidade: { select: { clienteId: true } } } }) : [];
  const rotulo = new Map(equipamentos.map((e) => [e.id, rotuloDoEquipamento(e)]));
  const cobertos = equipamentos.filter((e) => cobertoPeloPlano(e, j.plano.clienteId)).map((e) => e.id);
  // Item 4: as OS SEM equipamento do local do plano (do mesmo cliente) entram como ocorrência do local
  const doLocal = (await prisma.ordemServico.findMany({
    where: {
      empresaId, clienteId: j.plano.clienteId, unidadeId: j.plano.unidadeId, status: { not: "CANCELADA" }, criadoEm: { gte: inicio, lt: fim },
      equipamentoId: null, atividades: { none: { equipamentos: { some: {} } } },
    },
    select: SELECT_OS, orderBy: { criadoEm: "asc" },
  })).filter(geraOcorrencia);
  if (!cobertos.length && !doLocal.length) return vazio;

  const [respostas, ordens] = !cobertos.length ? [[], []] : await Promise.all([
    prisma.checklistResposta.findMany({
      where: {
        empresaId, equipamentoId: { in: cobertos }, respondidoEm: { gte: inicio, lt: fim }, OR: [{ status: "ATENCAO" }, { foraDaFaixa: true }],
        pmocOcorrencia: { is: null }, atividade: { status: { not: "CANCELADA" }, ordemServico: { status: { not: "CANCELADA" } } },
      },
      select: { ...SELECT_RESPOSTA, atividadeId: true, equipamentoId: true, itemId: true }, orderBy: { respondidoEm: "asc" },
    }),
    prisma.ordemServico.findMany({
      where: {
        empresaId, clienteId: j.plano.clienteId, status: { not: "CANCELADA" }, criadoEm: { gte: inicio, lt: fim },
        OR: [{ equipamentoId: { in: cobertos } }, { atividades: { some: { equipamentos: { some: { equipamentoId: { in: cobertos } } } } } }],
      },
      select: SELECT_OS, orderBy: { criadoEm: "asc" },
    }),
  ]);
  const jaLigadas = new Set((await prisma.pmocOcorrencia.findMany({
    where: { empresaId, tipo: null, ordemServicoId: { in: [...ordens, ...doLocal].map((o) => o.id) }, OR: [{ origem: ORIGEM_OS }, { origem: { notIn: [...ORIGENS_AUTOMATICAS] } }] },
    select: { ordemServicoId: true, equipamentoId: true },
  })).map((o) => `${o.ordemServicoId}:${o.equipamentoId}`));
  // A OS gerada de uma ocorrência (ou do orçamento dela) já está registrada nela: não volta como do local
  const geradas = new Set<string>();
  for (const os of doLocal) if (await osDeOcorrencia(os)) geradas.add(os.id);
  return {
    janela: j,
    respostas: respostas.map((r) => ({ ...r, equipamento: rotulo.get(r.equipamentoId) ?? "" })),
    ordens: [
      ...ordens.filter(geraOcorrencia).flatMap((os) => equipamentosDaOs(os).filter((e) => cobertos.includes(e) && !jaLigadas.has(`${os.id}:${e}`))
        .map((equipamentoId) => ({ os, equipamentoId: equipamentoId as string | null, equipamento: rotulo.get(equipamentoId) ?? "" }))),
      ...doLocal.filter((os) => !jaLigadas.has(`${os.id}:null`) && !geradas.has(os.id)).map((os) => ({ os, equipamentoId: null, equipamento: ROTULO_GERAL })),
    ],
  };
}

/** A prévia do "Trazer do período": as respostas e as OS da vigência (até hoje) que ainda não viraram ocorrência */
export async function previaDoPeriodo(pmocId: string, empresaId: string, agora = new Date()): Promise<{ de: string; ate: string; itens: ItemDoPeriodo[] } | null> {
  const c = await candidatosDoPeriodo(pmocId, empresaId, agora);
  if (!c) return null;
  const itens: ItemDoPeriodo[] = [
    ...c.respostas.map((r) => ({ chave: `R:${r.id}`, origem: origemDaRespostaAntiga(r), data: hojeISO(r.respondidoEm ?? new Date()), equipamento: r.equipamento, descricao: descricaoDaResposta(paraRegra(r)), os: null })),
    ...c.ordens.map((o) => ({ chave: `O:${o.os.id}:${o.equipamentoId ?? "local"}`, origem: ORIGEM_OS as typeof ORIGEM_OS, data: diaDaAbertura(o.os), equipamento: o.equipamento, descricao: descricaoDaOs(o.os.descricao), os: { id: o.os.id, numero: o.os.numero } })),
  ].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  return { de: c.janela.de, ate: c.janela.ate, itens };
}

/**
 * Cria as ocorrências da prévia (todas as que ainda faltam: o que outra pessoa trouxe no meio não duplica). Nascem
 * "vistas" (foi o escritório que trouxe: não vão ao sino); a situação da que veio de OS continua seguindo a OS.
 */
export async function trazerDoPeriodo(pmocId: string, empresaId: string, usuarioId: string, agora = new Date()): Promise<{ criadas: number } | null> {
  const plano = await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: { id: true, ativo: true } });
  if (!plano) return null;
  if (!plano.ativo) throw new ErroOcorrencia("PMOC inativo: reative antes de editar.", 409);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-trazer:${pmocId}`}))`;
    const c = await candidatosDoPeriodo(pmocId, empresaId, agora);
    if (!c) return null;
    let app = 0, os = 0;
    for (const r of c.respostas) {
      await criarDaResposta(tx, { empresaId, pmocId, resposta: r, atividadeId: r.atividadeId, equipamentoId: r.equipamentoId, itemId: r.itemId, usuarioId, vista: agora, historico: false, origem: origemDaRespostaAntiga(r) });
      app++;
    }
    for (const o of c.ordens) {
      await criarDaOs(tx, { empresaId, pmocId, os: o.os, equipamentoId: o.equipamentoId, usuarioId, vista: agora, historico: false });
      os++;
    }
    if (app + os) await registrarHistorico(tx, { pmocId, usuarioId, acao: ACAO_TRAZIDAS, detalhes: `${app + os} ocorrências: ${app} do app e ${os} de OS (${c.janela.de} a ${c.janela.ate})` });
    return { criadas: app + os };
  }, { timeout: 60_000 });
}

/* ───────── 4. o aviso ao gestor ───────── */

/** O número, a mais recente (o "lido" do sino olha o id) e o plano dela (para onde o toque leva) */
export interface ContagemOcorrenciasNovas { ocorrenciasNovas: number; ocorrenciaNovaId: string | null; ocorrenciaNovaPmocId: string | null }
export const SEM_OCORRENCIAS_NOVAS: ContagemOcorrenciasNovas = { ocorrenciasNovas: 0, ocorrenciaNovaId: null, ocorrenciaNovaPmocId: null };

/** As automáticas novas (o escritório ainda não mexeu), Alta ou Crítica, não resolvidas, de plano ativo */
export async function contarOcorrenciasNovas(empresaId: string): Promise<ContagemOcorrenciasNovas> {
  const where: Prisma.PmocOcorrenciaWhereInput = {
    empresaId, ativo: true, vistaEm: null, origem: { in: [...ORIGENS_AUTOMATICAS] }, gravidade: { in: GRAVIDADES_DO_SINO }, situacao: { not: "RESOLVIDA" }, pmoc: { ativo: true },
  };
  const [n, ultima] = await Promise.all([
    prisma.pmocOcorrencia.count({ where }),
    prisma.pmocOcorrencia.findFirst({ where, orderBy: { criadoEm: "desc" }, select: { id: true, pmocId: true } }),
  ]);
  return { ocorrenciasNovas: n, ocorrenciaNovaId: ultima?.id ?? null, ocorrenciaNovaPmocId: ultima?.pmocId ?? null };
}

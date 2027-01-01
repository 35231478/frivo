/**
 * Item 7 da 2ª rodada (A14+A32) — a FICHA do equipamento no app, o lado do SERVIDOR: o que o retrato da OS leva de
 * cada equipamento dela, para a ficha abrir no aparelho sem sinal (lib/tecnico/ficha-equipamento › FichaRetrato).
 *
 * Tudo em poucas consultas para a OS inteira (uma OS de 30 equipamentos não vira 200 consultas): os dados técnicos e
 * a capa do cadastro, o PMOC vigente, as pendências abertas, os últimos 3 atendimentos concluídos, a última medição
 * de cada item e as peças trocadas. Sempre da EMPRESA da sessão.
 *
 * Quem vê o quê (multiempresa, nada fixo):
 *  - o cadastro (dados técnicos e a foto): quem abre a OS no app (a mesma porta do retrato);
 *  - o histórico (atendimentos, medições, peças, pendências e o selo do PMOC): "Equipamentos › Visualizar" e o módulo
 *    Equipamentos — a mesma regra da ficha pelo QR (app/api/tecnico/equipamentos/qr). Sem ela, `historico: false`;
 *  - o selo do PMOC e as não conformidades do plano: com o módulo PMOC; as ocorrências (A34): com Configurações ›
 *    Ocorrências ligada;
 *  - o VALOR das peças: só sai daqui com "Esconder valor de produtos e serviços" DESLIGADO (Equipes › App do
 *    colaborador; o padrão de fábrica é esconder).
 */
import { donoDoMaterial, materialDoEquipamento } from "@/lib/equipamento/material-do-equipamento";
import { comEtiquetaIlegivel } from "@/lib/equipamento/etiqueta-ilegivel-server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { configOcorrencias } from "@/lib/ocorrencias/quem-trata-server";
import { ABERTA } from "@/lib/ocorrencias/servidor";
import { chaveHojeBR } from "@/lib/fuso";
import { idDaFotoArquivo } from "@/lib/arquivos/foto-equipamento-ref";
import { LIMITE_ATENDIMENTOS_FICHA, LIMITE_PECAS_FICHA, type FichaRetrato, type MedicaoAnterior, type PecaFicha, type PendenciaFicha } from "@/lib/tecnico/ficha-equipamento";
import { ORIGEM_QR_INATIVO } from "@/lib/equipamento/etiqueta-inativo";
import type { AtendimentoFicha } from "@/lib/tecnico/qr-campo";
import type { ConfigApp } from "@/lib/tecnico/config-app";

/** A rota do app que serve a foto do cadastro (confere a sessão, o app e o escopo: app/api/tecnico/equipamentos/[id]/foto) */
export const rotaFotoApp = (equipamentoId: string) => `/api/tecnico/equipamentos/${encodeURIComponent(equipamentoId)}/foto`;

/**
 * O endereço da capa: a foto "arquivo:" pelo id dela (o cache do aparelho acerta mesmo se reordenarem); a data URL
 * antiga pela posição, com uma versão (o hash) para o cache trocar quando a foto muda. Sem foto (ou inválida): null.
 */
export function enderecoDaCapa(equipamentoId: string, capa: { arquivo: string | null; dataUrl: boolean; versao: string | null }, rota: (id: string) => string = rotaFotoApp): string | null {
  const id = capa.arquivo ? idDaFotoArquivo(capa.arquivo) : null;
  if (id) return `${rota(equipamentoId)}?f=${id}`;
  if (capa.dataUrl && capa.versao) return `${rota(equipamentoId)}?i=0&v=${capa.versao.slice(0, 12)}`;
  return null;
}

export interface QuemVeFicha { permissoes: unknown; role?: string | null; /** Perfil "Só os próprios": só o cadastro, sem o que veio de outra OS */ semHistorico?: boolean }

const numero = (v: Prisma.Decimal | number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * A ficha de cada equipamento da OS (id → FichaRetrato). `atividadeId`: a visita de agora — o que ela mesma registrou
 * não é "anterior" (fica fora dos atendimentos, das medições e das peças).
 */
export function fichasParaRetrato(empresaId: string, atividadeId: string, equipamentoIds: readonly string[], config: Pick<ConfigApp, "esconderValores">, quem: QuemVeFicha): Promise<Record<string, FichaRetrato>> {
  return fichasDeEquipamentos(empresaId, equipamentoIds, { foraDaAtividade: atividadeId, esconderValores: config.esconderValores, quem });
}

/**
 * A32 — os dados da ficha, um jeito só para o app e o escritório (Equipamentos › Visão geral). O app passa a visita de
 * agora em `foraDaAtividade` e a rota da foto do app; o escritório não tira nenhuma visita e usa a rota da foto do
 * escritório (lib/arquivos/foto-equipamento-ref › ROTA_FOTO.escritorio).
 */
export async function fichasDeEquipamentos(empresaId: string, equipamentoIds: readonly string[], opcoes: {
  foraDaAtividade: string | null; esconderValores: boolean; quem: QuemVeFicha; rotaFoto?: (equipamentoId: string) => string;
}): Promise<Record<string, FichaRetrato>> {
  const ids = [...new Set(equipamentoIds)];
  if (!ids.length) return {};
  const { quem } = opcoes;
  const config = { esconderValores: opcoes.esconderValores };
  // Sem visita a tirar: um id que nenhuma atividade tem (as consultas ficam iguais nos dois usos)
  const atividadeId = opcoes.foraDaAtividade ?? "";
  const modulos = await mapaDeModulos(empresaId, ["equipamentos", "pmoc"]);
  const historico = !quem.semHistorico && modulos.equipamentos && pode(quem.permissoes as Permissoes, "equipamentos", "visualizar", quem.role ?? undefined);
  const lista = Prisma.join(ids);

  const [cadastros, capas, sugestoes, ilegiveis] = await Promise.all([
    prisma.equipamento.findMany({
      where: { id: { in: ids }, empresaId },
      select: { id: true, fluido: true, tensao: true, potencia: true, fase: true, correnteNominal: true, anoFabricacao: true, dataFabricacao: true, dataInstalacao: true },
    }),
    // A capa sem trazer as fotos inteiras (as data URLs antigas são grandes): a referência "arquivo:" ou o hash da data URL
    prisma.$queryRaw<{ id: string; arquivo: string | null; data_url: boolean; versao: string | null }[]>`
      SELECT id,
        CASE WHEN fotos[1] LIKE 'arquivo:%' THEN fotos[1] END AS arquivo,
        COALESCE(fotos[1] LIKE 'data:image/%', false) AS data_url,
        CASE WHEN fotos[1] LIKE 'data:image/%' THEN md5(fotos[1]) END AS versao
      FROM equipamentos WHERE empresa_id = ${empresaId} AND id IN (${lista})
    `,
    // A24 (item 11): as sugestões do técnico ainda à espera do escritório (Equipamentos › Conferir cadastro): as linhas
    // de equipamento_alteracoes_campo (#461) que NÃO foram gravadas no cadastro (aplicada = false) e estão a conferir
    prisma.equipamentoAlteracaoCampo.groupBy({ by: ["equipamentoId"], where: { empresaId, equipamentoId: { in: ids }, aplicada: false, situacao: "PENDENTE", origem: { not: ORIGEM_QR_INATIVO } }, _count: { _all: true } }),
    comEtiquetaIlegivel(empresaId, ids),
  ]);
  const capaDe = new Map(capas.map((c) => [c.id, enderecoDaCapa(c.id, { arquivo: c.arquivo, dataUrl: c.data_url, versao: c.versao }, opcoes.rotaFoto)]));
  const pendentes = new Map(sugestoes.map((s) => [s.equipamentoId, s._count._all]));

  const fichas: Record<string, FichaRetrato> = {};
  for (const e of cadastros) {
    fichas[e.id] = {
      foto: capaDe.get(e.id) ?? null,
      sugestoesPendentes: pendentes.get(e.id) ?? 0,
      ...(ilegiveis.has(e.id) && { etiquetaIlegivel: true }),
      tecnicos: {
        fluido: e.fluido, tensao: e.tensao, potencia: e.potencia, fase: e.fase, corrente: e.correnteNominal,
        anoFabricacao: e.anoFabricacao, dataFabricacao: iso(e.dataFabricacao), dataInstalacao: iso(e.dataInstalacao),
      },
      historico, pmoc: null, pendencias: [], atendimentos: [], medicoes: [], pecas: [],
    };
  }
  if (!historico || !cadastros.length) return fichas;
  const achados = cadastros.map((e) => e.id);
  const listaAchados = Prisma.join(achados);

  const ocorrencias = await configOcorrencias(empresaId);
  const hoje = new Date(`${chaveHojeBR()}T00:00:00.000Z`);
  const [planos, pendencias, ultimas, medicoes, pecas] = await Promise.all([
    modulos.pmoc ? prisma.pmocEquipamento.findMany({
      where: { equipamentoId: { in: achados }, pmoc: { empresaId, ativo: true, status: "PUBLICADO", dataInicio: { lte: hoje }, dataExpiracao: { gte: hoje } } },
      select: { equipamentoId: true, equipamento: { select: { unidade: { select: { clienteId: true } } } }, pmoc: { select: { nome: true, dataExpiracao: true, clienteId: true } } },
      // O plano do cliente antigo não vale mais para o equipamento que mudou de cliente
    }).then((l) => l.filter((x) => x.pmoc.clienteId === x.equipamento.unidade.clienteId)) : Promise.resolve([]),
    // Pendências abertas: a ocorrência (A34, com Ocorrências ligada) e a não conformidade do PMOC (com o módulo)
    (ocorrencias.ligadas || modulos.pmoc) ? prisma.pmocOcorrencia.findMany({
      where: {
        empresaId, equipamentoId: { in: achados },
        OR: [
          ...(ocorrencias.ligadas ? [ABERTA] : []),
          ...(modulos.pmoc ? [{ tipo: null, pmocId: { not: null }, ativo: true, situacao: { not: "RESOLVIDA" }, dispensadaEm: null }] : []),
        ],
      },
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
      select: { id: true, equipamentoId: true, tipo: true, descricao: true, data: true, gravidade: true },
    }) : Promise.resolve([]),
    // Os últimos atendimentos CONCLUÍDOS de cada equipamento (outra visita), numa consulta só
    prisma.$queryRaw<{ equipamento_id: string; atividade_id: string; quando: Date }[]>`
      SELECT equipamento_id, atividade_id, quando FROM (
        SELECT ae.equipamento_id, ae.atividade_id, COALESCE(ae.feito_em, a.concluida_em, a.data_agendada, a.criado_em) AS quando,
          ROW_NUMBER() OVER (PARTITION BY ae.equipamento_id ORDER BY COALESCE(ae.feito_em, a.concluida_em, a.data_agendada, a.criado_em) DESC, a.id) AS n
        FROM atividade_equipamentos ae JOIN atividades_os a ON a.id = ae.atividade_id
        WHERE a.empresa_id = ${empresaId} AND ae.equipamento_id IN (${listaAchados}) AND a.id <> ${atividadeId} AND a.status = 'CONCLUIDA'
      ) t WHERE n <= ${LIMITE_ATENDIMENTOS_FICHA}
    `,
    // A última medição de cada item, de outra visita (cancelada não conta)
    prisma.$queryRaw<{ equipamento_id: string; item_id: string; texto_item: string; valor: Prisma.Decimal; unidade: string | null; respondido_em: Date }[]>`
      SELECT DISTINCT ON (r.equipamento_id, r.item_id) r.equipamento_id, r.item_id, r.texto_item, r.valor, r.unidade, r.respondido_em
      FROM checklist_respostas r JOIN atividades_os a ON a.id = r.atividade_id
      WHERE r.empresa_id = ${empresaId} AND r.equipamento_id IN (${listaAchados}) AND r.atividade_id <> ${atividadeId}
        AND r.valor IS NOT NULL AND a.status <> 'CANCELADA'
      ORDER BY r.equipamento_id, r.item_id, r.respondido_em DESC
    `,
    // Peças e materiais lançados no equipamento em outras visitas (os tirados não contam)
    prisma.atividadeMaterial.findMany({
      where: { empresaId, atividadeId: { not: atividadeId }, removidoEm: null, AND: [{ atividade: { status: { not: "CANCELADA" } } }, materialDoEquipamento(achados)] },
      orderBy: { criadoEm: "desc" },
      take: achados.length * LIMITE_PECAS_FICHA,
      select: {
        id: true, equipamentoId: true, descricao: true, quantidade: true, unidade: true, criadoEm: true,
        ordemServico: { select: { numero: true } }, atividade: { select: { equipamentos: { select: { equipamentoId: true }, take: 2 } } },
        // O valor cobrado (modo "Cobrado à parte"): só lido com os valores à mostra
        ...(config.esconderValores ? {} : { itemCobrado: { select: { valorTotal: true } } }),
      },
    }),
  ]);

  for (const p of planos) {
    const f = fichas[p.equipamentoId];
    // Mais de um plano: o que vence por último
    if (f && (!f.pmoc || f.pmoc.ate < p.pmoc.dataExpiracao.toISOString())) f.pmoc = { nome: p.pmoc.nome, ate: p.pmoc.dataExpiracao.toISOString() };
  }
  for (const o of pendencias) {
    const f = o.equipamentoId ? fichas[o.equipamentoId] : null;
    if (f) f.pendencias.push({ id: o.id, tipo: o.tipo, descricao: o.descricao, data: o.data.toISOString(), gravidade: o.gravidade } satisfies PendenciaFicha);
  }
  for (const m of medicoes) {
    fichas[m.equipamento_id]?.medicoes.push({ itemId: m.item_id, texto: m.texto_item, valor: Number(m.valor), unidade: m.unidade, data: m.respondido_em.toISOString() } satisfies MedicaoAnterior);
  }
  for (const p of pecas) {
    const dono = donoDoMaterial(p), f = dono ? fichas[dono] : null;
    if (!f || f.pecas.length >= LIMITE_PECAS_FICHA) continue;
    const cobrado = (p as { itemCobrado?: { valorTotal: Prisma.Decimal } | null }).itemCobrado;
    f.pecas.push({
      chave: p.id, descricao: p.descricao, quantidade: Number(p.quantidade), unidade: p.unidade, data: p.criadoEm.toISOString(), osNumero: p.ordemServico.numero,
      ...(config.esconderValores ? {} : { valor: numero(cobrado?.valorTotal) }),
    } satisfies PecaFicha);
  }

  // Os atendimentos: o que cada visita registrou PARA ESTE equipamento (o mesmo recorte da ficha pelo QR, sem valores)
  if (ultimas.length) {
    const atividadeIds = [...new Set(ultimas.map((u) => u.atividade_id))];
    const [atividades, vinculos, respostas, fotos, adicionais] = await Promise.all([
      prisma.atividadeOs.findMany({
        where: { id: { in: atividadeIds }, empresaId },
        select: { id: true, titulo: true, status: true, resumo: true, tipoOs: { select: { nome: true } }, tecnico: { select: { nome: true } }, ordemServico: { select: { numero: true } } },
      }),
      prisma.atividadeEquipamento.findMany({ where: { atividadeId: { in: atividadeIds }, equipamentoId: { in: achados } }, select: { atividadeId: true, equipamentoId: true, observacao: true } }),
      prisma.checklistResposta.findMany({
        where: { empresaId, atividadeId: { in: atividadeIds }, equipamentoId: { in: achados }, OR: [{ status: { not: null } }, { valor: { not: null } }] },
        select: { atividadeId: true, equipamentoId: true, status: true, textoItem: true, valor: true, unidade: true, item: { select: { ordem: true } } },
      }),
      prisma.fotoAtendimento.groupBy({ by: ["atividadeId", "equipamentoId"], where: { empresaId, atividadeId: { in: atividadeIds }, equipamentoId: { in: achados } }, _count: { _all: true } }),
      prisma.servicoAdicional.findMany({ where: { empresaId, atividadeId: { in: atividadeIds }, equipamentoId: { in: achados } }, orderBy: { criadoEm: "asc" }, select: { atividadeId: true, equipamentoId: true, descricao: true } }),
    ]);
    const chave = (a: string, e: string | null) => `${a}|${e}`;
    const atividade = new Map(atividades.map((a) => [a.id, a]));
    const observacao = new Map(vinculos.map((v) => [chave(v.atividadeId, v.equipamentoId), (v.observacao ?? "").trim() || null]));
    const nFotos = new Map(fotos.map((f) => [chave(f.atividadeId, f.equipamentoId), f._count._all]));
    const porPar = new Map<string, typeof respostas>();
    for (const r of [...respostas].sort((a, b) => (a.item?.ordem ?? 0) - (b.item?.ordem ?? 0))) {
      const k = chave(r.atividadeId, r.equipamentoId);
      porPar.set(k, [...(porPar.get(k) ?? []), r]);
    }
    const extras = new Map<string, string[]>();
    for (const s of adicionais) extras.set(chave(s.atividadeId, s.equipamentoId), [...(extras.get(chave(s.atividadeId, s.equipamentoId)) ?? []), s.descricao]);

    for (const u of [...ultimas].sort((a, b) => b.quando.getTime() - a.quando.getTime())) {
      const a = atividade.get(u.atividade_id);
      const f = fichas[u.equipamento_id];
      if (!a || !f) continue;
      const k = chave(a.id, u.equipamento_id);
      const rs = porPar.get(k) ?? [];
      const itens = rs.filter((r) => !(r.valor !== null && !r.status));
      const checklist = itens.length ? {
        ok: itens.filter((r) => r.status === "OK").length, atencao: itens.filter((r) => r.status === "ATENCAO").length,
        naoSeAplica: itens.filter((r) => r.status === "NAO_SE_APLICA").length, itensAtencao: itens.filter((r) => r.status === "ATENCAO").map((r) => r.textoItem),
      } : null;
      f.atendimentos.push({
        chave: `at-${a.id}`, data: u.quando.toISOString(), titulo: a.titulo, tipoServico: a.tipoOs?.nome ?? null, tecnico: a.tecnico?.nome ?? null, status: a.status,
        checklist, medicoes: rs.filter((r) => r.valor !== null && !r.status).map((r) => ({ texto: r.textoItem, valor: Number(r.valor), unidade: r.unidade })),
        observacao: observacao.get(k) ?? null, resumo: a.resumo ?? null, adicionais: extras.get(k) ?? [], fotos: nFotos.get(k) ?? 0, osNumero: a.ordemServico.numero,
      } satisfies AtendimentoFicha);
    }
  }
  return fichas;
}

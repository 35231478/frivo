/**
 * Formulários, modelo único: a troca sem quebrar nada enquanto a cópia dos dados não é feita.
 *
 *  - "Modelo novo ativo" numa empresa = a cópia (prisma/sql/2027-07-01_formularios_copia/2-copia.sql) já rodou para ela
 *    (há vínculo em formulario_vinculos). Antes disso, tudo lê e grava como sempre (tabelas antigas).
 *  - Leitura: o app e a execução no escritório leem o modelo novo e, se a empresa ainda não tem, o antigo.
 *  - Gravação: continua nas tabelas antigas (o relatório, o PMOC e o desempenho ainda as leem) e, com o modelo
 *    novo ativo, é espelhada nele com os MESMOS ids que a cópia gera (idLegado). Os dois ficam iguais.
 *  - Nada do modelo antigo é apagado.
 * Só o formulário configurável é lido do modelo novo aqui; o checklist de equipamento e o de veículo continuam
 * no caminho de hoje até a troca da tela deles (as cópias desses ficam fora: origem_legado "checklist_…").
 */
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient | typeof prisma;

/** O id que a cópia dá a cada linha: prefixo + md5(origem) (o mesmo cálculo do SQL) */
export const idLegado = (prefixo: "fl" | "fc" | "fv" | "fp" | "fr", origem: string) =>
  prefixo + createHash("md5").update(origem).digest("hex").slice(0, 23);

/** A cópia já rodou para esta empresa? Quem faz várias leituras pergunta uma vez e passa a resposta (`novo`) a cada uma */
export async function modeloNovoAtivo(empresaId: string, db: Db = prisma): Promise<boolean> {
  // um vínculo, ou algo copiado (a empresa pode ter apagado todos os vínculos depois da cópia). O vínculo por tipo de OS
  // criado na tela existe só em formulario_vinculos, com ou sem a cópia: ele não prova nada (o copiado tem id "fv…")
  if (await db.formularioVinculo.findFirst({ where: { empresaId, OR: [{ alvo: { not: "TIPO_OS" } }, { id: { startsWith: "fv" } }] }, select: { id: true } })) return true;
  const copiado = { where: { empresaId, origemLegado: { not: null } }, select: { id: true } } as const;
  return (await Promise.all([db.formularioTemplate.findFirst(copiado), db.formularioPreenchimento.findFirst(copiado)])).some(Boolean);
}

/** O formulário configurável (não o checklist copiado do legado) */
export const SO_FORMULARIO = { OR: [{ origemLegado: null }, { NOT: { origemLegado: { startsWith: "checklist_" } } }] } satisfies Prisma.FormularioTemplateWhereInput;

export interface VinculoLido { tipoOsId: string; tipoEquipamentoId: string; formularioId: string; obrigatorioConcluir: boolean; obrigatorioImpedir: boolean }

/** Os vínculos formulário × tipo de equipamento nestes tipos de OS: modelo novo; sem ele, form_type_mappings */
export async function vinculosDosTipos(empresaId: string, tipoOsIds: readonly string[], tipoIds: readonly string[], db: Db = prisma, novo?: boolean): Promise<VinculoLido[]> {
  if (!tipoIds.length || !tipoOsIds.length) return [];
  if (novo ?? await modeloNovoAtivo(empresaId, db)) {
    const v = await db.formularioVinculo.findMany({
      where: {
        empresaId, alvo: "TIPO_EQUIPAMENTO", tipoOsId: { in: [...tipoOsIds] }, tipoEquipamentoId: { in: [...tipoIds] },
        formulario: { empresaId, ...SO_FORMULARIO },
      },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: { tipoOsId: true, tipoEquipamentoId: true, formularioId: true, obrigatorioConcluir: true, obrigatorioImpedir: true },
    });
    return v.map((x) => ({ ...x, tipoOsId: x.tipoOsId!, tipoEquipamentoId: x.tipoEquipamentoId! }));
  }
  const m = await db.formTypeMapping.findMany({
    where: { empresaId, tipoOsId: { in: [...tipoOsIds] }, tipoEquipamentoId: { in: [...tipoIds] } },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { tipoOsId: true, tipoEquipamentoId: true, formularioTemplateId: true, obrigatorioConcluir: true, obrigatorioImpedimento: true },
  });
  return m.map((x) => ({
    tipoOsId: x.tipoOsId, tipoEquipamentoId: x.tipoEquipamentoId, formularioId: x.formularioTemplateId,
    obrigatorioConcluir: x.obrigatorioConcluir, obrigatorioImpedir: x.obrigatorioImpedimento,
  }));
}

/** Junta a cada vínculo o formulário carregado pelo chamador (vínculo sem formulário carregado fica fora) */
export async function comFormularios<T extends { id: string }>(vinculos: readonly VinculoLido[], carregar: (ids: string[]) => Promise<T[]>) {
  if (!vinculos.length) return [];
  const porId = new Map((await carregar([...new Set(vinculos.map((v) => v.formularioId))])).map((f) => [f.id, f]));
  return vinculos.flatMap((v) => { const f = porId.get(v.formularioId); return f ? [{ ...v, formularioTemplate: f }] : []; });
}

export interface RespostaLida { atividadeId: string; equipamentoId: string; formularioId: string; campoId: string; resposta: string | null; arquivoUrl: string | null }

/** As respostas dos formulários por equipamento da atividade: modelo novo; sem ele, as de hoje */
export async function respostasEquipamentoDaAtividade(empresaId: string, atividadeId: string, db: Db = prisma): Promise<Omit<RespostaLida, "atividadeId">[]> {
  return (await respostasEquipamentoDasAtividades(empresaId, [atividadeId], db)).map(({ atividadeId: _a, ...r }) => r);
}

/** As de várias atividades, cada resposta com a atividade dela */
export async function respostasEquipamentoDasAtividades(empresaId: string, atividadeIds: readonly string[], db: Db = prisma, novo?: boolean): Promise<RespostaLida[]> {
  if (!atividadeIds.length) return [];
  if (novo ?? await modeloNovoAtivo(empresaId, db)) {
    const r = await db.formularioResposta.findMany({
      where: { preenchimento: { empresaId, atividadeId: { in: [...atividadeIds] }, equipamentoId: { not: null }, formulario: SO_FORMULARIO } },
      select: { campoId: true, valor: true, arquivos: true, preenchimento: { select: { atividadeId: true, equipamentoId: true, formularioId: true } } },
    });
    return r.map((x) => ({
      atividadeId: x.preenchimento.atividadeId!, equipamentoId: x.preenchimento.equipamentoId!, formularioId: x.preenchimento.formularioId, campoId: x.campoId,
      resposta: x.valor, arquivoUrl: urlUnica(x.arquivos),
    }));
  }
  return db.respostaFormularioEquipamento.findMany({
    where: { atividadeId: { in: [...atividadeIds] }, empresaId },
    select: { atividadeId: true, equipamentoId: true, formularioId: true, campoId: true, resposta: true, arquivoUrl: true },
  });
}

/** A cópia guarda o arquivo da resposta como [{ url }] */
function urlUnica(arquivos: unknown): string | null {
  if (!Array.isArray(arquivos)) return null;
  const a = arquivos[0] as { url?: unknown } | undefined;
  return typeof a?.url === "string" ? a.url : null;
}

/* ───────── Espelho das gravações (só com o modelo novo ativo) ───────── */

/** Vínculo criado ou alterado na tela (form_type_mappings) → o mesmo vínculo no modelo novo */
export async function espelharVinculo(db: Db, m: { id: string; empresaId: string; tipoEquipamentoId: string; tipoOsId: string; formularioTemplateId: string; obrigatorioConcluir: boolean; obrigatorioImpedimento: boolean }) {
  if (!(await modeloNovoAtivo(m.empresaId, db))) return;
  const id = idLegado("fv", `form_type_mapping:${m.id}`);
  const dados = {
    formularioId: m.formularioTemplateId, tipoOsId: m.tipoOsId, tipoEquipamentoId: m.tipoEquipamentoId,
    obrigatorioConcluir: m.obrigatorioConcluir, obrigatorioImpedir: m.obrigatorioImpedimento,
  };
  await db.formularioVinculo.upsert({ where: { id }, create: { id, empresaId: m.empresaId, alvo: "TIPO_EQUIPAMENTO", ...dados }, update: dados });
}

/** Vínculo apagado na tela → sai do modelo novo também */
export async function apagarEspelhoVinculo(db: Db, empresaId: string, mappingId: string) {
  await db.formularioVinculo.deleteMany({ where: { id: idLegado("fv", `form_type_mapping:${mappingId}`), empresaId } });
}

/** Uma resposta gravada em respostas_formulario_equipamento → a mesma no modelo novo (preenchimento criado se faltar) */
export async function espelharResposta(db: Db, empresaId: string, r: {
  id: string; atividadeId: string; equipamentoId: string; formularioId: string; campoId: string;
  resposta: string | null; arquivoUrl: string | null; respondidoEm: Date;
  /** O usuário que gravou (a tabela de hoje guarda só o técnico da atividade) */ usuarioId?: string | null;
}) {
  if (!(await modeloNovoAtivo(empresaId, db))) return;
  const origemP = `formulario_equipamento:${r.atividadeId}:${r.equipamentoId}:${r.formularioId}`;
  const fp = idLegado("fp", origemP);
  await db.formularioPreenchimento.upsert({
    where: { id: fp },
    create: {
      id: fp, empresaId, formularioId: r.formularioId, atividadeId: r.atividadeId, equipamentoId: r.equipamentoId,
      origemLegado: origemP, criadoEm: r.respondidoEm, concluidoEm: r.respondidoEm,
    },
    update: { concluidoEm: r.respondidoEm },
  });
  const campo = await db.formularioCampo.findFirst({ where: { id: r.campoId, formulario: { empresaId } }, select: { label: true } });
  const origemR = `formulario_equipamento_resposta:${r.id}`;
  const fr = idLegado("fr", origemR);
  const dados = {
    valor: r.resposta, arquivos: r.arquivoUrl ? [{ url: r.arquivoUrl }] : Prisma.DbNull,
    textoPergunta: campo?.label ?? null, respondidoEm: r.respondidoEm, ...(r.usuarioId && { respondidoPorId: r.usuarioId }),
  };
  await db.formularioResposta.upsert({
    where: { id: fr },
    create: { id: fr, preenchimentoId: fp, campoId: r.campoId, origemLegado: origemR, ...dados },
    update: dados,
  });
}

/** Uma resposta gravada em atividade_respostas (formulário do tipo de OS, sem equipamento) → a mesma no modelo novo */
export async function espelharRespostaDaAtividade(db: Db, empresaId: string, r: {
  id: string; atividadeId: string; formularioId: string; campoId: string; resposta: string | null; arquivoUrl: string | null;
  respondidoEm: Date; usuarioId: string | null;
}) {
  if (!(await modeloNovoAtivo(empresaId, db))) return;
  const origemP = `formulario_atividade:${r.atividadeId}:${r.formularioId}`;
  const fp = idLegado("fp", origemP);
  await db.formularioPreenchimento.upsert({
    where: { id: fp },
    create: { id: fp, empresaId, formularioId: r.formularioId, atividadeId: r.atividadeId, origemLegado: origemP, criadoEm: r.respondidoEm, concluidoEm: r.respondidoEm },
    update: { concluidoEm: r.respondidoEm },
  });
  const campo = await db.formularioCampo.findFirst({ where: { id: r.campoId, formulario: { empresaId } }, select: { label: true } });
  const origemR = `formulario_atividade_resposta:${r.id}`;
  const fr = idLegado("fr", origemR);
  const dados = {
    valor: r.resposta, arquivos: r.arquivoUrl ? [{ url: r.arquivoUrl }] : Prisma.DbNull,
    textoPergunta: campo?.label ?? null, respondidoEm: r.respondidoEm, ...(r.usuarioId && { respondidoPorId: r.usuarioId }),
  };
  // pela pergunta, e não pelo id: a resposta apagada e respondida de novo tem outro id e a mesma pergunta
  await db.formularioResposta.upsert({
    where: { preenchimentoId_campoId: { preenchimentoId: fp, campoId: r.campoId } },
    create: { id: fr, preenchimentoId: fp, campoId: r.campoId, origemLegado: origemR, ...dados },
    update: dados,
  });
}

/**
 * Depois de gravar respostas de formulário numa atividade (responder, desvincular equipamento): refaz no modelo novo
 * os preenchimentos dos formulários configuráveis dessa atividade a partir das tabelas antigas, com os ids da cópia.
 */
export async function espelharRespostasDaAtividade(db: Db, empresaId: string, atividadeId: string) {
  if (!(await modeloNovoAtivo(empresaId, db))) return;
  await db.formularioPreenchimento.deleteMany({
    where: { empresaId, atividadeId, OR: [{ origemLegado: { startsWith: `formulario_equipamento:${atividadeId}:` } }, { origemLegado: { startsWith: `formulario_atividade:${atividadeId}:` } }] },
  });
  const porEquip = await db.respostaFormularioEquipamento.findMany({
    where: { empresaId, atividadeId, formulario: { empresaId } },
    select: { id: true, equipamentoId: true, formularioId: true, campoId: true, resposta: true, arquivoUrl: true, respondidoEm: true, campo: { select: { label: true } } },
  });
  const grupos = new Map<string, typeof porEquip>();
  for (const r of porEquip) {
    const origem = `formulario_equipamento:${atividadeId}:${r.equipamentoId}:${r.formularioId}`;
    grupos.set(origem, [...(grupos.get(origem) ?? []), r]);
  }
  for (const [origem, rs] of grupos) {
    const datas = rs.map((r) => r.respondidoEm.getTime());
    const fp = idLegado("fp", origem);
    await db.formularioPreenchimento.create({
      data: {
        id: fp, empresaId, formularioId: rs[0].formularioId, atividadeId, equipamentoId: rs[0].equipamentoId, origemLegado: origem,
        concluidoEm: new Date(Math.max(...datas)), criadoEm: new Date(Math.min(...datas)),
        respostas: {
          create: rs.map((r) => ({
            id: idLegado("fr", `formulario_equipamento_resposta:${r.id}`), campoId: r.campoId, valor: r.resposta,
            arquivos: r.arquivoUrl ? [{ url: r.arquivoUrl }] : Prisma.DbNull, textoPergunta: r.campo.label, respondidoEm: r.respondidoEm,
            origemLegado: `formulario_equipamento_resposta:${r.id}`,
          })),
        },
      },
    });
  }
  const daAtividade = await db.atividadeResposta.findMany({
    where: { atividadeId, formulario: { empresaId } },
    select: { id: true, formularioId: true, campoId: true, resposta: true, arquivoUrl: true, respondidoEm: true, respondidoPorId: true, campo: { select: { label: true } } },
  });
  const porForm = new Map<string, typeof daAtividade>();
  for (const r of daAtividade) porForm.set(r.formularioId, [...(porForm.get(r.formularioId) ?? []), r]);
  for (const [formularioId, rs] of porForm) {
    const origem = `formulario_atividade:${atividadeId}:${formularioId}`;
    const datas = rs.flatMap((r) => (r.respondidoEm ? [r.respondidoEm.getTime()] : []));
    await db.formularioPreenchimento.create({
      data: {
        id: idLegado("fp", origem), empresaId, formularioId, atividadeId, origemLegado: origem,
        ...(datas.length > 0 && { concluidoEm: new Date(Math.max(...datas)), criadoEm: new Date(Math.min(...datas)) }),
        respostas: {
          create: rs.map((r) => ({
            id: idLegado("fr", `formulario_atividade_resposta:${r.id}`), campoId: r.campoId, valor: r.resposta,
            arquivos: r.arquivoUrl ? [{ url: r.arquivoUrl }] : Prisma.DbNull, textoPergunta: r.campo.label,
            ...(r.respondidoEm && { respondidoEm: r.respondidoEm }), ...(r.respondidoPorId && { respondidoPorId: r.respondidoPorId }),
            origemLegado: `formulario_atividade_resposta:${r.id}`,
          })),
        },
      },
    });
  }
}

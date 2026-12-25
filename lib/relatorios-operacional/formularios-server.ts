/**
 * RELATÓRIOS › FORMULÁRIOS e PONTUAÇÃO: as leituras.
 *
 * Lê as tabelas em que o app e o escritório gravam (respostas_formulario_equipamento, atividade_respostas e
 * checklist_respostas), como a aba Formulários da OS. O caminho é um só para o número e para a lista dele:
 *  1. `respondidos`: os formulários respondidos da tela, com o dia e quem respondeu;
 *  2. as respostas SÓ desses formulários.
 * O agrupamento é feito no banco: um ano de empresa grande tem centenas de milhares de respostas. O arquivo (foto,
 * assinatura) nunca é lido, só se existe.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import { rotuloTipo } from "@/lib/formularios/perguntas";
import { textoDaResposta } from "@/lib/formularios/exportacao";
import { ROTULO_STATUS } from "@/lib/execucao/pendencias";
import { tipoDoItem } from "@/lib/checklist/tipo";
import type { RecorteLista } from "./abas";
import { faixaDoPeriodo, whereOs, whereTipos, type ContextoRelatorio } from "./contexto";
import {
  chaveForm, formatoDaPergunta, lerChaveForm, marcadas, numeroDaResposta, opcoesContadas, percentualDosPontos, pontosDoPreenchimento,
  type CampoRelatorio, type FormatoPergunta, type RespostaLida,
} from "./formularios";

/** Um formulário respondido */
export interface Respondido { form: string; atividadeId: string; equipamentoId: string | null; em: Date; quem: string | null }

const COM_RESPOSTA = Prisma.sql`(r."arquivoUrl" IS NOT NULL OR btrim(coalesce(r.resposta, '')) <> '')`;
const COM_CHECKLIST = Prisma.sql`(r.status IS NOT NULL OR r.valor IS NOT NULL OR btrim(coalesce(r.observacao, '')) <> '')`;
const LOTE = 10_000;

interface Bruto { a: string; e: string | null; f: string; g: string | null; em: Date; quem: string | null }

/** Os formulários respondidos da tela, do mais novo para o mais antigo. `soForm` = só os de um formulário. */
export async function respondidos(ctx: ContextoRelatorio, soForm: string | null = null): Promise<Respondido[]> {
  const { empresaId, filtros } = ctx;
  const { gte = null, lt = null } = faixaDoPeriodo(filtros.periodo) ?? {};
  const so = lerChaveForm(soForm);
  if (soForm && !so) return [];
  const desde = gte ? Prisma.sql`AND r.respondido_em >= ${gte}` : Prisma.empty;
  // O dia é o da ÚLTIMA resposta: quem recebeu outra depois do período é do período seguinte
  const ate = lt ? Prisma.sql`HAVING max(r.respondido_em) < ${lt}` : Prisma.empty;
  const quem = Prisma.sql`(array_agg(r.respondido_por_id ORDER BY r.respondido_em DESC, r.id))[1]`;
  const lerForms = !so || so.origem === "formulario", lerChecklists = !so || so.origem !== "formulario";
  const doForm = so ? Prisma.sql`AND r.formulario_id = ${so.id}` : Prisma.empty;
  const doChecklist = !so ? Prisma.empty : so.origem === "modelo" ? Prisma.sql`AND i.modelo_id = ${so.id}` : Prisma.sql`AND i.modelo_id IS NULL AND i.tipo_equipamento_id = ${so.id}`;
  const daResposta = Prisma.sql`coalesce(r.respondido_em, a.concluida_em, a.iniciada_em, a.data_agendada, a.criado_em)`;
  const [doEquipamento, daAtividade, checklists] = await Promise.all([
    lerForms ? prisma.$queryRaw<Bruto[]>`
      SELECT r.atividade_id AS a, r.equipamento_id AS e, r.formulario_id AS f, NULL AS g, max(r.respondido_em) AS em, ${quem} AS quem
      FROM respostas_formulario_equipamento r
      WHERE r.empresa_id = ${empresaId} ${desde} ${doForm} AND ${COM_RESPOSTA}
      GROUP BY 1, 2, 3 ${ate}` : [],
    // Formulário da atividade: a resposta da versão anterior não guardou quem nem quando (valem o responsável e o dia da atividade)
    lerForms ? prisma.$queryRaw<Bruto[]>`
      SELECT r.atividade_id AS a, NULL AS e, r.formulario_id AS f, NULL AS g, max(${daResposta}) AS em, (array_agg(r.respondido_por_id ORDER BY r.respondido_em DESC NULLS LAST, r.id))[1] AS quem
      FROM atividade_respostas r JOIN atividades_os a ON a.id = r.atividade_id
      WHERE a.empresa_id = ${empresaId} ${doForm} AND ${COM_RESPOSTA} ${gte ? Prisma.sql`AND ${daResposta} >= ${gte}` : Prisma.empty}
      GROUP BY 1, 3 ${lt ? Prisma.sql`HAVING max(${daResposta}) < ${lt}` : Prisma.empty}` : [],
    lerChecklists ? prisma.$queryRaw<Bruto[]>`
      SELECT r.atividade_id AS a, r.equipamento_id AS e, i.modelo_id AS f, i.tipo_equipamento_id AS g, max(r.respondido_em) AS em, ${quem} AS quem
      FROM checklist_respostas r JOIN checklist_tipo_itens i ON i.id = r.item_id
      WHERE r.empresa_id = ${empresaId} ${desde} ${doChecklist} AND ${COM_CHECKLIST}
      GROUP BY 1, 2, 3, 4 ${ate}` : [],
  ]);
  const lidos: (Respondido & { usuario: boolean })[] = [
    ...[...doEquipamento.map((b) => ({ ...b, usuario: false })), ...daAtividade.map((b) => ({ ...b, usuario: true }))]
      .map((b) => ({ form: chaveForm("formulario", b.f), atividadeId: b.a, equipamentoId: b.e, em: b.em, quem: b.quem, usuario: b.usuario })),
    ...checklists.map((b) => ({ form: b.f ? chaveForm("modelo", b.f) : chaveForm("geral", b.g!), atividadeId: b.a, equipamentoId: b.e, em: b.em, quem: b.quem, usuario: true })),
  ];
  if (!lidos.length) return [];

  // Quem pode ver e os filtros de OS: as atividades passam pelo mesmo filtro das outras abas
  const ids = [...new Set(lidos.map((l) => l.atividadeId))];
  const usuarios = [...new Set(lidos.flatMap((l) => (l.usuario && l.quem ? [l.quem] : [])))];
  const lotes = Array.from({ length: Math.ceil(ids.length / LOTE) }, (_, i) => ids.slice(i * LOTE, (i + 1) * LOTE));
  const [atividades, tecnicoDe] = await Promise.all([
    Promise.all(lotes.map((lote) => prisma.atividadeOs.findMany({
      where: { AND: [{ empresaId, id: { in: lote }, status: { not: "CANCELADA" }, ordemServico: whereOs(ctx) }, whereTipos(filtros.tipoOsIds)] }, select: { id: true, tecnicoId: true },
    }))),
    colaboradorDosUsuarios(empresaId, usuarios),
  ]);
  const responsavel = new Map(atividades.flat().map((a) => [a.id, a.tecnicoId]));
  return lidos.flatMap(({ usuario, ...l }) => {
    if (!responsavel.has(l.atividadeId)) return [];
    // O checklist respondido no escritório, por quem não é colaborador, fica com o responsável da atividade
    const quem = (usuario ? (l.quem ? tecnicoDe.get(l.quem) : null) : l.quem) ?? responsavel.get(l.atividadeId) ?? null;
    return filtros.tecnicoIds.length && (!quem || !filtros.tecnicoIds.includes(quem)) ? [] : [{ ...l, quem }];
  }).sort((a, b) => b.em.getTime() - a.em.getTime() || chaveDe(a).localeCompare(chaveDe(b)));
}

/**
 * O colaborador de cada login: o mesmo e-mail, o mais antigo (lib/tecnico/escopo › tecnicoDoUsuario). Aqui vale também o
 * inativo: o que respondeu quem já saiu da empresa continua no nome dele.
 */
async function colaboradorDosUsuarios(empresaId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const [usuarios, tecnicos] = await Promise.all([
    prisma.usuario.findMany({ where: { empresaId, id: { in: [...ids] } }, select: { id: true, email: true } }),
    prisma.tecnico.findMany({ where: { empresaId, email: { not: null } }, orderBy: [{ ativo: "desc" }, { criadoEm: "asc" }], select: { id: true, email: true } }),
  ]);
  const doEmail = new Map<string, string>();
  for (const t of tecnicos) { const e = t.email!.trim().toLowerCase(); if (e && !doEmail.has(e)) doEmail.set(e, t.id); }
  return new Map(usuarios.flatMap((u) => { const t = doEmail.get(u.email.trim().toLowerCase()); return t ? [[u.id, t] as const] : []; }));
}

export const chaveDe = (r: Pick<Respondido, "form" | "atividadeId" | "equipamentoId">) => `${r.form}|${r.atividadeId}|${r.equipamentoId ?? ""}`;

/* ───────── os formulários e as perguntas ───────── */

/** O nome de cada formulário (só da empresa) */
async function nomesDosForms(empresaId: string, chaves: readonly string[]): Promise<Map<string, string>> {
  const de = (o: "formulario" | "modelo" | "geral") => chaves.flatMap((c) => { const l = lerChaveForm(c); return l?.origem === o ? [l.id] : []; });
  const [forms, modelos, tipos] = await Promise.all([
    prisma.formularioTemplate.findMany({ where: { empresaId, id: { in: de("formulario") } }, select: { id: true, nome: true } }),
    prisma.checklistModelo.findMany({ where: { empresaId, id: { in: de("modelo") } }, select: { id: true, nome: true, tipoEquipamento: { select: { nome: true } } } }),
    prisma.tipoEquipamentoCustom.findMany({ where: { empresaId, id: { in: de("geral") } }, select: { id: true, nome: true } }),
  ]);
  return new Map([
    ...forms.map((f) => [chaveForm("formulario", f.id), f.nome] as const),
    ...modelos.map((m) => [chaveForm("modelo", m.id), `Checklist ${m.tipoEquipamento.nome}: ${m.nome}`] as const),
    ...tipos.map((t) => [chaveForm("geral", t.id), `Checklist ${t.nome}`] as const),
  ]);
}

const STATUS = Object.values(ROTULO_STATUS);
/** O item do checklist como pergunta: OK / Atenção / Não se aplica, medição ou texto */
const TIPO_ITEM = { OK_ATENCAO_NA: "STATUS", MEDICAO: "MEDICAO", TEXTO_LONGO: "TEXTO_LONGO" } as const;

/** As perguntas de um formulário, na ordem, com as que saíram dele (as respostas continuam) */
async function perguntasDoForm(empresaId: string, chave: string): Promise<CampoRelatorio[]> {
  const f = lerChaveForm(chave);
  if (!f) return [];
  if (f.origem === "formulario") {
    return prisma.formularioCampo.findMany({
      where: { formularioId: f.id, formulario: { empresaId } }, orderBy: [{ ativo: "desc" }, { ordem: "asc" }, { id: "asc" }],
      select: { id: true, label: true, tipo: true, opcoes: true, pontos: true, ordem: true, ativo: true },
    });
  }
  const itens = await prisma.checklistTipoItem.findMany({
    where: { empresaId, ...(f.origem === "modelo" ? { modeloId: f.id } : { modeloId: null, tipoEquipamentoId: f.id }) }, orderBy: [{ ativo: "desc" }, { ordem: "asc" }, { criadoEm: "asc" }],
    select: { id: true, texto: true, tipoResposta: true, formatoResposta: true, ordem: true, ativo: true },
  });
  return itens.map((i) => { const tipo = TIPO_ITEM[tipoDoItem(i)]; return { id: i.id, label: i.texto, tipo, opcoes: tipo === "STATUS" ? STATUS : null, pontos: null, ordem: i.ordem, ativo: i.ativo }; });
}

const rotuloDaPergunta = (c: CampoRelatorio) => (c.tipo === "STATUS" ? "OK / Atenção / Não se aplica" : c.tipo === "MEDICAO" ? "Medição" : rotuloTipo(c));

/* ───────── as respostas ───────── */

type LinhaResposta = RespostaLida & { a: string; e: string | null };

/** O par atividade + equipamento dos formulários respondidos, como tabela: a consulta só vê as respostas deles */
const pares = (l: readonly Respondido[]) => Prisma.sql`unnest(${l.map((r) => r.atividadeId)}::text[], ${l.map((r) => r.equipamentoId ?? "")}::text[]) AS p(a, e)`;

/** A resposta de um item do checklist como texto: a situação, a medição com a unidade ou a observação */
const TEXTO_ITEM = Prisma.sql`CASE
  WHEN r.status IS NOT NULL THEN CASE r.status::text WHEN 'OK' THEN ${ROTULO_STATUS.OK} WHEN 'ATENCAO' THEN ${ROTULO_STATUS.ATENCAO} ELSE ${ROTULO_STATUS.NAO_SE_APLICA} END
  WHEN r.valor IS NOT NULL THEN btrim(replace(trim_scale(r.valor)::text, '.', ',') || ' ' || coalesce(r.unidade, ''))
  ELSE r.observacao END`;

/** As respostas dos formulários respondidos (de todas as perguntas, ou só das pedidas) */
async function respostasDe(chave: string, lista: readonly Respondido[], campos: readonly string[] | null): Promise<LinhaResposta[]> {
  const f = lerChaveForm(chave);
  if (!f || !lista.length || campos?.length === 0) return [];
  if (f.origem !== "formulario") {
    return prisma.$queryRaw<LinhaResposta[]>`
      SELECT r.atividade_id AS a, r.equipamento_id AS e, r.item_id AS campo, ${TEXTO_ITEM} AS resposta, false AS arquivo
      FROM ${pares(lista)} JOIN checklist_respostas r ON r.atividade_id = p.a AND r.equipamento_id = p.e JOIN checklist_tipo_itens i ON i.id = r.item_id
      WHERE ${f.origem === "modelo" ? Prisma.sql`i.modelo_id = ${f.id}` : Prisma.sql`i.modelo_id IS NULL AND i.tipo_equipamento_id = ${f.id}`} AND ${COM_CHECKLIST}
        ${campos ? Prisma.sql`AND r.item_id = ANY(${campos}::text[])` : Prisma.empty}`;
  }
  const so = campos ? Prisma.sql`AND r.campo_id = ANY(${campos}::text[])` : Prisma.empty;
  const doEquipamento = lista.filter((l) => l.equipamentoId), daAtividade = lista.filter((l) => !l.equipamentoId);
  const [x, y] = await Promise.all([
    doEquipamento.length ? prisma.$queryRaw<LinhaResposta[]>`
      SELECT r.atividade_id AS a, r.equipamento_id AS e, r.campo_id AS campo, r.resposta, r."arquivoUrl" IS NOT NULL AS arquivo
      FROM ${pares(doEquipamento)} JOIN respostas_formulario_equipamento r ON r.atividade_id = p.a AND r.equipamento_id = p.e
      WHERE r.formulario_id = ${f.id} AND ${COM_RESPOSTA} ${so}` : [],
    daAtividade.length ? prisma.$queryRaw<LinhaResposta[]>`
      SELECT r.atividade_id AS a, NULL AS e, r.campo_id AS campo, r.resposta, r."arquivoUrl" IS NOT NULL AS arquivo
      FROM ${pares(daAtividade)} JOIN atividade_respostas r ON r.atividade_id = p.a
      WHERE r.formulario_id = ${f.id} AND ${COM_RESPOSTA} ${so}` : [],
  ]);
  return [...x, ...y];
}

const chaveDaLinha = (form: string, l: { a: string; e: string | null }) => `${form}|${l.a}|${l.e ?? ""}`;
const textoDa = (c: CampoRelatorio, r: RespostaLida) => (c.tipo === "STATUS" || c.tipo === "MEDICAO" ? r.resposta ?? "" : textoDaResposta(c.tipo, r.resposta, r.arquivo ? "x" : null));

/* ───────── a aba Formulários ───────── */

export interface PerguntaRelatorio {
  id: string; texto: string; tipo: string; formato: FormatoPergunta; ativa: boolean;
  /** Quantos formulários têm esta pergunta respondida */
  respostas: number;
  opcoes: { valor: string; quantas: number }[];
  numeros: { media: number; menor: number; maior: number } | null;
  /** As últimas respostas em texto */
  ultimas: { texto: string; osId: string; numero: string }[];
}
export interface PainelFormularios {
  /** Os formulários com resposta no período, do mais respondido para o menos */
  forms: { chave: string; nome: string; respondidos: number }[];
  total: number;
  aberto: { chave: string; nome: string; respondidos: number; perguntas: PerguntaRelatorio[] } | null;
}
const MAX_ULTIMAS = 5;

export async function painelFormularios(ctx: ContextoRelatorio, pedido: string | null): Promise<PainelFormularios> {
  const todos = await respondidos(ctx);
  const porForm = new Map<string, Respondido[]>();
  for (const r of todos) { const g = porForm.get(r.form); if (g) g.push(r); else porForm.set(r.form, [r]); }
  const nomes = await nomesDosForms(ctx.empresaId, [...porForm.keys()]);
  const forms = [...porForm].map(([chave, l]) => ({ chave, nome: nomes.get(chave) ?? "Formulário excluído", respondidos: l.length }))
    .sort((a, b) => b.respondidos - a.respondidos || a.nome.localeCompare(b.nome, "pt-BR"));
  const escolhido = forms.find((f) => f.chave === pedido) ?? forms[0] ?? null;
  if (!escolhido) return { forms, total: 0, aberto: null };

  const lista = porForm.get(escolhido.chave)!;
  const [campos, respostas] = await Promise.all([perguntasDoForm(ctx.empresaId, escolhido.chave), respostasDe(escolhido.chave, lista, null)]);
  const porCampo = new Map<string, LinhaResposta[]>();
  for (const r of respostas) { const g = porCampo.get(r.campo); if (g) g.push(r); else porCampo.set(r.campo, [r]); }
  const ordem = new Map(lista.map((l, i) => [chaveDe(l), i]));
  const perguntas = campos.filter((c) => c.ativo || porCampo.has(c.id)).map((c) => {
    const dela = porCampo.get(c.id) ?? [];
    const formato = formatoDaPergunta(c);
    const contagem = new Map<string, number>();
    if (formato === "opcoes") for (const r of dela) for (const v of marcadas(c.tipo, r.resposta)) contagem.set(v, (contagem.get(v) ?? 0) + 1);
    const numeros = formato === "numero" ? dela.flatMap((r) => { const n = numeroDaResposta(r.resposta?.split(" ")[c.tipo === "MOEDA" ? 1 : 0] ?? null) ?? numeroDaResposta(r.resposta); return n === null ? [] : [n]; }) : [];
    const ultimas = formato === "opcoes" ? [] : maisNovas(dela, (r) => ordem.get(chaveDaLinha(escolhido.chave, r)) ?? 0, MAX_ULTIMAS).map((r) => ({ atividadeId: r.a, texto: textoDa(c, r) || "Enviado" }));
    return {
      id: c.id, texto: c.label, tipo: rotuloDaPergunta(c), formato, ativa: c.ativo, respostas: dela.length,
      opcoes: formato === "opcoes" ? opcoesContadas(c, contagem) : [],
      numeros: numeros.length ? { media: numeros.reduce((s, n) => s + n, 0) / numeros.length, menor: numeros.reduce((a, b) => Math.min(a, b)), maior: numeros.reduce((a, b) => Math.max(a, b)) } : null,
      ultimas,
    };
  });
  const os = await numerosDasOs(ctx.empresaId, perguntas.flatMap((p) => p.ultimas.map((u) => u.atividadeId)));
  return {
    forms, total: todos.length,
    aberto: { ...escolhido, perguntas: perguntas.map((p) => ({ ...p, ultimas: p.ultimas.map((u) => ({ texto: u.texto, ...os.get(u.atividadeId)! })) })) },
  };
}

/** As `n` primeiras pela ordem dada, sem ordenar tudo */
function maisNovas<T>(l: readonly T[], posicao: (t: T) => number, n: number): T[] {
  const m: { t: T; p: number }[] = [];
  for (const t of l) {
    const p = posicao(t);
    if (m.length === n && p >= m[n - 1].p) continue;
    const i = m.findIndex((x) => x.p > p);
    m.splice(i < 0 ? m.length : i, 0, { t, p });
    if (m.length > n) m.pop();
  }
  return m.map((x) => x.t);
}

async function numerosDasOs(empresaId: string, atividades: string[]): Promise<Map<string, { osId: string; numero: string }>> {
  const l = await prisma.atividadeOs.findMany({ where: { empresaId, id: { in: [...new Set(atividades)] } }, select: { id: true, ordemServico: { select: { id: true, numero: true, chamadoNumero: true } } } });
  return new Map(l.map((a) => [a.id, { osId: a.ordemServico.id, numero: a.ordemServico.chamadoNumero ?? a.ordemServico.numero }]));
}

/* ───────── a aba Pontuação ───────── */

type Pontuado = Respondido & { pontos: number; maximo: number };

/** Os formulários respondidos que valem pontos: os marcados "Formulário avaliado", com ao menos uma pergunta com pontos respondida */
export async function pontuadosDaTela(ctx: ContextoRelatorio, soForm: string | null = null): Promise<Pontuado[]> {
  const campos = await prisma.formularioCampo.findMany({
    where: { formulario: { empresaId: ctx.empresaId, avaliado: true }, pontos: { not: Prisma.DbNull } },
    select: { id: true, formularioId: true, label: true, tipo: true, opcoes: true, pontos: true, ordem: true, ativo: true },
  });
  if (!campos.length) return [];
  const porForm = new Map<string, Map<string, CampoRelatorio>>();
  for (const { formularioId, ...c } of campos) {
    const k = chaveForm("formulario", formularioId);
    porForm.set(k, (porForm.get(k) ?? new Map()).set(c.id, c));
  }
  const lista = (await respondidos(ctx, soForm)).filter((r) => porForm.has(r.form));
  const respostas = new Map<string, LinhaResposta[]>();
  await Promise.all([...porForm].map(async ([form, cs]) => {
    for (const r of await respostasDe(form, lista.filter((l) => l.form === form), [...cs.keys()])) {
      const k = chaveDaLinha(form, r), g = respostas.get(k);
      if (g) g.push(r); else respostas.set(k, [r]);
    }
  }));
  return lista.flatMap((l) => { const p = pontosDoPreenchimento(porForm.get(l.form)!, respostas.get(chaveDe(l)) ?? []); return p.maximo > 0 ? [{ ...l, ...p }] : []; });
}

export interface LinhaPontuacao { id: string; nome: string; foto: string | null; posicao: number; formularios: number; pontos: number; maximo: number; percentual: number }
export interface PainelPontuacao { linhas: LinhaPontuacao[]; /** Algum formulário da empresa vale pontos? */ temAvaliado: boolean }

export async function painelPontuacao(ctx: ContextoRelatorio): Promise<PainelPontuacao> {
  const [lista, temAvaliado] = await Promise.all([
    pontuadosDaTela(ctx),
    prisma.formularioTemplate.findFirst({ where: { empresaId: ctx.empresaId, avaliado: true, campos: { some: { pontos: { not: Prisma.DbNull } } } }, select: { id: true } }),
  ]);
  const soma = new Map<string, { formularios: number; pontos: number; maximo: number }>();
  for (const p of lista) {
    if (!p.quem) continue;
    const s = soma.get(p.quem) ?? { formularios: 0, pontos: 0, maximo: 0 };
    soma.set(p.quem, { formularios: s.formularios + 1, pontos: s.pontos + p.pontos, maximo: s.maximo + p.maximo });
  }
  const ids = [...soma.keys()];
  const [tecnicos, fotos] = await Promise.all([
    prisma.tecnico.findMany({ where: { empresaId: ctx.empresaId, id: { in: ids } }, select: { id: true, nome: true } }), fotosDosColaboradores(ids),
  ]);
  const linhas = tecnicos.map((t) => { const s = soma.get(t.id)!; return { id: t.id, nome: t.nome, foto: fotos.get(t.id) ?? null, posicao: 0, ...s, percentual: percentualDosPontos(s.pontos, s.maximo)! }; })
    .sort((a, b) => b.percentual - a.percentual || b.formularios - a.formularios || a.nome.localeCompare(b.nome, "pt-BR"));
  // O mesmo percentual fica na mesma posição
  linhas.forEach((l, i) => { l.posicao = i > 0 && linhas[i - 1].percentual === l.percentual ? linhas[i - 1].posicao : i + 1; });
  return { linhas, temAvaliado: !!temAvaliado };
}

/* ───────── a lista ───────── */

export interface LinhaFormulario {
  id: string; osId: string; numero: string; cliente: string; equipamento: string | null; formulario: string; colaborador: string | null; em: string;
  /** A resposta da pergunta da lista */
  resposta: string | null;
  pontos: number | null; maximo: number | null;
}
type ItemLista = Respondido & { resposta: string | null; pontos: number | null; maximo: number | null };

/** A lista de um número: `todas` já filtradas e na ordem; `detalhar` lê só as linhas da página */
export async function listaDeFormularios(ctx: ContextoRelatorio, r: RecorteLista) {
  let todas: ItemLista[];
  let pergunta: string | null = null;
  if (r.lista === "pontuados") {
    todas = (await pontuadosDaTela(ctx, r.form ?? null)).map((p) => ({ ...p, resposta: null }));
  } else {
    const lista = await respondidos(ctx, r.form ?? null);
    const campo = r.form && r.campo ? (await perguntasDoForm(ctx.empresaId, r.form)).find((c) => c.id === r.campo) : null;
    if (r.campo && !campo) todas = [];
    else if (campo) {
      pergunta = campo.label;
      const dela = new Map((await respostasDe(r.form!, lista, [campo.id])).filter((x) => !r.valor || marcadas(campo.tipo, x.resposta).includes(r.valor)).map((x) => [chaveDaLinha(r.form!, x), textoDa(campo, x) || "Enviado"]));
      todas = lista.flatMap((l) => { const resposta = dela.get(chaveDe(l)); return resposta === undefined ? [] : [{ ...l, resposta, pontos: null, maximo: null }]; });
    } else todas = lista.map((l) => ({ ...l, resposta: null, pontos: null, maximo: null }));
  }
  if (r.colab) todas = todas.filter((l) => l.quem === r.colab);
  const pontuada = r.lista === "pontuados";
  return {
    todas, pergunta, pontos: pontuada ? todas.reduce((s, l) => s + l.pontos!, 0) : null, maximo: pontuada ? todas.reduce((s, l) => s + l.maximo!, 0) : null,
    detalhar: (linhas: ItemLista[]) => detalhar(ctx.empresaId, linhas),
  };
}

async function detalhar(empresaId: string, linhas: ItemLista[]): Promise<LinhaFormulario[]> {
  const unicos = (l: (string | null)[]) => [...new Set(l.filter((x): x is string => !!x))];
  const emLotes = async <T,>(ids: string[], ler: (lote: string[]) => Promise<T[]>) => {
    const saida: T[] = [];
    for (let i = 0; i < ids.length; i += LOTE) saida.push(...await ler(ids.slice(i, i + LOTE)));
    return saida;
  };
  const [atividades, equipamentos, tecnicos, nomes] = await Promise.all([
    emLotes(unicos(linhas.map((l) => l.atividadeId)), (lote) => prisma.atividadeOs.findMany({
      where: { empresaId, id: { in: lote } }, select: { id: true, ordemServico: { select: { id: true, numero: true, chamadoNumero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
    })),
    emLotes(unicos(linhas.map((l) => l.equipamentoId)), (lote) => prisma.equipamento.findMany({
      where: { empresaId, id: { in: lote } }, select: { id: true, nome: true, marca: true, modelo: true, capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } } },
    })),
    prisma.tecnico.findMany({ where: { empresaId, id: { in: unicos(linhas.map((l) => l.quem)) } }, select: { id: true, nome: true } }),
    nomesDosForms(empresaId, unicos(linhas.map((l) => l.form))),
  ]);
  const a = new Map(atividades.map((x) => [x.id, x.ordemServico])), e = new Map(equipamentos.map((x) => [x.id, nomeDoEquipamento(x)])), t = new Map(tecnicos.map((x) => [x.id, x.nome]));
  return linhas.flatMap((l) => {
    const os = a.get(l.atividadeId);
    return os ? [{
      id: chaveDe(l), osId: os.id, numero: os.chamadoNumero ?? os.numero, cliente: os.cliente.nomeFantasia || os.cliente.nome, equipamento: l.equipamentoId ? e.get(l.equipamentoId) ?? null : null,
      formulario: nomes.get(l.form) ?? "Formulário excluído", colaborador: l.quem ? t.get(l.quem) ?? null : null, em: l.em.toISOString(), resposta: l.resposta, pontos: l.pontos, maximo: l.maximo,
    }] : [];
  });
}

/* ───────── o Exportar das respostas ───────── */

/** Uma linha por formulário respondido e uma coluna por pergunta, como o Exportar do formulário em Configurações */
export async function respostasParaExportar(ctx: ContextoRelatorio, form: string): Promise<{ perguntas: string[]; linhas: { base: LinhaFormulario; respostas: string[] }[] }> {
  const lista = await respondidos(ctx, form);
  const [campos, respostas, base] = await Promise.all([
    perguntasDoForm(ctx.empresaId, form), respostasDe(form, lista, null), detalhar(ctx.empresaId, lista.map((l) => ({ ...l, resposta: null, pontos: null, maximo: null }))),
  ]);
  const comResposta = new Set(respostas.map((r) => r.campo));
  const colunas = campos.filter((c) => c.ativo || comResposta.has(c.id));
  const campoDe = new Map(colunas.map((c) => [c.id, c]));
  const textos = new Map<string, Map<string, string>>();
  for (const r of respostas) {
    const c = campoDe.get(r.campo);
    if (!c) continue;
    const k = chaveDaLinha(form, r);
    textos.set(k, (textos.get(k) ?? new Map()).set(c.id, textoDa(c, r)));
  }
  return { perguntas: colunas.map((c) => (c.ativo ? c.label : `${c.label} (versão anterior)`)), linhas: base.map((b) => ({ base: b, respostas: colunas.map((c) => textos.get(b.id)?.get(c.id) ?? "") })) };
}

/** Os nomes que o título da lista leva: o formulário e a pergunta */
export async function nomesDaLista(empresaId: string, r: RecorteLista): Promise<{ form: string | null; pergunta: string | null }> {
  if (!r.form) return { form: null, pergunta: null };
  const [nomes, campos] = await Promise.all([nomesDosForms(empresaId, [r.form]), r.campo ? perguntasDoForm(empresaId, r.form) : []]);
  return { form: nomes.get(r.form) ?? null, pergunta: campos.find((c) => c.id === r.campo)?.label ?? null };
}

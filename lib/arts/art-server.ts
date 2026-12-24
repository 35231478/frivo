/**
 * ARTs (anotações de 01/12, parte D) — o cadastro no servidor. Tudo filtrado pela empresa da sessão.
 *
 *  - Um jeito só de ligar: o CONTRATO pela linha (item) da ART que aponta para ele; PMOC e orçamento pelo `art_id`.
 *  - Os campos antigos (`art_numero` do contrato/PMOC/orçamento e `art_vencimento` do contrato) viram ESPELHO do
 *    cadastro (`espelhar`): relatórios, portal, exportação e o documento do PMOC continuam lendo de lá.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { diaCivilDeChave } from "@/lib/fuso";
import { alvosDaArt, DIAS_AVISO_PADRAO, DIAS_LEMBRETE_PADRAO, situacaoDoTermino, type ArtInput, type ItemArtInput, type SituacaoArt } from "@/lib/arts/art";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

export class ErroArt extends Error {
  constructor(message: string, public status = 400, public campos?: Record<string, string>) { super(message); }
}

type Tx = Prisma.TransactionClient | typeof prisma;
const data = (v: string | null | undefined) => (v ? diaCivilDeChave(v) : null);
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

// ---------------------------------------------------------------------------------------------------------------
// Configuração (renovação)

export interface ConfigArt { renovacaoAuto: boolean; avisoDias: number; lembreteDias: number; emailEscritorio: string | null }
export async function configArt(empresaId: string): Promise<ConfigArt> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { artRenovacaoAuto: true, artAvisoDias: true, artLembreteDias: true, artEmailEscritorio: true } });
  return {
    renovacaoAuto: c?.artRenovacaoAuto ?? false, avisoDias: c?.artAvisoDias ?? DIAS_AVISO_PADRAO,
    lembreteDias: c?.artLembreteDias ?? DIAS_LEMBRETE_PADRAO, emailEscritorio: c?.artEmailEscritorio ?? null,
  };
}
export async function salvarConfigArt(empresaId: string, c: ConfigArt): Promise<void> {
  const d = { artRenovacaoAuto: c.renovacaoAuto, artAvisoDias: c.avisoDias, artLembreteDias: c.lembreteDias, artEmailEscritorio: c.emailEscritorio };
  await prisma.configuracao.upsert({ where: { empresaId }, update: d, create: { empresaId, ...d } });
}

// ---------------------------------------------------------------------------------------------------------------
// Leitura

const SELECT_ITEM = {
  id: true, contratoId: true, unidadeId: true, contratante: true, inicio: true, termino: true, arquivoNome: true, encerradoEm: true, substituidoPorArtId: true,
  contrato: { select: { numero: true } }, unidade: { select: { nome: true } },
} satisfies Prisma.ArtItemSelect;

const SELECT_ART = {
  id: true, clienteId: true, numero: true, tipo: true, responsavelTecnicoId: true, registroRt: true, inicio: true, termino: true, valor: true,
  observacao: true, arquivoNome: true, arquivoTamanho: true, encerradaEm: true, substituidaPorId: true, criadoEm: true,
  cliente: { select: { nome: true } }, responsavelTecnico: { select: { nome: true, registroUf: true, rnp: true } },
  substituidaPor: { select: { id: true, numero: true } },
  itens: { select: SELECT_ITEM, orderBy: { criadoEm: "asc" } },
} satisfies Prisma.ArtSelect;
type LinhaArt = Prisma.ArtGetPayload<{ select: typeof SELECT_ART }>;

export interface ItemArtTela {
  id: string; contratoId: string | null; contratoNumero: string | null; unidadeId: string | null; unidadeNome: string | null;
  contratante: string | null; inicio: string | null; termino: string | null; arquivoNome: string | null;
  encerrado: boolean; substituidoPorArtId: string | null; situacao: SituacaoArt; dias: number | null;
}
export interface ArtTela {
  id: string; clienteId: string; clienteNome: string; numero: string; tipo: string; responsavelTecnicoId: string | null; rtNome: string | null;
  registroRt: string | null; inicio: string | null; termino: string | null; valor: number | null; observacao: string | null;
  /** A UF do registro e o RNP do responsável técnico da ART (o cadastro dele) */
  rtRegistroUf: string | null; rtRnp: string | null;
  arquivoNome: string | null; encerrada: boolean; substituidaPor: { id: string; numero: string } | null;
  /** A situação mais urgente entre os alvos (a ART individual, ou os itens da múltipla) */
  situacao: SituacaoArt; dias: number | null;
  itens: ItemArtTela[];
}

const ORDEM_URGENCIA: SituacaoArt[] = ["VENCIDA", "VENCENDO", "VIGENTE", "SEM_TERMINO", "ENCERRADA"];

export function artParaTela(a: LinhaArt, diasAviso: number, agora = new Date()): ArtTela {
  const encerrada = !!a.encerradaEm;
  const itens: ItemArtTela[] = a.itens.map((i) => {
    const s = situacaoDoTermino(a.tipo === "MULTIPLA" ? (i.termino ?? a.termino) : a.termino, encerrada || !!i.encerradoEm, diasAviso, agora);
    return {
      id: i.id, contratoId: i.contratoId, contratoNumero: i.contrato?.numero ?? null, unidadeId: i.unidadeId, unidadeNome: i.unidade?.nome ?? null,
      contratante: i.contratante, inicio: iso(i.inicio), termino: iso(i.termino), arquivoNome: i.arquivoNome, encerrado: !!i.encerradoEm,
      substituidoPorArtId: i.substituidoPorArtId, situacao: s.situacao, dias: s.dias,
    };
  });
  const alvos = alvosDaArt({ ...a, itens: a.itens }).map((x) => situacaoDoTermino(x.termino, false, diasAviso, agora));
  const pior = alvos.length
    ? alvos.sort((x, y) => ORDEM_URGENCIA.indexOf(x.situacao) - ORDEM_URGENCIA.indexOf(y.situacao) || (x.dias ?? 1e9) - (y.dias ?? 1e9))[0]
    : situacaoDoTermino(a.termino, encerrada || a.tipo === "MULTIPLA", diasAviso, agora);
  return {
    id: a.id, clienteId: a.clienteId, clienteNome: a.cliente.nome, numero: a.numero, tipo: a.tipo, responsavelTecnicoId: a.responsavelTecnicoId,
    rtNome: a.responsavelTecnico?.nome ?? null, registroRt: a.registroRt, inicio: iso(a.inicio), termino: iso(a.termino),
    rtRegistroUf: a.responsavelTecnico?.registroUf ?? null, rtRnp: a.responsavelTecnico?.rnp ?? null,
    valor: a.valor != null ? Number(a.valor) : null, observacao: a.observacao, arquivoNome: a.arquivoNome, encerrada,
    substituidaPor: a.substituidaPor, situacao: pior.situacao, dias: pior.dias, itens,
  };
}

/** As ARTs da empresa (de um cliente, se pedir), as abertas primeiro e as mais urgentes antes */
export async function listarArts(empresaId: string, filtro: { clienteId?: string | null; encerradas?: boolean } = {}, agora = new Date()): Promise<ArtTela[]> {
  const cfg = await configArt(empresaId);
  const linhas = await prisma.art.findMany({
    where: { empresaId, ...(filtro.clienteId ? { clienteId: filtro.clienteId } : {}), ...(filtro.encerradas ? {} : { encerradaEm: null }) },
    select: SELECT_ART, orderBy: [{ termino: { sort: "asc", nulls: "last" } }, { numero: "asc" }],
  });
  return linhas.map((a) => artParaTela(a, cfg.avisoDias, agora))
    .sort((x, y) => ORDEM_URGENCIA.indexOf(x.situacao) - ORDEM_URGENCIA.indexOf(y.situacao) || (x.dias ?? 1e9) - (y.dias ?? 1e9));
}

export interface EnvioTela { id: string; etapa: string; canal: string; para: string | null; cc: string | null; ok: boolean; erro: string | null; itemId: string | null; criadoEm: string }
export interface ArtDetalhe extends ArtTela {
  envios: EnvioTela[];
  pmocs: { id: string; nome: string }[];
  orcamentos: { id: string; numero: string }[];
  anteriores: { id: string; numero: string; termino: string | null }[];
  /** Para incluir item: os contratos e locais do cliente */
  opcoes: { contratos: { id: string; numero: string }[]; unidades: { id: string; nome: string }[] };
}

export async function obterArt(empresaId: string, id: string, agora = new Date()): Promise<ArtDetalhe | null> {
  const a = await prisma.art.findFirst({
    where: { id, empresaId },
    select: {
      ...SELECT_ART,
      envios: { select: { id: true, etapa: true, canal: true, para: true, cc: true, ok: true, erro: true, artItemId: true, criadoEm: true }, orderBy: { criadoEm: "desc" } },
      pmocs: { select: { id: true, nome: true }, where: { ativo: true } },
      orcamentos: { select: { id: true, codigo: true }, orderBy: { criadoEm: "desc" } },
      anteriores: { select: { id: true, numero: true, termino: true } },
    },
  });
  if (!a) return null;
  const [cfg, contratos, unidades] = await Promise.all([
    configArt(empresaId),
    prisma.contrato.findMany({ where: { empresaId, clienteId: a.clienteId }, select: { id: true, numero: true }, orderBy: { numero: "asc" } }),
    prisma.unidade.findMany({ where: { empresaId, clienteId: a.clienteId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  return {
    ...artParaTela(a, cfg.avisoDias, agora),
    opcoes: { contratos, unidades },
    envios: a.envios.map((e) => ({ id: e.id, etapa: e.etapa, canal: e.canal, para: e.para, cc: e.cc, ok: e.ok, erro: e.erro, itemId: e.artItemId, criadoEm: e.criadoEm.toISOString() })),
    pmocs: a.pmocs, orcamentos: a.orcamentos.map((o) => ({ id: o.id, numero: o.codigo })),
    anteriores: a.anteriores.map((x) => ({ id: x.id, numero: x.numero, termino: iso(x.termino) })),
  };
}

/** Para o campo "ART" do contrato, do PMOC e do orçamento: as ARTs do cliente (as abertas; a já escolhida, mesmo encerrada) */
export async function artsParaEscolher(empresaId: string, clienteId: string, incluirId?: string | null, agora = new Date()) {
  const cfg = await configArt(empresaId);
  const linhas = await prisma.art.findMany({
    where: { empresaId, clienteId, OR: [{ encerradaEm: null }, ...(incluirId ? [{ id: incluirId }] : [])] },
    select: SELECT_ART, orderBy: [{ termino: { sort: "desc", nulls: "last" } }],
  });
  return linhas.map((a) => {
    const t = artParaTela(a, cfg.avisoDias, agora);
    return { id: t.id, numero: t.numero, tipo: t.tipo, termino: t.termino, situacao: t.situacao, dias: t.dias, rtNome: t.rtNome, encerrada: t.encerrada };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Escrita

async function conferirRefs(tx: Tx, empresaId: string, d: { clienteId: string; responsavelTecnicoId?: string | null }) {
  const cli = await tx.cliente.findFirst({ where: { id: d.clienteId, empresaId }, select: { id: true } });
  if (!cli) throw new ErroArt("Cliente não encontrado. Atualize a página.", 404, { clienteId: "Cliente não encontrado. Atualize a página." });
  if (d.responsavelTecnicoId) {
    const rt = await tx.tecnico.findFirst({ where: { id: d.responsavelTecnicoId, empresaId }, select: { id: true } });
    if (!rt) throw new ErroArt("Responsável técnico não encontrado. Atualize a página.", 404, { responsavelTecnicoId: "Responsável técnico não encontrado. Atualize a página." });
  }
}

async function numeroLivre(tx: Tx, empresaId: string, numero: string, menosId?: string) {
  const outra = await tx.art.findFirst({ where: { empresaId, numero, ...(menosId ? { NOT: { id: menosId } } : {}) }, select: { id: true, cliente: { select: { nome: true } } } });
  if (outra) throw new ErroArt(`A ART ${numero} já está cadastrada (${outra.cliente.nome}).`, 409, { numero: "Este número já está cadastrado." });
}

const dadosArt = (d: ArtInput) => ({
  clienteId: d.clienteId, numero: d.numero, tipo: d.tipo, responsavelTecnicoId: d.responsavelTecnicoId, registroRt: d.registroRt,
  inicio: data(d.inicio), termino: data(d.termino), valor: d.valor, observacao: d.observacao,
});

async function camposArquivo(empresaId: string, arquivo: ArquivoValidado | null | undefined) {
  if (!arquivo) return { g: null, campos: {} };
  const g = await guardar(empresaId, "art", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  return { g: g.ok ? g : null, campos: { arquivoNome: arquivo.nome.slice(0, 200), arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho, ...camposDoArquivo(g, arquivo.conteudo) } };
}

export async function criarArt(empresaId: string, usuarioId: string | null, d: ArtInput, arquivo?: ArquivoValidado | null): Promise<{ id: string }> {
  await conferirRefs(prisma, empresaId, d);
  await numeroLivre(prisma, empresaId, d.numero);
  const { g, campos } = await camposArquivo(empresaId, arquivo);
  return criarComArquivo([g], () => prisma.art.create({ data: { empresaId, criadoPorId: usuarioId, ...dadosArt(d), ...campos }, select: { id: true } }));
}

export async function editarArt(empresaId: string, id: string, d: ArtInput, arquivo?: ArquivoValidado | null): Promise<void> {
  const atual = await prisma.art.findFirst({ where: { id, empresaId }, select: { clienteId: true, _count: { select: { pmocs: true, orcamentos: true, itens: true } } } });
  if (!atual) throw new ErroArt("ART não encontrada. Atualize a página.", 404);
  if (atual.clienteId !== d.clienteId && (atual._count.pmocs || atual._count.orcamentos || atual._count.itens)) {
    throw new ErroArt("A ART já está ligada a contratos, locais, PMOC ou orçamentos deste cliente: o cliente não muda. Cadastre outra ART.", 409, { clienteId: "ART em uso: o cliente não muda. Cadastre outra ART." });
  }
  await conferirRefs(prisma, empresaId, d);
  await numeroLivre(prisma, empresaId, d.numero, id);
  const { g, campos } = await camposArquivo(empresaId, arquivo);
  await criarComArquivo([g], () => prisma.art.update({ where: { id }, data: { ...dadosArt(d), ...campos } }));
  await espelhar(prisma, empresaId, id);
}

/** Encerra a ART à mão (não vale mais; continua no histórico). Os vínculos ficam como estão. */
export async function encerrarArt(empresaId: string, id: string): Promise<void> {
  const r = await prisma.art.updateMany({ where: { id, empresaId, encerradaEm: null }, data: { encerradaEm: new Date() } });
  if (!r.count && !(await prisma.art.findFirst({ where: { id, empresaId }, select: { id: true } }))) throw new ErroArt("ART não encontrada. Atualize a página.", 404);
}

export const MSG_ART_RENOVADA_NAO_REABRE = "ART renovada não volta: a que vale é a renovação.";

/** Desfaz o "Encerrar ART" feito à mão. A renovada (substituída por outra) não volta. */
export async function reabrirArt(empresaId: string, id: string): Promise<void> {
  const r = await prisma.art.updateMany({ where: { id, empresaId, encerradaEm: { not: null }, substituidaPorId: null }, data: { encerradaEm: null } });
  if (r.count) return;
  const a = await prisma.art.findFirst({ where: { id, empresaId }, select: { substituidaPorId: true } });
  if (!a) throw new ErroArt("ART não encontrada. Atualize a página.", 404);
  if (a.substituidaPorId) throw new ErroArt(MSG_ART_RENOVADA_NAO_REABRE, 409);
}

/** Exclui só a ART que ninguém usa (sem contrato, local, PMOC, orçamento ou renovação). A usada, encerra-se. */
export async function excluirArt(empresaId: string, id: string, usuarioId?: string | null): Promise<void> {
  const a = await prisma.art.findFirst({ where: { id, empresaId }, select: { numero: true, cliente: { select: { nome: true } }, substituidaPorId: true, _count: { select: { pmocs: true, orcamentos: true, itens: true, anteriores: true, envios: true } } } });
  if (!a) throw new ErroArt("ART não encontrada. Atualize a página.", 404);
  const c = a._count;
  if (c.pmocs || c.orcamentos || c.itens || c.anteriores || c.envios || a.substituidaPorId) {
    throw new ErroArt("Esta ART já está em uso (contrato, local, PMOC, orçamento ou histórico). Use \"Encerrar\".", 409);
  }
  await prisma.art.delete({ where: { id } });
  await registrarTrilha({ empresaId, usuarioId, grupo: "CLIENTE", acao: "Excluiu a ART", nome: a.numero, mudancas: [`Cliente: ${a.cliente.nome}`] });
}

async function conferirItem(tx: Tx, empresaId: string, clienteId: string, d: ItemArtInput) {
  if (d.contratoId && !(await tx.contrato.findFirst({ where: { id: d.contratoId, empresaId, clienteId }, select: { id: true } }))) {
    throw new ErroArt("Contrato não encontrado neste cliente. Atualize a página.", 404, { contratoId: "Contrato não encontrado neste cliente. Atualize a página." });
  }
  if (d.unidadeId && !(await tx.unidade.findFirst({ where: { id: d.unidadeId, empresaId, clienteId }, select: { id: true } }))) {
    throw new ErroArt("Local não encontrado neste cliente. Atualize a página.", 404, { unidadeId: "Local não encontrado neste cliente. Atualize a página." });
  }
}

const dadosItem = (tipo: string, d: ItemArtInput) => ({
  contratoId: d.contratoId, unidadeId: d.unidadeId, contratante: d.contratante,
  // Na individual, a vigência é a da ART (o item é só o que ela cobre)
  inicio: tipo === "MULTIPLA" ? data(d.inicio) : null, termino: tipo === "MULTIPLA" ? data(d.termino) : null,
});

/** Inclui o item (local/contrato). Um contrato tem UMA ART aberta: incluir aqui encerra o item dele em outra ART. */
export async function incluirItem(empresaId: string, artId: string, d: ItemArtInput, arquivo?: ArquivoValidado | null): Promise<{ id: string }> {
  const art = await prisma.art.findFirst({ where: { id: artId, empresaId, encerradaEm: null }, select: { clienteId: true, tipo: true } });
  if (!art) throw new ErroArt("ART não encontrada (ou encerrada).", 404);
  await conferirItem(prisma, empresaId, art.clienteId, d);
  const { g, campos } = await camposArquivo(empresaId, art.tipo === "MULTIPLA" ? arquivo : null);
  const item = await criarComArquivo([g], () => prisma.$transaction(async (tx) => {
    if (d.contratoId) await tx.artItem.updateMany({ where: { empresaId, contratoId: d.contratoId, encerradoEm: null }, data: { encerradoEm: new Date() } });
    return tx.artItem.create({ data: { empresaId, artId, ...dadosItem(art.tipo, d), ...campos }, select: { id: true } });
  }));
  await espelhar(prisma, empresaId, artId);
  return item;
}

export async function editarItem(empresaId: string, artId: string, itemId: string, d: ItemArtInput, arquivo?: ArquivoValidado | null): Promise<void> {
  const item = await prisma.artItem.findFirst({ where: { id: itemId, artId, empresaId, encerradoEm: null }, select: { art: { select: { clienteId: true, tipo: true } } } });
  if (!item) throw new ErroArt("Item não encontrado. Atualize a página.", 404);
  await conferirItem(prisma, empresaId, item.art.clienteId, d);
  const { g, campos } = await camposArquivo(empresaId, item.art.tipo === "MULTIPLA" ? arquivo : null);
  await criarComArquivo([g], () => prisma.$transaction(async (tx) => {
    if (d.contratoId) await tx.artItem.updateMany({ where: { empresaId, contratoId: d.contratoId, encerradoEm: null, NOT: { id: itemId } }, data: { encerradoEm: new Date() } });
    await tx.artItem.update({ where: { id: itemId }, data: { ...dadosItem(item.art.tipo, d), ...campos } });
  }));
  await espelhar(prisma, empresaId, artId);
}

/** Tira o item da ART (fica no histórico como encerrado) */
export async function tirarItem(empresaId: string, artId: string, itemId: string): Promise<void> {
  const item = await prisma.artItem.findFirst({ where: { id: itemId, artId, empresaId, encerradoEm: null }, select: { contratoId: true } });
  if (!item) throw new ErroArt("Item não encontrado. Atualize a página.", 404);
  await prisma.artItem.update({ where: { id: itemId }, data: { encerradoEm: new Date() } });
  if (item.contratoId) await espelharContrato(prisma, empresaId, item.contratoId);
}

/** O arquivo da ART (ou do item da múltipla) */
export async function arquivoDaArt(empresaId: string, artId: string, itemId?: string | null): Promise<(LinhaArquivo & { nome: string; tamanho: number }) | null> {
  const sel = { conteudo: true, chaveArquivo: true, arquivoTipo: true, arquivoNome: true, arquivoTamanho: true } as const;
  const l = itemId
    ? await prisma.artItem.findFirst({ where: { id: itemId, artId, empresaId }, select: sel })
    : await prisma.art.findFirst({ where: { id: artId, empresaId }, select: sel });
  if (!l?.arquivoNome) return null;
  return { conteudo: l.conteudo, chaveArquivo: l.chaveArquivo, tipo: l.arquivoTipo, nome: l.arquivoNome, tamanho: l.arquivoTamanho ?? 0 };
}

/**
 * O arquivo da ART de um plano (PMOC): na múltipla, o do item aberto do contrato do plano, quando ele tem arquivo;
 * senão o da própria ART. null: a ART não tem arquivo (quem lê cai no anexo antigo do plano, se houver).
 */
export async function arquivoDaArtDoPlano(empresaId: string, artId: string, contratoId: string | null): Promise<(LinhaArquivo & { nome: string; tamanho: number }) | null> {
  const item = contratoId
    ? await prisma.artItem.findFirst({ where: { empresaId, artId, contratoId, encerradoEm: null, arquivoNome: { not: null } }, select: { id: true } })
    : null;
  return (item && (await arquivoDaArt(empresaId, artId, item.id))) || arquivoDaArt(empresaId, artId);
}

/** A ART do plano vencida ou perto de vencer (o prazo de Configurações); null: em dia, sem término ou encerrada */
export async function avisoDaArtDoPlano(empresaId: string, artId: string | null, contratoId: string | null, agora = new Date()): Promise<{ artId: string; numero: string; situacao: "VENCIDA" | "VENCENDO"; dias: number; termino: string } | null> {
  if (!artId) return null;
  const [a, cfg] = await Promise.all([
    prisma.art.findFirst({ where: { id: artId, empresaId }, select: { id: true, numero: true, tipo: true, termino: true, encerradaEm: true, itens: { where: { encerradoEm: null }, select: { contratoId: true, termino: true } } } }),
    configArt(empresaId),
  ]);
  if (!a) return null;
  // Na múltipla, vale o término da linha do contrato do plano
  const termino = (a.tipo === "MULTIPLA" && contratoId && a.itens.find((i) => i.contratoId === contratoId)?.termino) || a.termino;
  const s = situacaoDoTermino(termino, !!a.encerradaEm, cfg.avisoDias, agora);
  return termino && s.dias !== null && (s.situacao === "VENCIDA" || s.situacao === "VENCENDO") ? { artId: a.id, numero: a.numero, situacao: s.situacao, dias: s.dias, termino: termino.toISOString().slice(0, 10) } : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Vínculos e espelho

/** O contrato aponta para a ART pela linha (item). null tira o contrato da ART em que estava. */
export async function definirArtDoContrato(tx: Tx, empresaId: string, contratoId: string, clienteId: string, artId: string | null): Promise<void> {
  const aberto = await tx.artItem.findFirst({ where: { empresaId, contratoId, encerradoEm: null }, select: { id: true, artId: true } });
  if (aberto?.artId === artId) { await espelharContrato(tx, empresaId, contratoId); return; }
  if (artId) {
    const art = await tx.art.findFirst({ where: { id: artId, empresaId, clienteId }, select: { id: true } });
    if (!art) throw new ErroArt("ART não encontrada neste cliente. Atualize a página.", 404, { artId: "ART não encontrada neste cliente. Atualize a página." });
  }
  if (aberto) await tx.artItem.update({ where: { id: aberto.id }, data: { encerradoEm: new Date() } });
  if (artId) await tx.artItem.create({ data: { empresaId, artId, contratoId } });
  await espelharContrato(tx, empresaId, contratoId);
}

/** A ART do PMOC/orçamento: confere que é desta empresa e do cliente; devolve o número (o espelho) */
export async function artDoCliente(tx: Tx, empresaId: string, clienteId: string, artId: string | null | undefined): Promise<{ id: string; numero: string } | null> {
  if (!artId) return null;
  const a = await tx.art.findFirst({ where: { id: artId, empresaId, clienteId }, select: { id: true, numero: true } });
  if (!a) throw new ErroArt("ART não encontrada neste cliente. Atualize a página.", 404, { artId: "ART não encontrada neste cliente. Atualize a página." });
  return a;
}

/** O espelho no contrato: o número e o vencimento da ART (do item, na múltipla) que o cobre; sem ART aberta, mantém o que havia */
export async function espelharContrato(tx: Tx, empresaId: string, contratoId: string): Promise<void> {
  const item = await tx.artItem.findFirst({
    where: { empresaId, contratoId, encerradoEm: null }, orderBy: { criadoEm: "desc" },
    select: { termino: true, art: { select: { numero: true, termino: true, tipo: true } } },
  });
  if (!item) return;
  const termino = item.art.tipo === "MULTIPLA" ? (item.termino ?? item.art.termino) : item.art.termino;
  await tx.contrato.updateMany({ where: { id: contratoId, empresaId }, data: { artNumero: item.art.numero, artVencimento: termino } });
}

/** Leva o número/vencimento da ART para os espelhos (contratos dos itens, PMOCs e orçamentos ligados) */
export async function espelhar(tx: Tx, empresaId: string, artId: string): Promise<void> {
  const a = await tx.art.findFirst({ where: { id: artId, empresaId }, select: { numero: true, itens: { where: { encerradoEm: null, contratoId: { not: null } }, select: { contratoId: true } } } });
  if (!a) return;
  await tx.pmoc.updateMany({ where: { empresaId, artId }, data: { artNumero: a.numero } });
  await tx.orcamento.updateMany({ where: { empresaId, artId }, data: { artNumero: a.numero } });
  for (const i of a.itens) await espelharContrato(tx, empresaId, i.contratoId!);
}

// ---------------------------------------------------------------------------------------------------------------
// Pendências

export interface AvisoArt { artId: string; itemId: string | null; clienteNome: string; numero: string; dias: number }
export interface ContagemArts { artsVencendo: number; artsVencidas: number; artVencendo: AvisoArt | null; artVencida: AvisoArt | null }
export const SEM_ARTS: ContagemArts = { artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null };

/** Cada alvo (a ART individual, cada item da múltipla) vencendo nos dias de aviso da empresa, e vencido; o mais urgente de cada */
export async function contarAvisosArt(empresaId: string, agora = new Date()): Promise<ContagemArts> {
  const cfg = await configArt(empresaId);
  const arts = await prisma.art.findMany({
    where: { empresaId, encerradaEm: null },
    select: { id: true, tipo: true, numero: true, termino: true, encerradaEm: true, cliente: { select: { nome: true } }, itens: { where: { encerradoEm: null }, select: { id: true, termino: true, encerradoEm: true } } },
  });
  const r: ContagemArts = { ...SEM_ARTS };
  for (const a of arts) {
    for (const alvo of alvosDaArt(a)) {
      const s = situacaoDoTermino(alvo.termino, false, cfg.avisoDias, agora);
      const aviso = { artId: a.id, itemId: alvo.itemId, clienteNome: a.cliente.nome, numero: a.numero, dias: s.dias ?? 0 };
      if (s.situacao === "VENCENDO") { r.artsVencendo++; if (!r.artVencendo || aviso.dias < r.artVencendo.dias) r.artVencendo = aviso; }
      if (s.situacao === "VENCIDA") { r.artsVencidas++; if (!r.artVencida || aviso.dias > r.artVencida.dias) r.artVencida = aviso; }
    }
  }
  return r;
}

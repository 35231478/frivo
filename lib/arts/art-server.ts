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
import { alvosDaArt, arquivoNoPlano, clientesDaArt, itemQueCobre, resumoDosClientes, type AlvoDoPlano, DIAS_AVISO_PADRAO, DIAS_LEMBRETE_PADRAO, situacaoDoTermino, type ArtInput, type ItemArtInput, type SituacaoArt } from "@/lib/arts/art";
import { chaveDoAlvo, nomeDoItem, type AlvoSemUso, type AvisoSemUso } from "@/lib/arts/sem-uso";
import { artsSemUso } from "@/lib/arts/sem-uso-server";
import { numeroArt } from "@/lib/arts/rotulo";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

export class ErroArt extends Error {
  constructor(message: string, public status = 400, public campos?: Record<string, string>, public artAtual?: ArtAtualDoContrato) { super(message); }
}
/** O contrato que se inclui já está em outra ART aberta: a tela diz qual é e pergunta se move ou mantém */
export interface ArtAtualDoContrato { id: string; numero: string; contratoNumero: string }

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
// De quem é a ART

/**
 * As ARTs que servem ao cliente: as dele e as múltiplas com item dele. `abertos`: só com o item aberto (o que se oferece
 * para escolher); sem isso, a já escolhida continua valendo depois que o item saiu.
 */
export const ondeArtDoCliente = (clienteId: string | string[], op: { abertos?: boolean } = {}): Prisma.ArtWhereInput => {
  const cliente = Array.isArray(clienteId) ? { in: clienteId } : clienteId;
  return { OR: [{ clienteId: cliente }, { tipo: "MULTIPLA", itens: { some: { clienteId: cliente, ...(op.abertos ? { encerradoEm: null } : {}) } } }] };
};

/** O que `arquivoNoPlano` precisa ler da ART */
export const SELECT_ARQUIVO_DA_ART = {
  tipo: true, clienteId: true, arquivoNome: true,
  itens: { select: { id: true, clienteId: true, contratoId: true, unidadeId: true, arquivoNome: true, encerradoEm: true }, orderBy: { criadoEm: "desc" } },
} satisfies Prisma.ArtSelect;

// ---------------------------------------------------------------------------------------------------------------
// Leitura

const SELECT_ITEM = {
  clienteId: true, cliente: { select: { id: true, nome: true } },
  id: true, contratoId: true, unidadeId: true, contratante: true, inicio: true, termino: true, arquivoNome: true, encerradoEm: true, substituidoPorArtId: true,
  contrato: { select: { numero: true } }, unidade: { select: { nome: true } },
} satisfies Prisma.ArtItemSelect;

const SELECT_ART = {
  id: true, clienteId: true, numero: true, tipo: true, responsavelTecnicoId: true, registroRt: true, inicio: true, termino: true, valor: true,
  observacao: true, arquivoNome: true, arquivoTamanho: true, encerradaEm: true, substituidaPorId: true, criadoEm: true,
  cliente: { select: { id: true, nome: true } }, responsavelTecnico: { select: { nome: true, registroUf: true, rnp: true } },
  substituidaPor: { select: { id: true, numero: true } },
  itens: { select: SELECT_ITEM, orderBy: { criadoEm: "asc" } },
} satisfies Prisma.ArtSelect;
type LinhaArt = Prisma.ArtGetPayload<{ select: typeof SELECT_ART }>;

export interface ItemArtTela {
  id: string; clienteId: string; clienteNome: string; contratoId: string | null; contratoNumero: string | null; unidadeId: string | null; unidadeNome: string | null;
  contratante: string | null; inicio: string | null; termino: string | null; arquivoNome: string | null;
  encerrado: boolean; substituidoPorArtId: string | null; situacao: SituacaoArt; dias: number | null;
  /** Na múltipla: o item não cobre mais nenhum plano vigente (lib/arts/sem-uso) */
  semUso: boolean;
}
export interface ArtTela {
  id: string; clienteId: string; clienteNome: string;
  /** Os clientes cobertos: um na individual; na múltipla, os dos itens */
  clientes: { id: string; nome: string }[]; clientesResumo: string;
  numero: string; tipo: string; responsavelTecnicoId: string | null; rtNome: string | null;
  registroRt: string | null; inicio: string | null; termino: string | null; valor: number | null; observacao: string | null;
  /** A UF do registro e o RNP do responsável técnico da ART (o cadastro dele) */
  rtRegistroUf: string | null; rtRnp: string | null;
  arquivoNome: string | null; encerrada: boolean; substituidaPor: { id: string; numero: string } | null;
  /** A situação mais urgente entre os alvos (a ART individual, ou os itens da múltipla) */
  situacao: SituacaoArt; dias: number | null;
  /** Nada nela cobre plano vigente, e os avisos ainda por decidir (o mantido não volta) */
  semUso: boolean; avisosSemUso: AvisoSemUso[];
  itens: ItemArtTela[];
}

const ORDEM_URGENCIA: SituacaoArt[] = ["VENCIDA", "VENCENDO", "VIGENTE", "SEM_TERMINO", "ENCERRADA"];

export function artParaTela(a: LinhaArt, diasAviso: number, agora = new Date(), parados: ReadonlyMap<string, AlvoSemUso> = new Map()): ArtTela {
  const encerrada = !!a.encerradaEm;
  const itens: ItemArtTela[] = a.itens.map((i) => {
    const s = situacaoDoTermino(a.tipo === "MULTIPLA" ? (i.termino ?? a.termino) : a.termino, encerrada || !!i.encerradoEm, diasAviso, agora);
    return {
      id: i.id, clienteId: i.clienteId ?? a.clienteId, clienteNome: i.cliente?.nome ?? a.cliente.nome, contratoId: i.contratoId, contratoNumero: i.contrato?.numero ?? null, unidadeId: i.unidadeId, unidadeNome: i.unidade?.nome ?? null,
      contratante: i.contratante, inicio: iso(i.inicio), termino: iso(i.termino), arquivoNome: i.arquivoNome, encerrado: !!i.encerradoEm,
      substituidoPorArtId: i.substituidoPorArtId, situacao: s.situacao, dias: s.dias,
      semUso: parados.has(`item:${i.id}`),
    };
  });
  const todos = alvosDaArt({ ...a, itens: a.itens });
  const emUso = todos.filter((x) => !parados.has(chaveDoAlvo(x)));
  // O item sem uso não puxa a situação da ART: vale a dos que ainda cobrem alguma coisa
  const alvos = (emUso.length ? emUso : todos).map((x) => situacaoDoTermino(x.termino, false, diasAviso, agora));
  const pior = alvos.length
    ? alvos.sort((x, y) => ORDEM_URGENCIA.indexOf(x.situacao) - ORDEM_URGENCIA.indexOf(y.situacao) || (x.dias ?? 1e9) - (y.dias ?? 1e9))[0]
    // A múltipla recém-cadastrada, ainda sem item, mostra a própria vigência; com todos os itens encerrados, está encerrada
    : situacaoDoTermino(a.termino, encerrada || a.itens.length > 0, diasAviso, agora);
  const clientes = clientesDaArt(a);
  return {
    id: a.id, clienteId: a.clienteId, clienteNome: a.cliente.nome, clientes, clientesResumo: resumoDosClientes(clientes.map((c) => c.nome)), numero: a.numero, tipo: a.tipo, responsavelTecnicoId: a.responsavelTecnicoId,
    rtNome: a.responsavelTecnico?.nome ?? null, registroRt: a.registroRt, inicio: iso(a.inicio), termino: iso(a.termino),
    rtRegistroUf: a.responsavelTecnico?.registroUf ?? null, rtRnp: a.responsavelTecnico?.rnp ?? null,
    valor: a.valor != null ? Number(a.valor) : null, observacao: a.observacao, arquivoNome: a.arquivoNome, encerrada,
    substituidaPor: a.substituidaPor, situacao: pior.situacao, dias: pior.dias, itens,
    semUso: todos.length > 0 && !emUso.length,
    avisosSemUso: todos.filter((x) => parados.get(chaveDoAlvo(x))?.mantida === false).map((x) => {
      const i = itens.find((y) => y.id === x.itemId);
      return { artId: a.id, itemId: x.itemId, numero: a.numero, clienteNome: i?.clienteNome ?? a.cliente.nome, item: i ? nomeDoItem(i) : null };
    }),
  };
}

/** Na múltipla vista por um cliente, só os itens dele: a situação e o prazo são os dele, não os dos outros */
function soDoCliente(a: LinhaArt, clienteId: string): LinhaArt {
  if (a.tipo !== "MULTIPLA") return a;
  const itens = a.itens.filter((i) => (i.clienteId ?? a.clienteId) === clienteId);
  const abertos = itens.filter((i) => !i.encerradoEm);
  return { ...a, itens, termino: abertos.length ? menorTermino(abertos.map((i) => i.termino ?? a.termino)) : a.termino };
}
const menorTermino = (ts: (Date | null)[]) => ts.reduce<Date | null>((m, t) => (!t ? m : !m || t < m ? t : m), null);

/** As ARTs da empresa (de um cliente, se pedir: as dele e as múltiplas com item dele), as abertas primeiro e as mais urgentes antes */
export async function listarArts(empresaId: string, filtro: { clienteId?: string | null; encerradas?: boolean } = {}, agora = new Date()): Promise<ArtTela[]> {
  const [cfg, parados] = await Promise.all([configArt(empresaId), artsSemUso(empresaId, agora)]);
  const linhas = await prisma.art.findMany({
    where: { empresaId, ...(filtro.clienteId ? ondeArtDoCliente(filtro.clienteId) : {}), ...(filtro.encerradas ? {} : { encerradaEm: null }) },
    select: SELECT_ART, orderBy: [{ termino: { sort: "asc", nulls: "last" } }, { numero: "asc" }],
  });
  // A sem uso não disputa o topo com as vencidas: fica depois das vigentes
  const ordem = (a: ArtTela) => ORDEM_URGENCIA.indexOf(a.semUso ? "SEM_TERMINO" : a.situacao);
  return linhas.map((a) => artParaTela(filtro.clienteId ? soDoCliente(a, filtro.clienteId) : a, cfg.avisoDias, agora, parados))
    .sort((x, y) => ordem(x) - ordem(y) || (x.dias ?? 1e9) - (y.dias ?? 1e9));
}

export interface EnvioTela { id: string; etapa: string; canal: string; para: string | null; cc: string | null; ok: boolean; erro: string | null; itemId: string | null; criadoEm: string }
export interface ArtDetalhe extends ArtTela {
  envios: EnvioTela[];
  pmocs: { id: string; nome: string }[];
  orcamentos: { id: string; numero: string }[];
  anteriores: { id: string; numero: string; termino: string | null }[];
  /** Para incluir item: os contratos e locais do cliente da ART e, na múltipla, os clientes da empresa */
  opcoes: OpcoesDoItem & { clientes: { id: string; nome: string }[] };
}
export interface OpcoesDoItem { contratos: { id: string; numero: string }[]; unidades: { id: string; nome: string }[] }

/** Os contratos e locais de um cliente, para o item da ART */
export async function opcoesDoItem(empresaId: string, clienteId: string): Promise<OpcoesDoItem> {
  const [contratos, unidades] = await Promise.all([
    prisma.contrato.findMany({ where: { empresaId, clienteId }, select: { id: true, numero: true }, orderBy: { numero: "asc" } }),
    prisma.unidade.findMany({ where: { empresaId, clienteId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  return { contratos, unidades };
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
  const [cfg, parados, opcoes, clientes] = await Promise.all([
    configArt(empresaId),
    artsSemUso(empresaId, agora),
    opcoesDoItem(empresaId, a.clienteId),
    a.tipo === "MULTIPLA" ? prisma.cliente.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }) : [],
  ]);
  return {
    ...artParaTela(a, cfg.avisoDias, agora, parados),
    opcoes: { ...opcoes, clientes },
    envios: a.envios.map((e) => ({ id: e.id, etapa: e.etapa, canal: e.canal, para: e.para, cc: e.cc, ok: e.ok, erro: e.erro, itemId: e.artItemId, criadoEm: e.criadoEm.toISOString() })),
    pmocs: a.pmocs, orcamentos: a.orcamentos.map((o) => ({ id: o.id, numero: o.codigo })),
    anteriores: a.anteriores.map((x) => ({ id: x.id, numero: x.numero, termino: iso(x.termino) })),
  };
}

/** Para o campo "ART" do contrato, do PMOC e do orçamento: as ARTs que servem ao cliente (as abertas; a já escolhida, mesmo encerrada) */
export async function artsParaEscolher(empresaId: string, clienteId: string, incluirId?: string | null, agora = new Date()) {
  const cfg = await configArt(empresaId);
  const linhas = await prisma.art.findMany({
    where: { empresaId, OR: [{ encerradaEm: null, ...ondeArtDoCliente(clienteId, { abertos: true }) }, ...(incluirId ? [{ id: incluirId, ...ondeArtDoCliente(clienteId) }] : [])] },
    select: SELECT_ART, orderBy: [{ termino: { sort: "desc", nulls: "last" } }],
  });
  return linhas.map((a) => {
    const t = artParaTela(soDoCliente(a, clienteId), cfg.avisoDias, agora);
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
  const outra = await tx.art.findFirst({ where: { empresaId, numero, ...(menosId ? { NOT: { id: menosId } } : {}) }, select: { id: true, tipo: true, cliente: { select: { nome: true } } } });
  if (outra) {
    const incluir = outra.tipo === "MULTIPLA" ? " Para cobrir outro cliente, inclua um item nela." : "";
    throw new ErroArt(`A ART ${numero} já está cadastrada (${outra.cliente.nome}).${incluir}`, 409, { numero: "Este número já está cadastrado." });
  }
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
  if (d.tipo !== "MULTIPLA" && (await prisma.artItem.count({ where: { empresaId, artId: id, encerradoEm: null, clienteId: { not: null }, NOT: { clienteId: d.clienteId } } }))) {
    throw new ErroArt(MSG_ITENS_DE_OUTROS_CLIENTES, 409, { tipo: MSG_ITENS_DE_OUTROS_CLIENTES });
  }
  await conferirRefs(prisma, empresaId, d);
  await numeroLivre(prisma, empresaId, d.numero, id);
  const { g, campos } = await camposArquivo(empresaId, arquivo);
  await criarComArquivo([g], () => prisma.art.update({ where: { id }, data: { ...dadosArt(d), ...campos } }));
  await espelhar(prisma, empresaId, id);
}

export const MSG_ITENS_DE_OUTROS_CLIENTES = "A ART tem itens de outros clientes: continua Múltipla.";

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

/** "Manter" no aviso da ART (ou do item da múltipla) que não cobre mais nenhum plano vigente: o aviso não volta. */
export async function manterSemUso(empresaId: string, id: string, itemId?: string | null): Promise<void> {
  const marca = { data: { manterSemUsoEm: new Date() } };
  const r = itemId ? await prisma.artItem.updateMany({ where: { id: itemId, artId: id, empresaId }, ...marca }) : await prisma.art.updateMany({ where: { id, empresaId }, ...marca });
  if (!r.count) throw new ErroArt(itemId ? "Item não encontrado. Atualize a página." : "ART não encontrada. Atualize a página.", 404);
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

/** O cliente do item: na múltipla, o escolhido (vazio = o da ART); na individual, sempre o da ART */
const clienteDoItem = (art: { tipo: string; clienteId: string }, d: ItemArtInput) => (art.tipo === "MULTIPLA" && d.clienteId) || art.clienteId;

async function conferirItem(tx: Tx, empresaId: string, art: { tipo: string; clienteId: string }, d: ItemArtInput) {
  const clienteId = clienteDoItem(art, d);
  if (clienteId !== art.clienteId && !(await tx.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { id: true } }))) {
    throw new ErroArt("Cliente não encontrado. Atualize a página.", 404, { clienteId: "Cliente não encontrado. Atualize a página." });
  }
  if (d.contratoId && !(await tx.contrato.findFirst({ where: { id: d.contratoId, empresaId, clienteId }, select: { id: true } }))) {
    throw new ErroArt("Contrato não encontrado neste cliente. Atualize a página.", 404, { contratoId: "Contrato não encontrado neste cliente. Atualize a página." });
  }
  if (d.unidadeId && !(await tx.unidade.findFirst({ where: { id: d.unidadeId, empresaId, clienteId }, select: { id: true } }))) {
    throw new ErroArt("Local não encontrado neste cliente. Atualize a página.", 404, { unidadeId: "Local não encontrado neste cliente. Atualize a página." });
  }
}

const dadosItem = (art: { tipo: string; clienteId: string }, d: ItemArtInput) => ({
  clienteId: clienteDoItem(art, d), contratoId: d.contratoId, unidadeId: d.unidadeId, contratante: d.contratante,
  // Na individual, a vigência é a da ART (o item é só o que ela cobre)
  inicio: art.tipo === "MULTIPLA" ? data(d.inicio) : null, termino: art.tipo === "MULTIPLA" ? data(d.termino) : null,
});

/**
 * Um contrato tem UMA ART aberta. Estando em outra, só sai dela com a escolha de quem edita: `moverDe` é a ART que a
 * tela mostrou. Se nesse meio-tempo ele foi para uma terceira, a pergunta volta com o número certo.
 */
async function conferirArtAtual(tx: Tx, empresaId: string, artId: string, contratoId: string | null, moverDe?: string | null) {
  if (!contratoId) return;
  const l = await tx.artItem.findFirst({
    where: { empresaId, contratoId, encerradoEm: null, artId: { not: artId }, art: { encerradaEm: null } }, orderBy: { criadoEm: "desc" },
    select: { art: { select: { id: true, numero: true } }, contrato: { select: { numero: true } } },
  });
  if (!l || l.art.id === moverDe) return;
  const contratoNumero = l.contrato?.numero ?? "";
  throw new ErroArt(`O contrato ${contratoNumero} já está na ART ${l.art.numero}.`, 409, undefined, { ...l.art, contratoNumero });
}

/** Inclui o item (local/contrato). Um contrato tem UMA ART aberta: o que está em outra só vem com `moverDe`. */
export async function incluirItem(empresaId: string, artId: string, d: ItemArtInput, arquivo?: ArquivoValidado | null, moverDe?: string | null): Promise<{ id: string }> {
  const art = await prisma.art.findFirst({ where: { id: artId, empresaId, encerradaEm: null }, select: { clienteId: true, tipo: true } });
  if (!art) throw new ErroArt("ART não encontrada (ou encerrada).", 404);
  await conferirItem(prisma, empresaId, art, d);
  await conferirArtAtual(prisma, empresaId, artId, d.contratoId, moverDe);
  const { g, campos } = await camposArquivo(empresaId, art.tipo === "MULTIPLA" ? arquivo : null);
  const item = await criarComArquivo([g], () => prisma.$transaction(async (tx) => {
    if (d.contratoId) await tx.artItem.updateMany({ where: { empresaId, contratoId: d.contratoId, encerradoEm: null }, data: { encerradoEm: new Date() } });
    return tx.artItem.create({ data: { empresaId, artId, ...dadosItem(art, d), ...campos }, select: { id: true } });
  }));
  await espelhar(prisma, empresaId, artId);
  return item;
}

export async function editarItem(empresaId: string, artId: string, itemId: string, d: ItemArtInput, arquivo?: ArquivoValidado | null, moverDe?: string | null): Promise<void> {
  const item = await prisma.artItem.findFirst({ where: { id: itemId, artId, empresaId, encerradoEm: null }, select: { art: { select: { clienteId: true, tipo: true } } } });
  if (!item) throw new ErroArt("Item não encontrado. Atualize a página.", 404);
  await conferirItem(prisma, empresaId, item.art, d);
  await conferirArtAtual(prisma, empresaId, artId, d.contratoId, moverDe);
  const { g, campos } = await camposArquivo(empresaId, item.art.tipo === "MULTIPLA" ? arquivo : null);
  await criarComArquivo([g], () => prisma.$transaction(async (tx) => {
    if (d.contratoId) await tx.artItem.updateMany({ where: { empresaId, contratoId: d.contratoId, encerradoEm: null, NOT: { id: itemId } }, data: { encerradoEm: new Date() } });
    await tx.artItem.update({ where: { id: itemId }, data: { ...dadosItem(item.art, d), ...campos } });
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

/** Desfaz o "Encerrar" do item. O renovado não volta, nem o de contrato que já está em outra ART. */
export async function reabrirItem(empresaId: string, artId: string, itemId: string): Promise<void> {
  const item = await prisma.artItem.findFirst({ where: { id: itemId, artId, empresaId }, select: { contratoId: true, encerradoEm: true, substituidoPorArtId: true, art: { select: { encerradaEm: true } } } });
  if (!item) throw new ErroArt("Item não encontrado. Atualize a página.", 404);
  if (!item.encerradoEm) return;
  if (item.substituidoPorArtId) throw new ErroArt(MSG_ART_RENOVADA_NAO_REABRE, 409);
  if (item.art.encerradaEm) throw new ErroArt("Reabra a ART antes de reabrir o item.", 409);
  await prisma.$transaction(async (tx) => {
    const outra = item.contratoId ? await tx.artItem.findFirst({ where: { empresaId, contratoId: item.contratoId, encerradoEm: null }, select: { art: { select: { numero: true } } } }) : null;
    if (outra) throw new ErroArt(`O contrato deste item já está na ART ${numeroArt(outra.art.numero)}. O item continua encerrado.`, 409);
    await tx.artItem.update({ where: { id: itemId }, data: { encerradoEm: null } });
  });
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

/** O arquivo da ART de um plano (PMOC), pela regra de `arquivoNoPlano`. null: quem lê cai no anexo antigo do plano, se houver */
export async function arquivoDaArtDoPlano(empresaId: string, artId: string, plano: AlvoDoPlano): Promise<(LinhaArquivo & { nome: string; tamanho: number }) | null> {
  const art = await prisma.art.findFirst({ where: { id: artId, empresaId }, select: SELECT_ARQUIVO_DA_ART });
  const de = art && arquivoNoPlano(art, plano);
  return de ? arquivoDaArt(empresaId, artId, de.itemId) : null;
}

/** A ART do plano vencida ou perto de vencer (o prazo de Configurações); null: em dia, sem término ou encerrada */
export async function avisoDaArtDoPlano(empresaId: string, artId: string | null, plano: AlvoDoPlano, agora = new Date()): Promise<{ artId: string; numero: string; situacao: "VENCIDA" | "VENCENDO"; dias: number; termino: string } | null> {
  if (!artId) return null;
  const [a, cfg] = await Promise.all([
    prisma.art.findFirst({ where: { id: artId, empresaId }, select: { id: true, clienteId: true, numero: true, tipo: true, termino: true, encerradaEm: true, itens: { where: { encerradoEm: null }, select: { id: true, clienteId: true, contratoId: true, unidadeId: true, termino: true } } } }),
    configArt(empresaId),
  ]);
  if (!a) return null;
  // Na múltipla, vale o término do item que cobre o plano
  const item = a.tipo === "MULTIPLA" ? itemQueCobre(a, plano) : null;
  const termino = item?.termino || a.termino;
  const s = situacaoDoTermino(termino, !!a.encerradaEm, cfg.avisoDias, agora);
  // A ART sem uso não avisa vencimento (o plano dela já terminou ou tem outra)
  if ((s.situacao === "VENCIDA" || s.situacao === "VENCENDO") && (await artsSemUso(empresaId, agora)).has(chaveDoAlvo({ artId: a.id, itemId: item?.id ?? null }))) return null;
  return termino && s.dias !== null && (s.situacao === "VENCIDA" || s.situacao === "VENCENDO") ? { artId: a.id, numero: a.numero, situacao: s.situacao, dias: s.dias, termino: termino.toISOString().slice(0, 10) } : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Vínculos e espelho

/** O contrato aponta para a ART pela linha (item). null tira o contrato da ART em que estava. */
export async function definirArtDoContrato(tx: Tx, empresaId: string, contratoId: string, clienteId: string, artId: string | null): Promise<void> {
  const aberto = await tx.artItem.findFirst({ where: { empresaId, contratoId, encerradoEm: null }, select: { id: true, artId: true } });
  if (aberto && aberto.artId === artId) {
    // O contrato mudou de cliente dentro da mesma múltipla: o item acompanha
    await tx.artItem.updateMany({ where: { id: aberto.id, clienteId: { not: null }, NOT: { clienteId } }, data: { clienteId } });
    await espelharContrato(tx, empresaId, contratoId);
    return;
  }
  if (artId) {
    const art = await tx.art.findFirst({ where: { id: artId, empresaId, ...ondeArtDoCliente(clienteId) }, select: { id: true } });
    if (!art) throw new ErroArt("ART não encontrada neste cliente. Atualize a página.", 404, { artId: "ART não encontrada neste cliente. Atualize a página." });
  }
  if (aberto) await tx.artItem.update({ where: { id: aberto.id }, data: { encerradoEm: new Date() } });
  if (artId) {
    // A múltipla já cobre o cliente (ou o local) deste contrato: o item do contrato nasce com a mesma vigência
    const c = await tx.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { unidades: { select: { unidadeId: true } } } });
    const art = await tx.art.findFirst({ where: { id: artId, empresaId, tipo: "MULTIPLA" }, select: { clienteId: true, itens: { where: { encerradoEm: null }, select: { clienteId: true, contratoId: true, unidadeId: true, inicio: true, termino: true } } } });
    const cobre = art && itemQueCobre(art, { clienteId, contratoId, unidadeId: c?.unidades.length === 1 ? c.unidades[0].unidadeId : null });
    await tx.artItem.create({ data: { empresaId, artId, clienteId, contratoId, inicio: cobre?.inicio ?? null, termino: cobre?.termino ?? null } });
  }
  await espelharContrato(tx, empresaId, contratoId);
}

/** A ART do PMOC/orçamento: confere que é desta empresa e do cliente; devolve o número (o espelho) */
export async function artDoCliente(tx: Tx, empresaId: string, clienteId: string, artId: string | null | undefined): Promise<{ id: string; numero: string } | null> {
  if (!artId) return null;
  const a = await tx.art.findFirst({ where: { id: artId, empresaId, ...ondeArtDoCliente(clienteId) }, select: { id: true, numero: true } });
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
export interface ContagemArts {
  artsVencendo: number; artsVencidas: number; artVencendo: AvisoArt | null; artVencida: AvisoArt | null;
  /** As que não cobrem mais nenhum plano vigente e ainda esperam Encerrar ou Manter */
  artsSemUso: number; artSemUso: Omit<AvisoArt, "dias"> | null;
}
export const SEM_ARTS: ContagemArts = { artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null };

/** Cada alvo (a ART individual, cada item da múltipla) vencendo nos dias de aviso da empresa, e vencido; o mais urgente de cada. O sem uso não vence: tem o próprio aviso */
export async function contarAvisosArt(empresaId: string, agora = new Date()): Promise<ContagemArts> {
  const [cfg, parados] = await Promise.all([configArt(empresaId), artsSemUso(empresaId, agora)]);
  const arts = await prisma.art.findMany({
    where: { empresaId, encerradaEm: null },
    select: { id: true, tipo: true, numero: true, termino: true, encerradaEm: true, cliente: { select: { nome: true } }, itens: { where: { encerradoEm: null }, select: { id: true, termino: true, encerradoEm: true, cliente: { select: { nome: true } } } } },
  });
  const r: ContagemArts = { ...SEM_ARTS };
  for (const a of arts) {
    for (const alvo of alvosDaArt(a)) {
      const parado = parados.get(chaveDoAlvo(alvo));
      if (parado?.mantida) continue;
      const s = situacaoDoTermino(alvo.termino, false, cfg.avisoDias, agora);
      const doItem = a.itens.find((i) => i.id === alvo.itemId)?.cliente?.nome;
      const aviso = { artId: a.id, itemId: alvo.itemId, clienteNome: doItem ?? a.cliente.nome, numero: a.numero, dias: s.dias ?? 0 };
      if (parado) { r.artsSemUso++; const { dias: _, ...semDias } = aviso; r.artSemUso ??= semDias; continue; }
      if (s.situacao === "VENCENDO") { r.artsVencendo++; if (!r.artVencendo || aviso.dias < r.artVencendo.dias) r.artVencendo = aviso; }
      if (s.situacao === "VENCIDA") { r.artsVencidas++; if (!r.artVencida || aviso.dias > r.artVencida.dias) r.artVencida = aviso; }
    }
  }
  return r;
}

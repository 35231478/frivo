/**
 * ATENDIMENTO WHATSAPP — da conversa para a OS (banco). As regras estão em os.ts.
 *  - abrir a Solicitação (origem WHATSAPP, "Aguardando atendimento"), com a mídia escolhida como anexo da OS;
 *  - vincular a conversa a uma OS do cliente, anexar mídia nela, desvincular;
 *  - ligar o orçamento criado a partir da conversa (POST /api/orcamentos);
 *  - as conversas de uma OS (o cabeçalho da OS).
 * Tudo da empresa da sessão; a conversa precisa estar visível para a pessoa (podeVer) e as OS seguem o escopo
 * "Ver só os próprios".
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { comEscopo, type QuemVe } from "@/lib/escopo/proprios";
import { proximoNumeroOs } from "@/lib/os/abertura";
import { proximoNumero } from "@/lib/numeracao-server";
import { criarComArquivo, lerBytes, prepararAnexos } from "@/lib/arquivos/servidor";
import { dataUrlDe, extensaoDoTipo } from "@/lib/arquivos/chave";
import { semDerrubar, sincronizarOcorrenciasDaOs } from "@/lib/pmoc-ocorrencias-auto-server";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { podeVer, papelNoAtendimento, tituloDaConversa, type PapelAtendimento } from "./atendimento";
import { evento, urlMidia } from "./atendimento-server";
import { formatarTelefone } from "./telefone";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";
import { registrarOcorrencia } from "@/lib/ocorrencias/registrar-server";
import { ErroOcorrencias } from "@/lib/ocorrencias/servidor";
import { MAX_MIDIAS_NA_OS, MSG_SEM_CLIENTE, acoesDeOs, descricaoSugerida, midiaParaOs, nomeDoAnexo, textoEvento, type AcoesDeOs, type PermissoesOs } from "./os";

/** Quem pede (o que exigirAtendimento devolve) */
export interface ContextoOs {
  empresaId: string;
  papel: PapelAtendimento;
  os: PermissoesOs;
  escopo: { ordens: Prisma.OrdemServicoWhereInput; orcamentos: Prisma.OrcamentoWhereInput };
  nome: string;
}

type Falha = { ok: false; status: number; erro: string };
const falha = (status: number, erro: string): Falha => ({ ok: false, status, erro });

export interface VinculoTela {
  id: string;
  tipo: "os" | "orcamento";
  /** ABRIU | VINCULOU | CRIOU */
  como: string;
  alvoId: string;
  /** "OS 1045" / "ORC-0012" e, na Solicitação, o número do chamado */
  numero: string;
  chamado: string | null;
  status: string;
  descricao: string;
  /** Quando a conversa foi ligada */
  criadoEm: string;
  /** QA-54: a DATA PREVISTA da OS (`previsaoConclusao`, a agenda); no orçamento, vazio */
  prevista: string | null;
}

export interface PainelOs {
  acoes: AcoesDeOs;
  /** A34: pode "Registrar como reclamação" (Ocorrências) */
  reclamacao: boolean;
  /** Por que não dá para abrir (sem cliente), para a tela */
  motivo: string | null;
  vinculos: VinculoTela[];
}

const conversaDe = (empresaId: string, id: string) =>
  prisma.whatsappConversa.findFirst({
    where: { id, empresaId },
    select: {
      id: true, telefone: true, nomePerfil: true, atendenteId: true, situacao: true, clienteId: true, contatoClienteId: true, abertaEm: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
    },
  });
type Conversa = NonNullable<Awaited<ReturnType<typeof conversaDe>>>;
const titulo = (c: Pick<Conversa, "nomePerfil" | "telefone">) => tituloDaConversa({ nomePerfil: c.nomePerfil, telefoneFormatado: formatarTelefone(c.telefone) });

async function acoesPara(ctx: ContextoOs, c: Conversa) {
  return acoesDeOs(ctx.papel, ctx.os, { temCliente: !!c.clienteId, moduloOrcamentos: await temModulo(ctx.empresaId, "orcamentos") });
}

/** As OS e os orçamentos ligados à conversa (cada um só para quem vê aquele módulo, no escopo da pessoa) */
async function vinculosDa(ctx: ContextoOs, conversaId: string, acoes: AcoesDeOs): Promise<VinculoTela[]> {
  const [oss, orcs] = await Promise.all([
    acoes.verOs
      ? prisma.whatsappVinculo.findMany({
          where: { empresaId: ctx.empresaId, conversaId, ordemServicoId: { not: null }, ordemServico: ctx.escopo.ordens },
          select: { id: true, como: true, criadoEm: true, ordemServico: { select: { id: true, numero: true, chamadoNumero: true, status: true, descricao: true, previsaoConclusao: true } } },
        })
      : Promise.resolve([]),
    acoes.verOrcamentos
      ? prisma.whatsappVinculo.findMany({
          where: { empresaId: ctx.empresaId, conversaId, orcamentoId: { not: null }, orcamento: ctx.escopo.orcamentos },
          select: { id: true, como: true, criadoEm: true, orcamento: { select: { id: true, codigo: true, nome: true, status: true } } },
        })
      : Promise.resolve([]),
  ]);
  return [
    ...oss.filter((v) => v.ordemServico).map((v) => ({
      id: v.id, tipo: "os" as const, como: v.como, alvoId: v.ordemServico!.id, numero: v.ordemServico!.numero, chamado: v.ordemServico!.chamadoNumero,
      status: v.ordemServico!.status, descricao: v.ordemServico!.descricao.slice(0, 120), criadoEm: v.criadoEm.toISOString(),
      prevista: v.ordemServico!.previsaoConclusao?.toISOString() ?? null,
    })),
    ...orcs.filter((v) => v.orcamento).map((v) => ({
      id: v.id, tipo: "orcamento" as const, como: v.como, alvoId: v.orcamento!.id, numero: v.orcamento!.codigo, chamado: null,
      status: v.orcamento!.status, descricao: v.orcamento!.nome.slice(0, 120), criadoEm: v.criadoEm.toISOString(), prevista: null,
    })),
  ].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

/** A34: "Registrar como reclamação": quem atende, com o cliente vinculado e as Ocorrências ligadas na empresa */
async function podeReclamar(ctx: ContextoOs, c: Conversa): Promise<boolean> {
  return ctx.papel.atender && !!c.clienteId && (await ocorrenciasLigadas(ctx.empresaId));
}

export async function painelOs(ctx: ContextoOs, id: string): Promise<PainelOs | null> {
  const c = await conversaDe(ctx.empresaId, id);
  if (!c || !podeVer(ctx.papel, c)) return null;
  const acoes = await acoesPara(ctx, c);
  return { acoes, reclamacao: await podeReclamar(ctx, c), motivo: c.clienteId ? null : MSG_SEM_CLIENTE, vinculos: await vinculosDa(ctx, c.id, acoes) };
}

/**
 * A34 — "Registrar como reclamação": a conversa vira uma ocorrência do tipo Reclamação (origem WhatsApp), com o cliente
 * da conversa, para quem trata reclamações (Configurações › Ocorrências). A conversa ganha a linha do evento.
 */
export async function registrarReclamacao(
  ctx: ContextoOs, id: string, pedido: { descricao: string; unidadeId?: string | null; equipamentoId?: string | null }, agora: Date = new Date(),
): Promise<ResultadoOs> {
  const c = await conversaDe(ctx.empresaId, id);
  if (!c || !podeVer(ctx.papel, c)) return falha(404, "Conversa não encontrada. Atualize a página.");
  if (!c.clienteId) return falha(409, MSG_SEM_CLIENTE);
  if (!(await podeReclamar(ctx, c))) return falha(403, "Sem permissão para registrar reclamação (precisa atender, e as Pendências técnicas ligadas). Fale com o administrador.");
  const equipamentoId = pedido.equipamentoId && (await temModulo(ctx.empresaId, "equipamentos")) ? pedido.equipamentoId : null;
  try {
    await registrarOcorrencia({
      empresaId: ctx.empresaId, origem: "WHATSAPP", tipo: "RECLAMACAO", clienteId: c.clienteId, unidadeId: pedido.unidadeId ?? null, equipamentoId,
      descricao: pedido.descricao, usuarioId: ctx.papel.usuarioId, textoEvento: `Atendimento WhatsApp (${titulo(c)}): ${pedido.descricao.trim()}`,
    });
  } catch (e) {
    if (e instanceof ErroOcorrencias) return falha(e.status, e.message);
    throw e;
  }
  await evento(ctx.empresaId, c.id, ctx.papel.usuarioId, textoEvento.registrouReclamacao(ctx.nome), agora);
  const painel = await painelOs(ctx, id);
  return painel ? { ok: true, painel } : falha(404, "Conversa não encontrada. Atualize a página.");
}

/* ───────── o que os formulários precisam ───────── */

export interface MidiaTela { id: string; tipo: string; nome: string; mime: string; tamanho: number; enviadaEm: string; url: string; direcao: string }
export interface OpcoesOs {
  cliente: { id: string; nome: string } | null;
  unidades: { id: string; nome: string; endereco: string }[];
  equipamentos: { id: string; nome: string; unidadeId: string }[];
  /** OS do cliente que ainda não estão ligadas à conversa (para "Vincular a uma OS") */
  osDoCliente: { id: string; numero: string; chamado: string | null; status: string; descricao: string; prevista: string | null }[];
  midias: MidiaTela[];
  descricao: string;
}

const MIDIAS_NA_TELA = 40;
const OS_NA_ESCOLHA = 30;

export async function opcoesOs(ctx: ContextoOs, id: string): Promise<OpcoesOs | null> {
  const c = await conversaDe(ctx.empresaId, id);
  if (!c || !podeVer(ctx.papel, c)) return null;
  const clienteId = c.clienteId;
  const [unidades, equipamentos, osDoCliente, msgs] = await Promise.all([
    clienteId
      ? prisma.unidade.findMany({ where: { empresaId: ctx.empresaId, clienteId, ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }], select: { id: true, nome: true, logradouro: true, numero: true, bairro: true, cidade: true } })
      : Promise.resolve([]),
    clienteId && (await temModulo(ctx.empresaId, "equipamentos"))
      ? prisma.equipamento.findMany({
          where: { empresaId: ctx.empresaId, ativo: true, unidade: { clienteId } }, orderBy: { criadoEm: "asc" },
          select: { id: true, unidadeId: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } },
        })
      : Promise.resolve([]),
    clienteId && ctx.os.verOs
      ? prisma.ordemServico.findMany({
          where: comEscopo({ empresaId: ctx.empresaId, clienteId, status: { not: "CANCELADA" }, whatsappVinculos: { none: { conversaId: c.id } } } as Prisma.OrdemServicoWhereInput, ctx.escopo.ordens),
          orderBy: { criadoEm: "desc" }, take: OS_NA_ESCOLHA,
          select: { id: true, numero: true, chamadoNumero: true, status: true, descricao: true, previsaoConclusao: true },
        })
      : Promise.resolve([]),
    prisma.whatsappMensagem.findMany({
      where: { conversaId: c.id, empresaId: ctx.empresaId, direcao: { in: ["ENTRADA", "SAIDA"] } },
      orderBy: { enviadaEm: "desc" }, take: 300,
      select: { id: true, direcao: true, tipo: true, texto: true, enviadaEm: true, criadoEm: true, midiaSituacao: true, midiaMime: true, midiaNome: true, midiaTamanho: true },
    }),
  ]);
  return {
    cliente: c.cliente ? { id: c.cliente.id, nome: c.cliente.nomeFantasia?.trim() || c.cliente.nome } : null,
    unidades: unidades.map((u) => ({ id: u.id, nome: u.nome, endereco: [[u.logradouro, u.numero].filter(Boolean).join(", "), u.bairro, u.cidade].filter(Boolean).join(" — ") })),
    equipamentos: equipamentos.map((e) => ({ id: e.id, unidadeId: e.unidadeId, nome: nomeDoEquipamento(e) })),
    osDoCliente: osDoCliente.map((o) => ({
      id: o.id, numero: o.numero, chamado: o.chamadoNumero, status: o.status, descricao: o.descricao.slice(0, 120), prevista: o.previsaoConclusao?.toISOString() ?? null,
    })),
    midias: msgs.filter(midiaParaOs).slice(0, MIDIAS_NA_TELA).map((m) => ({
      id: m.id, tipo: m.tipo, direcao: m.direcao, mime: m.midiaMime ?? "", tamanho: m.midiaTamanho ?? 0, enviadaEm: m.enviadaEm.toISOString(), url: urlMidia(m.id),
      nome: nomeDoAnexo(m, extensaoDoTipo(m.midiaMime ?? "")),
    })),
    descricao: descricaoSugerida(msgs, c.abertaEm),
  };
}

/* ───────── a mídia que vira anexo ───────── */

type Arquivo = { nome: string; tipo: string; tamanho: number; conteudo: string };

/** Os arquivos escolhidos, lidos de onde estão (Blob ou banco). Recusa o que não é da conversa ou não pode ir à OS */
async function arquivosDaConversa(empresaId: string, conversaId: string, ids: string[]): Promise<Arquivo[] | Falha> {
  const unicos = [...new Set(ids)];
  if (unicos.length > MAX_MIDIAS_NA_OS) return falha(400, `No máximo ${MAX_MIDIAS_NA_OS} arquivos por vez.`);
  if (!unicos.length) return [];
  const msgs = await prisma.whatsappMensagem.findMany({
    where: { id: { in: unicos }, conversaId, empresaId },
    select: { id: true, tipo: true, enviadaEm: true, conteudo: true, chaveArquivo: true, midiaSituacao: true, midiaMime: true, midiaNome: true, midiaTamanho: true },
  });
  if (msgs.length !== unicos.length || !msgs.every(midiaParaOs)) return falha(400, "Arquivo da conversa inválido para a OS.");
  const saida: Arquivo[] = [];
  for (const id of unicos) {
    const m = msgs.find((x) => x.id === id)!;
    const mime = (m.midiaMime ?? "").split(";")[0].trim();
    const bytes = await lerBytes({ conteudo: m.conteudo, chaveArquivo: m.chaveArquivo, tipo: mime });
    if (!bytes) return falha(503, "Um dos arquivos está indisponível agora. Tente de novo em instantes.");
    saida.push({ nome: nomeDoAnexo(m, extensaoDoTipo(mime)), tipo: mime, tamanho: bytes.length, conteudo: dataUrlDe(mime, bytes) });
  }
  return saida;
}
const ehFalha = (x: unknown): x is Falha => !!x && typeof x === "object" && (x as Falha).ok === false;

/** As linhas de os_anexos (com o arquivo já no armazenamento, quando ligado) */
async function anexosPara(empresaId: string, arquivos: Arquivo[], criadoPorId: string) {
  const a = await prepararAnexos(empresaId, arquivos);
  return { guardados: a.guardados, linhas: a.linhas.map((l) => ({ ...l, criadoPorId, legenda: "Do WhatsApp" })) };
}

/* ───────── abrir a Solicitação ───────── */

export interface PedidoAbrir {
  descricao: string;
  unidadeId?: string | null;
  equipamentoId?: string | null;
  prioridade: "BAIXA" | "NORMAL" | "ALTA" | "URGENTE" | "CRITICO";
  midias: string[];
}

export type ResultadoOs = { ok: true; painel: PainelOs; os?: { id: string; numero: string; chamado: string | null } } | Falha;

export async function abrirOs(ctx: ContextoOs, id: string, pedido: PedidoAbrir, agora: Date = new Date()): Promise<ResultadoOs> {
  const c = await conversaDe(ctx.empresaId, id);
  if (!c || !podeVer(ctx.papel, c)) return falha(404, "Conversa não encontrada. Atualize a página.");
  const acoes = await acoesPara(ctx, c);
  if (!c.clienteId) return falha(409, MSG_SEM_CLIENTE);
  if (!acoes.abrir) return falha(403, "Sem permissão para abrir OS (precisa atender e criar OS). Fale com o administrador.");
  const empresaId = ctx.empresaId;

  // Endereço e equipamento: só do cliente da conversa (o equipamento, com o módulo ligado)
  let unidadeId = pedido.unidadeId || null;
  let equipamentoId = pedido.equipamentoId || null;
  if (equipamentoId && !(await temModulo(empresaId, "equipamentos"))) equipamentoId = null;
  if (unidadeId && !(await prisma.unidade.findFirst({ where: { id: unidadeId, empresaId, clienteId: c.clienteId, ativo: true }, select: { id: true } })))
    return falha(400, "Endereço não encontrado neste cliente. Atualize a página.");
  if (equipamentoId) {
    const e = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId, unidade: { clienteId: c.clienteId } }, select: { unidadeId: true } });
    if (!e) return falha(400, "Equipamento não encontrado neste cliente. Atualize a página.");
    if (unidadeId && e.unidadeId !== unidadeId) return falha(400, "O equipamento é de outro endereço do cliente.");
    unidadeId ??= e.unidadeId;
  }

  const arquivos = await arquivosDaConversa(empresaId, c.id, pedido.midias);
  if (ehFalha(arquivos)) return arquivos;
  const anexos = await anexosPara(empresaId, arquivos, ctx.papel.usuarioId);

  // Número da OS e do chamado pelo contador da empresa (sob trava, na mesma transação do INSERT), como o portal e o QR
  const os = await criarComArquivo(anexos.guardados, () => prisma.$transaction(async (tx) => {
    const numero = await proximoNumeroOs(tx, empresaId);
    const chamadoNumero = await proximoNumero(tx, empresaId, "chamado");
    const criada = await tx.ordemServico.create({
      data: {
        empresaId, numero, chamadoNumero,
        clienteId: c.clienteId!, unidadeId, equipamentoId,
        contatoOrigemId: c.contatoClienteId,
        criadoPorId: ctx.papel.usuarioId,
        status: "AGUARDANDO_ATENDIMENTO",
        origem: "WHATSAPP",
        // Chamado do cliente: o prazo do contrato conta daqui (os limites são fixados no aceite); relógio do servidor
        chamadoAbertoEm: new Date(),
        prioridade: pedido.prioridade,
        descricao: pedido.descricao,
        anexos: anexos.linhas.length ? { create: anexos.linhas } : undefined,
      },
      select: { id: true, numero: true, chamadoNumero: true },
    });
    await tx.whatsappVinculo.create({ data: { empresaId, conversaId: c.id, ordemServicoId: criada.id, como: "ABRIU", criadoPorId: ctx.papel.usuarioId, criadoEm: agora } });
    return criada;
  }));

  await prisma.osHistorico.create({
    data: { ordemServicoId: os.id, usuarioId: ctx.papel.usuarioId, acao: "Chamado aberto pelo WhatsApp", detalhes: `${os.chamadoNumero ?? os.numero} — ${titulo(c)}` },
  });
  // PMOC: o chamado de equipamento coberto por plano vigente vira ocorrência do plano (como o do QR Code)
  if (equipamentoId) await semDerrubar("chamado do WhatsApp", () => sincronizarOcorrenciasDaOs(os.id, empresaId, ctx.papel.usuarioId));
  await evento(empresaId, c.id, ctx.papel.usuarioId, textoEvento.abriu(ctx.nome, os.chamadoNumero ?? os.numero, arquivos.length), agora);
  return { ok: true, painel: (await painelOs(ctx, id))!, os: { id: os.id, numero: os.numero, chamado: os.chamadoNumero } };
}

/* ───────── vincular, anexar, desvincular ───────── */

export async function vincularOs(ctx: ContextoOs, id: string, pedido: { ordemServicoId: string; midias: string[] }, agora: Date = new Date()): Promise<ResultadoOs> {
  const c = await conversaDe(ctx.empresaId, id);
  if (!c || !podeVer(ctx.papel, c)) return falha(404, "Conversa não encontrada. Atualize a página.");
  const acoes = await acoesPara(ctx, c);
  if (!c.clienteId) return falha(409, MSG_SEM_CLIENTE);
  if (!acoes.vincular) return falha(403, "Sem permissão para vincular OS (precisa atender e ver OS). Fale com o administrador.");
  if (pedido.midias.length && !acoes.anexar) return falha(403, "Sem permissão para anexar arquivos na OS (precisa editar OS). Fale com o administrador.");
  const os = await prisma.ordemServico.findFirst({
    where: comEscopo({ id: pedido.ordemServicoId, empresaId: ctx.empresaId, clienteId: c.clienteId } as Prisma.OrdemServicoWhereInput, ctx.escopo.ordens),
    select: { id: true, numero: true },
  });
  if (!os) return falha(400, "OS não encontrada neste cliente. Atualize a página.");
  if (await prisma.whatsappVinculo.findFirst({ where: { conversaId: c.id, ordemServicoId: os.id }, select: { id: true } }))
    return falha(409, "Esta OS já está na conversa. Atualize a página.");
  const arquivos = await arquivosDaConversa(ctx.empresaId, c.id, pedido.midias);
  if (ehFalha(arquivos)) return arquivos;
  const anexos = await anexosPara(ctx.empresaId, arquivos, ctx.papel.usuarioId);
  await criarComArquivo(anexos.guardados, () => prisma.$transaction(async (tx) => {
    await tx.whatsappVinculo.create({ data: { empresaId: ctx.empresaId, conversaId: c.id, ordemServicoId: os.id, como: "VINCULOU", criadoPorId: ctx.papel.usuarioId, criadoEm: agora } });
    if (anexos.linhas.length) await tx.osAnexo.createMany({ data: anexos.linhas.map((l) => ({ ...l, ordemServicoId: os.id })) });
  }));
  await prisma.osHistorico.create({
    data: { ordemServicoId: os.id, usuarioId: ctx.papel.usuarioId, acao: "Conversa do WhatsApp vinculada", detalhes: titulo(c) + (arquivos.length ? ` (${arquivos.length} arquivo${arquivos.length === 1 ? "" : "s"} anexado${arquivos.length === 1 ? "" : "s"})` : "") },
  });
  await evento(ctx.empresaId, c.id, ctx.papel.usuarioId, textoEvento.vinculou(ctx.nome, os.numero, arquivos.length), agora);
  return { ok: true, painel: (await painelOs(ctx, id))! };
}

/** Anexar arquivos da conversa numa OS já vinculada a ela */
export async function anexarNaOs(ctx: ContextoOs, id: string, pedido: { vinculoId: string; midias: string[] }, agora: Date = new Date()): Promise<ResultadoOs> {
  const c = await conversaDe(ctx.empresaId, id);
  if (!c || !podeVer(ctx.papel, c)) return falha(404, "Conversa não encontrada. Atualize a página.");
  const acoes = await acoesPara(ctx, c);
  if (!acoes.anexar) return falha(403, "Sem permissão para anexar arquivos na OS (precisa editar OS). Fale com o administrador.");
  if (!pedido.midias.length) return falha(400, "Escolha ao menos um arquivo.");
  const v = await prisma.whatsappVinculo.findFirst({
    where: { id: pedido.vinculoId, conversaId: c.id, empresaId: ctx.empresaId, ordemServicoId: { not: null }, ordemServico: ctx.escopo.ordens },
    select: { ordemServico: { select: { id: true, numero: true } } },
  });
  if (!v?.ordemServico) return falha(404, "OS não vinculada a esta conversa.");
  const os = v.ordemServico;
  const arquivos = await arquivosDaConversa(ctx.empresaId, c.id, pedido.midias);
  if (ehFalha(arquivos)) return arquivos;
  const anexos = await anexosPara(ctx.empresaId, arquivos, ctx.papel.usuarioId);
  await criarComArquivo(anexos.guardados, () => prisma.osAnexo.createMany({ data: anexos.linhas.map((l) => ({ ...l, ordemServicoId: os.id })) }));
  await prisma.osHistorico.create({
    data: { ordemServicoId: os.id, usuarioId: ctx.papel.usuarioId, acao: "Arquivos do WhatsApp anexados", detalhes: `${arquivos.length} arquivo${arquivos.length === 1 ? "" : "s"} — ${titulo(c)}` },
  });
  await evento(ctx.empresaId, c.id, ctx.papel.usuarioId, textoEvento.anexou(ctx.nome, os.numero, arquivos.length), agora);
  return { ok: true, painel: (await painelOs(ctx, id))! };
}

/** Tira a ligação (a OS e o orçamento continuam como estão) */
export async function desvincular(ctx: ContextoOs, id: string, vinculoId: string, agora: Date = new Date()): Promise<ResultadoOs> {
  const c = await conversaDe(ctx.empresaId, id);
  if (!c || !podeVer(ctx.papel, c)) return falha(404, "Conversa não encontrada. Atualize a página.");
  const acoes = await acoesPara(ctx, c);
  const v = await prisma.whatsappVinculo.findFirst({
    where: { id: vinculoId, conversaId: c.id, empresaId: ctx.empresaId },
    select: { id: true, ordemServico: { select: { numero: true } }, orcamento: { select: { codigo: true } } },
  });
  if (!v) return falha(404, "Vínculo não encontrado. Atualize a página.");
  if (v.ordemServico ? !acoes.desvincularOs : !acoes.desvincularOrcamento) return falha(403, "Sem permissão para desvincular. Fale com o administrador.");
  const r = await prisma.whatsappVinculo.deleteMany({ where: { id: v.id } });
  if (r.count === 0) return falha(409, "Já foi desvinculado. Atualize a página.");
  const texto = v.ordemServico ? textoEvento.desvinculouOs(ctx.nome, v.ordemServico.numero) : textoEvento.desvinculouOrcamento(ctx.nome, v.orcamento?.codigo ?? "");
  await evento(ctx.empresaId, c.id, ctx.papel.usuarioId, texto, agora);
  return { ok: true, painel: (await painelOs(ctx, id))! };
}

/* ───────── o orçamento criado a partir da conversa ───────── */

type QuemCria = QuemVe & { id: string; name?: string | null };

/**
 * Depois de salvar o orçamento (POST /api/orcamentos com `conversaWhatsappId`): liga à conversa e deixa a linha nela.
 * Só com o módulo ligado, a conversa visível para quem atende e o MESMO cliente. Nunca derruba o orçamento: o que não
 * confere é ignorado (o orçamento fica salvo do mesmo jeito).
 */
export async function vincularOrcamentoCriado(u: QuemCria, empresaId: string, conversaId: string, orc: { id: string; codigo: string; clienteId: string }, agora: Date = new Date()): Promise<boolean> {
  try {
    if (!(await temModulo(empresaId, "whatsapp"))) return false;
    const papel = papelNoAtendimento({ id: u.id, permissoes: u.permissoes, role: u.role });
    const c = await conversaDe(empresaId, conversaId);
    if (!c || !papel.atender || !podeVer(papel, c) || c.clienteId !== orc.clienteId) return false;
    await prisma.whatsappVinculo.create({ data: { empresaId, conversaId: c.id, orcamentoId: orc.id, como: "CRIOU", criadoPorId: u.id, criadoEm: agora } });
    await evento(empresaId, c.id, u.id, textoEvento.criouOrcamento(u.name ?? "Alguém", orc.codigo), agora);
    return true;
  } catch (e) {
    console.error("[whatsapp] ligar o orçamento à conversa falhou", (e as Error)?.message);
    return false;
  }
}

/** A conversa que pediu o orçamento, para a tela de orçamento novo ("Do WhatsApp de Fulano"). null = não vale */
export async function conversaParaOrcamento(u: QuemVe & { id: string }, empresaId: string, conversaId: string): Promise<{ id: string; titulo: string; clienteId: string } | null> {
  if (!(await temModulo(empresaId, "whatsapp"))) return null;
  const papel = papelNoAtendimento({ id: u.id, permissoes: u.permissoes, role: u.role });
  const c = await conversaDe(empresaId, conversaId);
  if (!c || !c.clienteId || !papel.atender || !podeVer(papel, c)) return null;
  return { id: c.id, titulo: titulo(c), clienteId: c.clienteId };
}

/* ───────── a conversa na OS ───────── */

/** As conversas do WhatsApp ligadas à OS que a pessoa vê (o atalho no cabeçalho da OS) */
export async function conversasDaOs(u: QuemVe & { id: string }, empresaId: string, osId: string): Promise<{ id: string; titulo: string }[]> {
  if (!(await temModulo(empresaId, "whatsapp"))) return [];
  const papel = papelNoAtendimento({ id: u.id, permissoes: u.permissoes, role: u.role });
  if (!papel.atender && !papel.verTodas) return [];
  const vs = await prisma.whatsappVinculo.findMany({
    where: { empresaId, ordemServicoId: osId },
    orderBy: { criadoEm: "asc" },
    select: { conversa: { select: { id: true, telefone: true, nomePerfil: true, atendenteId: true, situacao: true } } },
  });
  return vs.filter((v) => podeVer(papel, v.conversa)).map((v) => ({ id: v.conversa.id, titulo: titulo(v.conversa) }));
}

/** As conversas do WhatsApp do cliente (a ficha do cliente) */
export async function conversasDoCliente(u: QuemVe & { id: string }, empresaId: string, clienteId: string) {
  if (!(await temModulo(empresaId, "whatsapp"))) return [];
  const papel = papelNoAtendimento({ id: u.id, permissoes: u.permissoes, role: u.role });
  if (!papel.atender && !papel.verTodas) return [];
  const cs = await prisma.whatsappConversa.findMany({
    where: { empresaId, clienteId }, orderBy: { ultimaMensagemEm: { sort: "desc", nulls: "last" } },
    select: { id: true, telefone: true, nomePerfil: true, atendenteId: true, situacao: true, ultimaMensagemEm: true, ultimaPrevia: true },
  });
  return cs.filter((c) => podeVer(papel, c)).map((c) => ({
    id: c.id, titulo: titulo(c), situacao: c.situacao, ultimaMensagemEm: c.ultimaMensagemEm?.toISOString() ?? null, previa: c.ultimaPrevia,
  }));
}

/**
 * FRIVO IA, FASE 3 (Entrega B) — a lista de materiais e serviços no servidor: ler dos documentos (resposta em formato
 * fixo), casar com o cadastro da empresa, guardar a lista no orçamento e preparar as linhas para o editor.
 *
 * Nada aqui altera o orçamento nem o cadastro: a lista fica em orcamento_ia_itens; o que entra no orçamento é o que a
 * pessoa salva no editor (e só então a linha vira "LEVADO"). Empresa e orçamento vêm da rota (que já conferiu sessão,
 * permissão, módulo e escopo); toda leitura é filtrada pelos dois. O produto ou serviço escolhido é sempre conferido
 * na empresa, ativo e disponível para o cliente do orçamento (os exclusivos da tabela de outro cliente não valem).
 */
import { SERVICO_VENDIDO } from "@/lib/servicos/tipo";
import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MODELO_IA, custoUsd, type Uso } from "@/lib/ia/assistente";
import { itemDisponivelParaCliente } from "@/lib/precos/catalogo-cliente";
import { quantidadeDaLinha } from "@/lib/orcamentos/calculo";
import { contextoDoOrcamento, type DocParaPergunta } from "@/lib/ia/orcamento/conversa";
import { ErroConversa, MSG_INDISPONIVEL, erroDaApi, type ClienteIAOrcamento } from "@/lib/ia/orcamento/conversa-server";
import { MIME_PDF } from "@/lib/ia/orcamento/documentos";
import { TIPO_DESLOCAMENTO, type LinhaDosDocumentos, type TipoLinha } from "@/lib/ia/orcamento/itens";
import { descricaoDeslocamento } from "@/lib/ia/orcamento/preco";
import { chaveDaLinha, chavesDaTabelaDoCliente, comPreco } from "@/lib/ia/orcamento/preco-server";
import { veCustoNaListaDaIa } from "@/lib/orcamentos/estoque-margem-server";
export type { LinhaDosDocumentos };
import { ErroDocumentoIA, garantirArquivoIa, textoDaPlanilha } from "@/lib/ia/orcamento/documentos-server";
import {
  INSTRUCOES_ITENS, SCHEMA_ITENS, casarComCadastro, conferirItens, montarMensagensItens, origemDaLinha,
  type Candidato, type ItemDaTela, type ItemDoCadastro, type SituacaoItem, type TipoItem,
} from "@/lib/ia/orcamento/itens";

const TIMEOUT_MS = 280_000;
/** Abaixo do limite em que o SDK exige streaming numa chamada sem streaming */
const MAX_TOKENS = 20_000;

export const MSG_SEM_DOCUMENTOS = "Envie ao menos um documento antes de montar a lista.";
export const MSG_LISTA_LONGA = "A lista ficou longa demais. Exclua os documentos que não pedem material e tente de novo.";
export const MSG_LISTA_RECUSADA = "Não foi possível montar a lista com estes documentos.";
export const MSG_ITEM_NAO_ENCONTRADO = "Linha não encontrada.";
export const MSG_CADASTRO_INVALIDO = "Escolha um item ativo do cadastro, disponível para este cliente.";

export interface CadastroDoOrcamento {
  produtos: (ItemDoCadastro & { valorPadrao: number | null })[];
  servicos: (ItemDoCadastro & { valorPadrao: number | null })[];
}

/** O cadastro que vale para o orçamento: ativos da empresa, sem os exclusivos da tabela de outro cliente */
export async function cadastroDoOrcamento(empresaId: string, orcamentoId: string): Promise<CadastroDoOrcamento> {
  const o = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { cliente: { select: { tabelaPrecoId: true } } } });
  const tabela = o?.cliente?.tabelaPrecoId ?? null;
  const select = { id: true, codigo: true, nome: true, unidade: true, valorPadrao: true, tabelaExclusivaId: true } as const;
  const [produtos, servicos] = await Promise.all([
    prisma.produto.findMany({ where: { empresaId, ativo: true }, select }),
    prisma.servico.findMany({ where: { empresaId, ativo: true, ...SERVICO_VENDIDO }, select }),
  ]);
  type Linha = { id: string; codigo: string | number | null; nome: string; unidade: string; valorPadrao: Prisma.Decimal | null; tabelaExclusivaId: string | null };
  const paraCasar = (l: Linha[]) => l
    .filter((c) => itemDisponivelParaCliente(c, tabela))
    .map((c) => ({ id: c.id, codigo: c.codigo, nome: c.nome, unidade: c.unidade, valorPadrao: c.valorPadrao == null ? null : Number(c.valorPadrao) }));
  return { produtos: paraCasar(produtos), servicos: paraCasar(servicos) };
}

const doTipo = (cad: CadastroDoOrcamento, tipo: TipoLinha) => (tipo === "MATERIAL" ? cad.produtos : tipo === "SERVICO" ? cad.servicos : []);

/** Os documentos prontos para a leitura: o PDF pelo file_id (enviado agora se faltar), a planilha em texto */
async function documentosParaLista(empresaId: string, orcamentoId: string, cliente: ClienteIAOrcamento) {
  const docs = await prisma.orcamentoIaDocumento.findMany({
    where: { empresaId, orcamentoId, status: "PRONTO" }, orderBy: { criadoEm: "asc" },
    select: { id: true, nome: true, mime: true, paginas: true, chaveArquivo: true, iaArquivoId: true, iaArquivoEm: true },
  });
  const prontos = await Promise.all(docs.map(async (d): Promise<(DocParaPergunta & { paginas: number | null }) | null> => {
    if (d.mime === MIME_PDF) return { tipo: "pdf", id: d.id, nome: d.nome, paginas: d.paginas, arquivoId: await garantirArquivoIa(d, undefined, cliente) };
    const t = await textoDaPlanilha(d);
    return t ? { tipo: "texto", id: d.id, nome: d.nome, paginas: null, texto: t.texto, cortada: t.cortada } : null;
  }));
  return prontos.filter((d): d is DocParaPergunta & { paginas: number | null } => d !== null);
}

export interface LeituraDeItens {
  itens: ItemDaTela[];
  cortada: boolean;
  uso: Uso;
  modelo: string;
  custoUsd: number;
}

/**
 * Lê a lista dos documentos e guarda no orçamento. Uma leitura nova troca a lista que ainda não foi levada
 * (sugeridas e descartadas); as linhas já levadas ao orçamento ficam, como registro.
 */
export async function lerItensDoOrcamento(op: {
  empresaId: string; usuarioId: string;
  orcamento: { id: string; codigo: string; nome: string; cliente: string | null; local: string | null };
  cliente?: ClienteIAOrcamento;
}): Promise<LeituraDeItens> {
  if (!op.cliente && !process.env.ANTHROPIC_API_KEY) throw new ErroConversa(MSG_INDISPONIVEL, 503, "ANTHROPIC_API_KEY não configurada");
  const { empresaId, orcamento } = op;
  if (!(await prisma.orcamentoIaDocumento.count({ where: { empresaId, orcamentoId: orcamento.id, status: "PRONTO" } }))) {
    throw new ErroDocumentoIA(MSG_SEM_DOCUMENTOS, 409);
  }
  const cliente = op.cliente ?? new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const contexto = contextoDoOrcamento(orcamento);

  const chamar = async () => {
    const docs = await documentosParaLista(empresaId, orcamento.id, cliente);
    if (!docs.length) throw new ErroDocumentoIA(MSG_SEM_DOCUMENTOS, 409);
    const resp = await cliente.beta.messages.create({
      model: MODELO_IA,
      max_tokens: MAX_TOKENS,
      system: [{ type: "text", text: INSTRUCOES_ITENS, cache_control: { type: "ephemeral" } }],
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA_ITENS as unknown as Record<string, unknown> } },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: montarMensagensItens(docs, contexto),
    });
    return { resp, docs };
  };

  let r: Awaited<ReturnType<typeof chamar>>;
  try {
    r = await chamar();
  } catch (e) {
    if (e instanceof ErroDocumentoIA) throw e;
    if (!(e instanceof Anthropic.NotFoundError)) erroDaApi(e);
    // O arquivo venceu ou sumiu na Anthropic: esquece os file_id deste orçamento, envia de novo e tenta uma vez
    await prisma.orcamentoIaDocumento.updateMany({ where: { empresaId, orcamentoId: orcamento.id }, data: { iaArquivoId: null, iaArquivoEm: null } });
    try { r = await chamar(); } catch (e2) { if (e2 instanceof ErroDocumentoIA) throw e2; erroDaApi(e2); }
  }
  const { resp, docs } = r;
  const modelo = resp.model || MODELO_IA;
  const uso: Uso = {
    entrada: resp.usage.input_tokens ?? 0, saida: resp.usage.output_tokens ?? 0,
    cacheLeitura: resp.usage.cache_read_input_tokens ?? 0, cacheEscrita: resp.usage.cache_creation_input_tokens ?? 0,
  };
  const custo = custoUsd(uso, modelo);
  if (resp.stop_reason === "refusal") throw new ErroLeitura(MSG_LISTA_RECUSADA, 422, "recusa do modelo", { uso, modelo, custoUsd: custo });
  if (resp.stop_reason === "max_tokens") throw new ErroLeitura(MSG_LISTA_LONGA, 422, "resposta cortada (max_tokens)", { uso, modelo, custoUsd: custo });
  const bloco = resp.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text");
  let dados: unknown;
  try { dados = JSON.parse(bloco?.text ?? ""); } catch {
    throw new ErroLeitura(MSG_LISTA_RECUSADA, 502, "JSON inválido na resposta", { uso, modelo, custoUsd: custo });
  }
  const { itens, cortada } = conferirItens(dados, docs.map((d) => ({ id: d.id, tipo: d.tipo, paginas: d.paginas })));

  // Casa com o cadastro (sem chamada: código, nome e unidade) e guarda; a leitura nova troca a lista não levada
  // (a linha do deslocamento, criada pela pessoa, fica)
  const cad = await cadastroDoOrcamento(empresaId, orcamento.id);
  const linhas: Prisma.OrcamentoIaItemCreateManyInput[] = itens.map((it, ordem) => {
    const { escolhido, candidatos } = casarComCadastro(it, doTipo(cad, it.tipo));
    return {
      empresaId, orcamentoId: orcamento.id, criadoPorId: op.usuarioId, ordem,
      tipo: it.tipo, descricao: it.descricao, unidade: it.unidade, quantidade: it.quantidade, horas: it.horas,
      documentoId: it.documentoId, pagina: it.pagina, trecho: it.trecho,
      produtoId: it.tipo === "MATERIAL" ? escolhido : null, servicoId: it.tipo === "SERVICO" ? escolhido : null,
      candidatos: candidatos as unknown as Prisma.InputJsonValue,
    };
  });
  await prisma.$transaction([
    prisma.orcamentoIaItem.deleteMany({ where: { empresaId, orcamentoId: orcamento.id, situacao: { in: ["SUGERIDO", "DESCARTADO"] }, tipo: { not: TIPO_DESLOCAMENTO } } }),
    prisma.orcamentoIaItem.createMany({ data: linhas }),
  ]);
  return { itens: await listarItens(empresaId, orcamento.id), cortada, uso, modelo, custoUsd: custo };
}

/** Erro depois da chamada (a API cobrou): a tela recebe o aviso, ia_uso recebe o custo e o motivo */
export class ErroLeitura extends ErroConversa {
  constructor(message: string, status: number, motivo: string, public cobrado: { uso: Uso; modelo: string; custoUsd: number }) {
    super(message, status, motivo);
  }
}

/** A lista do orçamento, na ordem da leitura (as levadas por último) */
export async function listarItens(empresaId: string, orcamentoId: string): Promise<ItemDaTela[]> {
  const linhas = await prisma.orcamentoIaItem.findMany({
    where: { empresaId, orcamentoId },
    orderBy: [{ criadoEm: "desc" }, { ordem: "asc" }],
    select: {
      id: true, tipo: true, descricao: true, unidade: true, quantidade: true, situacao: true, documentoId: true, pagina: true, trecho: true,
      produtoId: true, servicoId: true, candidatos: true, horas: true, km: true, criadoEm: true, documento: { select: { nome: true } },
    },
  });
  // Os nomes do cadastro, sempre da empresa (um id que não é dela não aparece)
  const idsProd = [...new Set(linhas.map((l) => l.produtoId).filter((x): x is string => !!x))];
  const idsServ = [...new Set(linhas.map((l) => l.servicoId).filter((x): x is string => !!x))];
  const sel = { id: true, nome: true, unidade: true, valorPadrao: true, ativo: true } as const;
  const [prods, servs] = await Promise.all([
    idsProd.length ? prisma.produto.findMany({ where: { empresaId, id: { in: idsProd } }, select: sel }) : [],
    idsServ.length ? prisma.servico.findMany({ where: { empresaId, id: { in: idsServ } }, select: sel }) : [],
  ]);
  const porId = new Map([...prods, ...servs].map((c) => [c.id, c]));
  const ordemSituacao: Record<string, number> = { SUGERIDO: 0, DESCARTADO: 1, LEVADO: 2 };
  return linhas
    .map((l): ItemDaTela => {
      const c = porId.get((l.tipo === "MATERIAL" ? l.produtoId : l.servicoId) ?? "");
      return {
        id: l.id, tipo: l.tipo as TipoLinha, descricao: l.descricao, unidade: l.unidade,
        quantidade: l.quantidade == null ? null : Number(l.quantidade), situacao: l.situacao as SituacaoItem,
        documentoId: l.documentoId, documentoNome: l.documento?.nome ?? null, pagina: l.pagina, trecho: l.trecho,
        origem: origemDaLinha(l.documento?.nome ?? null, l.pagina, l.trecho),
        cadastro: c && c.ativo ? { id: c.id, nome: c.nome, unidade: c.unidade, valorPadrao: c.valorPadrao == null ? null : Number(c.valorPadrao) } : null,
        candidatos: Array.isArray(l.candidatos) ? (l.candidatos as unknown as Candidato[]) : [],
        horas: l.horas == null ? null : Number(l.horas), km: l.km == null ? null : Number(l.km),
      };
    })
    .sort((a, b) => ordemSituacao[a.situacao] - ordemSituacao[b.situacao]);
}

/**
 * A pessoa ajusta uma linha ainda não levada: descarta (ou volta), troca o item do cadastro (ou deixa fora dele) e
 * corrige a quantidade. O item escolhido tem de ser da empresa, ativo, do tipo certo e disponível para o cliente.
 */
export async function ajustarItem(op: {
  empresaId: string; orcamentoId: string; itemId: string;
  situacao?: "SUGERIDO" | "DESCARTADO"; cadastroId?: string | null; quantidade?: number | null;
  /** Entrega C: horas (só serviço) e km (só deslocamento); null limpa */
  horas?: number | null; km?: number | null;
}): Promise<ItemDaTela> {
  const l = await prisma.orcamentoIaItem.findFirst({ where: { id: op.itemId, empresaId: op.empresaId, orcamentoId: op.orcamentoId } });
  if (!l) throw new ErroDocumentoIA(MSG_ITEM_NAO_ENCONTRADO, 404);
  if (l.situacao === "LEVADO") throw new ErroDocumentoIA("Esta linha já entrou no orçamento.", 409);
  if (op.horas !== undefined && l.tipo !== "SERVICO") throw new ErroDocumentoIA(MSG_HORAS_SO_SERVICO, 400);
  if (op.km !== undefined && l.tipo !== TIPO_DESLOCAMENTO) throw new ErroDocumentoIA(MSG_KM_SO_DESLOCAMENTO, 400);
  if (op.cadastroId !== undefined && l.tipo === TIPO_DESLOCAMENTO) throw new ErroDocumentoIA(MSG_CADASTRO_INVALIDO, 400);
  const data: Prisma.OrcamentoIaItemUpdateInput = {};
  if (op.situacao) data.situacao = op.situacao;
  if (op.quantidade !== undefined) data.quantidade = l.tipo === TIPO_DESLOCAMENTO && op.quantidade != null ? Math.max(1, Math.round(op.quantidade)) : op.quantidade;
  if (op.horas !== undefined) data.horas = op.horas;
  if (op.km !== undefined) data.km = op.km;
  if (op.cadastroId !== undefined) {
    if (op.cadastroId) {
      const cad = await cadastroDoOrcamento(op.empresaId, op.orcamentoId);
      if (!doTipo(cad, l.tipo as TipoItem).some((c) => c.id === op.cadastroId)) throw new ErroDocumentoIA(MSG_CADASTRO_INVALIDO, 400);
    }
    if (l.tipo === "MATERIAL") data.produtoId = op.cadastroId; else data.servicoId = op.cadastroId;
  }
  if (l.tipo === TIPO_DESLOCAMENTO) data.descricao = descricaoDeslocamento(
    op.km !== undefined ? op.km : l.km == null ? null : Number(l.km),
    data.quantidade !== undefined ? (data.quantidade as number | null) : l.quantidade == null ? null : Number(l.quantidade));
  await prisma.orcamentoIaItem.update({ where: { id: l.id }, data });
  const item = (await listarItens(op.empresaId, op.orcamentoId)).find((i) => i.id === l.id);
  return item!;
}

export const MSG_HORAS_SO_SERVICO = "Horas só na linha de serviço.";
export const MSG_KM_SO_DESLOCAMENTO = "Km só na linha do deslocamento.";

/**
 * Entrega C: a linha do deslocamento (km × custo por km + visitas × custo por visita). Uma por orçamento: se já há
 * uma ainda não levada, volta a mesma. Entra com 1 visita e sem km; a pessoa preenche.
 */
export async function criarDeslocamento(empresaId: string, orcamentoId: string, usuarioId: string): Promise<ItemDaTela> {
  const ja = await prisma.orcamentoIaItem.findFirst({ where: { empresaId, orcamentoId, tipo: TIPO_DESLOCAMENTO, situacao: { not: "LEVADO" } }, select: { id: true } });
  const id = ja?.id ?? (await prisma.orcamentoIaItem.create({
    data: { empresaId, orcamentoId, criadoPorId: usuarioId, tipo: TIPO_DESLOCAMENTO, descricao: descricaoDeslocamento(null, 1), quantidade: 1, ordem: 9999 },
    select: { id: true },
  })).id;
  if (ja) await prisma.orcamentoIaItem.update({ where: { id }, data: { situacao: "SUGERIDO" } });
  return (await listarItens(empresaId, orcamentoId)).find((i) => i.id === id)!;
}

/**
 * As linhas sugeridas (não descartadas) do orçamento, prontas para o editor; o cadastro é conferido de novo aqui.
 * Entrega C: para quem tem Ver custo e margem, cada linha leva o custo e o preço pelo custo (o item que está na
 * tabela de preço do cliente fica com o preço do contrato). `veCusto` ausente: lido da sessão.
 */
export async function linhasParaOEditor(empresaId: string, orcamentoId: string, opcoes: { veCusto?: boolean } = {}): Promise<LinhaDosDocumentos[]> {
  const itens = (await listarItens(empresaId, orcamentoId)).filter((i) => i.situacao === "SUGERIDO");
  if (!itens.length) return [];
  const veCusto = opcoes.veCusto ?? veCustoNaListaDaIa((await (await import("@/lib/auth")).auth())?.user);
  const cad = await cadastroDoOrcamento(empresaId, orcamentoId);
  const validos = itens.map((i) => ({ ...i, cadastro: i.cadastro && doTipo(cad, i.tipo).some((c) => c.id === i.cadastro!.id) ? i.cadastro : null }));
  const [precos, tabela] = veCusto
    ? await Promise.all([comPreco(empresaId, validos).then((r) => r.itens), chavesDaTabelaDoCliente(empresaId, orcamentoId)])
    : [null, null];
  return validos.map((i, n) => {
    const p = precos?.[n].preco;
    const chave = chaveDaLinha(i.tipo, i.cadastro?.id ?? null);
    return {
      iaItemId: i.id, tabela: i.tipo === "MATERIAL" ? "PRODUTO" : "SERVICO", catalogoId: i.cadastro?.id ?? null,
      descricao: i.descricao, quantidade: quantidadeDaLinha(i.quantidade ?? 0) || 1, origem: i.tipo === TIPO_DESLOCAMENTO ? "Deslocamento" : i.origem,
      ...(p && { custo: { ...p, ...(chave && tabela?.has(chave) && { tabelaDoCliente: true }) } }),
    };
  });
}

/** O orçamento foi salvo com estas linhas: viram "LEVADO" (só as sugeridas deste orçamento, desta empresa) */
export async function marcarLevados(empresaId: string, orcamentoId: string, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const r = await prisma.orcamentoIaItem.updateMany({
    where: { empresaId, orcamentoId, id: { in: ids.slice(0, 500) }, situacao: "SUGERIDO" }, data: { situacao: "LEVADO" },
  });
  return r.count;
}

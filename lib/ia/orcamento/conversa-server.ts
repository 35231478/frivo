/**
 * FRIVO IA, FASE 3 (Entrega A) — a conversa do "Elaborar com a IA" no servidor: o histórico salvo no orçamento, os
 * limites de gasto (por hora, por pessoa; por mês, por empresa) e a pergunta à API com os documentos e as citações.
 *
 * Nada aqui altera o orçamento: a IA só lê e responde. Empresa e orçamento vêm da rota (que já conferiu sessão,
 * permissão, módulo e escopo); toda leitura é filtrada pelos dois.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { inicioMesBR } from "@/lib/fuso";
import { ErroIA, LIMITE_POR_HORA, MODELO_IA, custoUsd, perguntasNaUltimaHora, type Uso } from "@/lib/ia/assistente";
import {
  INSTRUCOES_ORCAMENTO, contextoDoOrcamento, lerResposta, montarMensagens,
  type DocParaPergunta, type MensagemIA, type SegmentoIA,
} from "@/lib/ia/orcamento/conversa";
import { MIME_PDF } from "@/lib/ia/orcamento/documentos";
import { garantirArquivoIa, textoDaPlanilha } from "@/lib/ia/orcamento/documentos-server";

/** Teto de gasto da IA por mês, por empresa, quando a empresa não definiu o dela (US$) */
export const LIMITE_MENSAL_PADRAO_USD = Number(process.env.IA_LIMITE_MENSAL_USD) || 50;
/** Mensagens do histórico que a tela recebe */
const HISTORICO_NA_TELA = 200;
/** Por chamada: documentos grandes demoram a ser lidos na primeira pergunta */
const TIMEOUT_MS = 240_000;

/** Cliente da API (injetável nos testes): as mensagens e a área de arquivos */
export type ClienteIAOrcamento = Pick<Anthropic, "beta" | "files">;

// Textos da tela sem falar de IA nem da chave (regra do Edione, a mesma do "Ler documento"); o motivo técnico vai a ia_uso
export const MSG_LIMITE_HORA = `Limite de ${LIMITE_POR_HORA} perguntas por hora atingido. Tente mais tarde.`;
export const msgLimiteMes = (limite: number) =>
  `A empresa chegou ao limite de gasto deste mês (US$ ${limite.toFixed(2).replace(".", ",")}). Fale com o administrador.`;
export const MSG_INDISPONIVEL = "Indisponível no momento. Tente de novo mais tarde.";

/** O erro da pergunta: a mensagem é a da tela; `motivo` é o técnico, que fica só em ia_uso */
export class ErroConversa extends ErroIA {
  constructor(message: string, status: number, public motivo: string) { super(message, status); }
}

/** O gasto da empresa com a IA no mês corrente (Brasília), somado em ia_uso (o chat do topo e o orçamento) */
export async function gastoDoMes(empresaId: string, agora: Date = new Date()): Promise<number> {
  const r = await prisma.iaUso.aggregate({
    where: { empresaId, criadoEm: { gte: inicioMesBR(agora), lt: inicioMesBR(agora, 1) } }, _sum: { custoUsd: true },
  });
  return Number(r._sum.custoUsd ?? 0);
}

/** O teto da empresa (Configurações) ou o padrão */
export async function limiteMensal(empresaId: string): Promise<number> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { iaLimiteMensalUsd: true } });
  const v = c?.iaLimiteMensalUsd == null ? null : Number(c.iaLimiteMensalUsd);
  return v != null && v >= 0 ? v : LIMITE_MENSAL_PADRAO_USD;
}

/** Pode perguntar agora? null = pode; senão a mensagem e o status */
export async function conferirLimites(empresaId: string, usuarioId: string): Promise<{ erro: string; status: number } | null> {
  if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA) return { erro: MSG_LIMITE_HORA, status: 429 };
  const [gasto, limite] = await Promise.all([gastoDoMes(empresaId), limiteMensal(empresaId)]);
  if (gasto >= limite) return { erro: msgLimiteMes(limite), status: 429 };
  return null;
}

const paraTela = (m: { id: string; papel: string; texto: string; citacoes: Prisma.JsonValue; criadoEm: Date }): MensagemIA => ({
  id: m.id,
  papel: m.papel === "usuario" ? "usuario" : "assistente",
  texto: m.texto,
  segmentos: Array.isArray(m.citacoes) ? (m.citacoes as unknown as SegmentoIA[]) : null,
  criadoEm: m.criadoEm.toISOString(),
});

/** O histórico da conversa do orçamento, do mais antigo para o mais novo */
export async function historicoDaConversa(empresaId: string, orcamentoId: string): Promise<MensagemIA[]> {
  const ms = await prisma.orcamentoIaMensagem.findMany({
    where: { empresaId, orcamentoId }, orderBy: { criadoEm: "desc" }, take: HISTORICO_NA_TELA,
    select: { id: true, papel: true, texto: true, citacoes: true, criadoEm: true },
  });
  return ms.reverse().map(paraTela);
}

/** Os documentos prontos, prontos para a pergunta: o PDF pelo file_id (enviado agora se faltar), a planilha em texto */
async function documentosParaPergunta(empresaId: string, orcamentoId: string, cliente: ClienteIAOrcamento): Promise<DocParaPergunta[]> {
  const docs = await prisma.orcamentoIaDocumento.findMany({
    where: { empresaId, orcamentoId, status: "PRONTO" }, orderBy: { criadoEm: "asc" },
    select: { id: true, nome: true, mime: true, chaveArquivo: true, iaArquivoId: true, iaArquivoEm: true },
  });
  const prontos = await Promise.all(docs.map(async (d): Promise<DocParaPergunta | null> => {
    if (d.mime === MIME_PDF) return { tipo: "pdf", id: d.id, nome: d.nome, arquivoId: await garantirArquivoIa(d, undefined, cliente) };
    const t = await textoDaPlanilha(d);
    return t ? { tipo: "texto", id: d.id, nome: d.nome, texto: t.texto, cortada: t.cortada } : null;
  }));
  return prontos.filter((d): d is DocParaPergunta => d !== null);
}

export interface RespostaOrcamentoIA {
  pergunta: MensagemIA;
  resposta: MensagemIA;
  uso: Uso;
  modelo: string;
  custoUsd: number;
}

/** O erro da API vira o aviso da tela (sem IA nem chave) e o motivo técnico (para ia_uso). Usado também pela lista de itens */
export function erroDaApi(e: unknown): never {
  if (e instanceof Anthropic.APIConnectionTimeoutError) throw new ErroConversa("A leitura dos documentos demorou demais. Tente de novo.", 504, "tempo esgotado na API");
  if (e instanceof Anthropic.AuthenticationError) throw new ErroConversa(MSG_INDISPONIVEL, 503, "chave da Anthropic inválida (401)");
  if (e instanceof Anthropic.RateLimitError) throw new ErroConversa("Muitas perguntas ao mesmo tempo. Tente de novo em instantes.", 429, "limite da API (429)");
  if (e instanceof Anthropic.APIError) throw new ErroConversa(MSG_INDISPONIVEL, 502, `erro da API (${e.status ?? "sem status"}): ${e.message.slice(0, 200)}`);
  throw e;
}

/**
 * Faz a pergunta: monta os documentos (blocos de documento com citações), o histórico salvo e o contexto curto do
 * orçamento; grava a pergunta e a resposta (com as citações) no orçamento. O arquivo sumiu da Anthropic (404):
 * envia de novo e repete uma vez.
 */
export async function perguntarNoOrcamento(op: {
  empresaId: string; usuarioId: string; pergunta: string; rotulo?: string;
  orcamento: { id: string; codigo: string; nome: string; cliente: string | null; local: string | null };
  cliente?: ClienteIAOrcamento;
}): Promise<RespostaOrcamentoIA> {
  if (!op.cliente && !process.env.ANTHROPIC_API_KEY) throw new ErroConversa(MSG_INDISPONIVEL, 503, "ANTHROPIC_API_KEY não configurada");
  const cliente = op.cliente ?? new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const { empresaId, orcamento } = op;

  const historico = (await historicoDaConversa(empresaId, orcamento.id)).map((m) => ({ papel: m.papel, texto: m.texto }));
  const contexto = contextoDoOrcamento(orcamento);

  const chamar = async () => {
    const docs = await documentosParaPergunta(empresaId, orcamento.id, cliente);
    const resp = await cliente.beta.messages.create({
      model: MODELO_IA,
      max_tokens: 16000,
      system: [{ type: "text", text: INSTRUCOES_ORCAMENTO, cache_control: { type: "ephemeral" } }],
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: montarMensagens(docs, historico, op.pergunta, contexto),
    });
    return { resp, docs };
  };

  let r: Awaited<ReturnType<typeof chamar>>;
  try {
    r = await chamar();
  } catch (e) {
    if (!(e instanceof Anthropic.NotFoundError)) erroDaApi(e);
    // O arquivo venceu ou sumiu na Anthropic: esquece os file_id deste orçamento, envia de novo e tenta uma vez
    await prisma.orcamentoIaDocumento.updateMany({ where: { empresaId, orcamentoId: orcamento.id }, data: { iaArquivoId: null, iaArquivoEm: null } });
    try { r = await chamar(); } catch (e2) { erroDaApi(e2); }
  }
  const { resp, docs } = r;
  const modelo = resp.model || MODELO_IA;
  const uso: Uso = {
    entrada: resp.usage.input_tokens ?? 0, saida: resp.usage.output_tokens ?? 0,
    cacheLeitura: resp.usage.cache_read_input_tokens ?? 0, cacheEscrita: resp.usage.cache_creation_input_tokens ?? 0,
  };

  let texto: string;
  let segmentos: SegmentoIA[] = [];
  if (resp.stop_reason === "refusal") texto = "Não posso ajudar com esse pedido.";
  else {
    const lido = lerResposta(resp.content, docs);
    segmentos = lido.segmentos;
    texto = lido.texto || "Não foi possível montar uma resposta. Refaça a pergunta.";
    if (resp.stop_reason === "max_tokens") texto += "\n\n(A resposta ficou longa demais e foi cortada. Peça uma parte de cada vez.)";
  }

  // Horários explícitos: na transação o padrão do banco (CURRENT_TIMESTAMP) é o mesmo para as duas, e a ordem da
  // conversa ficaria ao acaso
  const agora = Date.now();
  const [pergunta, resposta] = await prisma.$transaction([
    prisma.orcamentoIaMensagem.create({
      data: { empresaId, orcamentoId: orcamento.id, usuarioId: op.usuarioId, papel: "usuario", texto: op.rotulo ?? op.pergunta, criadoEm: new Date(agora) },
      select: { id: true, papel: true, texto: true, citacoes: true, criadoEm: true },
    }),
    prisma.orcamentoIaMensagem.create({
      data: { empresaId, orcamentoId: orcamento.id, papel: "assistente", texto, citacoes: segmentos as unknown as Prisma.InputJsonValue, criadoEm: new Date(agora + 1) },
      select: { id: true, papel: true, texto: true, citacoes: true, criadoEm: true },
    }),
  ]);
  return { pergunta: paraTela(pergunta), resposta: paraTela(resposta), uso, modelo, custoUsd: custoUsd(uso, modelo) };
}

/**
 * Grava o uso desta frente em ia_uso (origem "orcamento"; a lista de itens, "orcamento-itens"). Nunca lança: o log não
 * derruba a conversa.
 */
export async function registrarUsoOrcamento(d: {
  empresaId: string; usuarioId: string; orcamentoId: string; pergunta: string; erro?: string; duracaoMs: number;
  resultado?: Pick<RespostaOrcamentoIA, "uso" | "modelo" | "custoUsd">; origem?: "orcamento" | "orcamento-itens" | "orcamento-ajuste";
}) {
  const uso = d.resultado?.uso ?? { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 };
  try {
    await prisma.iaUso.create({
      data: {
        empresaId: d.empresaId, usuarioId: d.usuarioId, origem: d.origem ?? "orcamento", orcamentoId: d.orcamentoId,
        modelo: d.resultado?.modelo ?? MODELO_IA, pergunta: d.pergunta.slice(0, 300), ferramentas: [],
        tokensEntrada: uso.entrada, tokensSaida: uso.saida, tokensCacheLeitura: uso.cacheLeitura, tokensCacheEscrita: uso.cacheEscrita,
        custoUsd: d.resultado?.custoUsd ?? 0, sucesso: !d.erro, erro: d.erro?.slice(0, 300) ?? null, duracaoMs: d.duracaoMs,
      },
    });
  } catch (e) {
    console.error("[ia-orcamento] não foi possível registrar o uso:", e instanceof Error ? e.message : e);
  }
}

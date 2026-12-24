/**
 * Licitações de ponta a ponta — a LEITURA DO EDITAL no servidor: o PDF anexado à licitação vai à API num pedido só
 * (resposta em formato fixo), os achados são conferidos contra o PDF e guardados como SUGERIDOS. Nada muda na
 * licitação até a pessoa aceitar (lib/licitacoes/ficha-servidor › aceitarAchado).
 *
 *  - A rota já conferiu sessão, permissão (Licitações › Editar), o módulo Licitações e o módulo Frivo IA.
 *  - Limites de gasto: os mesmos do orçamento (por hora, por pessoa; por mês, por empresa). O uso vai para ia_uso
 *    (origem "licitacao-edital"), com o custo mesmo quando a leitura falha depois da chamada.
 *  - Leitura nova troca os achados ainda não aceitos (sugeridos e descartados); os aceitos ficam como registro.
 *  - Os textos da tela não falam de IA nem de chave; o motivo técnico fica em ia_uso.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerBytes } from "@/lib/arquivos/servidor";
import { MODELO_IA, custoUsd, type Uso } from "@/lib/ia/assistente";
import { avisarLimiteIa } from "@/lib/ia/limite-server";
import { ErroConversa, MSG_INDISPONIVEL, erroDaApi } from "@/lib/ia/orcamento/conversa-server";
import { contarPaginas } from "@/lib/ia/orcamento/documentos-server";
import { ErroLicitacao } from "@/lib/licitacoes/servidor";
import {
  INSTRUCOES_EDITAL, MSG_LEITURA_LONGA, MSG_LEITURA_RECUSADA, MSG_PAGINAS_EDITAL, MSG_SEM_EDITAL, PAGINAS_MAX_EDITAL, SCHEMA_EDITAL,
  conferirAchados, contextoDaLicitacao, montarMensagensEdital,
} from "@/lib/licitacoes/leitura";

const TIMEOUT_MS = 280_000;
/** Abaixo do limite em que o SDK exige streaming numa chamada sem streaming */
const MAX_TOKENS = 20_000;

/** Cliente da API (injetável nos testes) */
export type ClienteIALicitacao = Pick<Anthropic, "beta">;

/** Erro depois da chamada (a API cobrou): a tela recebe o aviso; ia_uso, o custo e o motivo */
export class ErroLeituraEdital extends ErroConversa {
  constructor(message: string, status: number, motivo: string, public cobrado: { uso: Uso; modelo: string; custoUsd: number }) {
    super(message, status, motivo);
  }
}

export interface LeituraDoEdital { achados: number; cortada: boolean; uso: Uso; modelo: string; custoUsd: number }

export async function lerEdital(op: { empresaId: string; usuarioId: string; licitacaoId: string; cliente?: ClienteIALicitacao }): Promise<LeituraDoEdital> {
  const { empresaId, licitacaoId } = op;
  const l = await prisma.licitacao.findFirst({
    where: { id: licitacaoId, empresaId },
    select: { id: true, numero: true, orgao: true, objeto: true, arquivoNome: true, arquivoTipo: true, conteudo: true, chaveArquivo: true },
  });
  if (!l) throw new ErroLicitacao("Licitação não encontrada. Atualize a página.", 404);
  if (!l.arquivoNome || l.arquivoTipo !== "application/pdf") throw new ErroLicitacao(MSG_SEM_EDITAL, 409);
  const bytes = await lerBytes({ conteudo: l.conteudo, chaveArquivo: l.chaveArquivo, tipo: l.arquivoTipo });
  if (!bytes) throw new ErroLicitacao("O edital não foi encontrado no armazenamento. Anexe de novo.", 409);
  const paginas = await contarPaginas(bytes);
  if (paginas != null && paginas > PAGINAS_MAX_EDITAL) throw new ErroLicitacao(MSG_PAGINAS_EDITAL, 413);
  if (!op.cliente && !process.env.ANTHROPIC_API_KEY) throw new ErroConversa(MSG_INDISPONIVEL, 503, "ANTHROPIC_API_KEY não configurada");
  const cliente = op.cliente ?? new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });

  let resp: Anthropic.Beta.BetaMessage;
  try {
    resp = await cliente.beta.messages.create({
      model: MODELO_IA,
      max_tokens: MAX_TOKENS,
      system: [{ type: "text", text: INSTRUCOES_EDITAL, cache_control: { type: "ephemeral" } }],
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA_EDITAL as unknown as Record<string, unknown> } },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: montarMensagensEdital(Buffer.from(bytes).toString("base64"), l.arquivoNome, paginas, contextoDaLicitacao(l)),
    });
  } catch (e) { erroDaApi(e); }

  const modelo = resp.model || MODELO_IA;
  const uso: Uso = {
    entrada: resp.usage.input_tokens ?? 0, saida: resp.usage.output_tokens ?? 0,
    cacheLeitura: resp.usage.cache_read_input_tokens ?? 0, cacheEscrita: resp.usage.cache_creation_input_tokens ?? 0,
  };
  const custo = custoUsd(uso, modelo);
  const cobrado = { uso, modelo, custoUsd: custo };
  if (resp.stop_reason === "refusal") throw new ErroLeituraEdital(MSG_LEITURA_RECUSADA, 422, "recusa do modelo", cobrado);
  if (resp.stop_reason === "max_tokens") throw new ErroLeituraEdital(MSG_LEITURA_LONGA, 422, "resposta cortada (max_tokens)", cobrado);
  const bloco = resp.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text");
  let dados: unknown;
  try { dados = JSON.parse(bloco?.text ?? ""); } catch {
    throw new ErroLeituraEdital(MSG_LEITURA_RECUSADA, 502, "JSON inválido na resposta", cobrado);
  }
  const { achados, cortada } = conferirAchados(dados, paginas);

  await prisma.$transaction([
    prisma.licitacaoAchado.deleteMany({ where: { empresaId, licitacaoId, situacao: { in: ["SUGERIDO", "DESCARTADO"] } } }),
    prisma.licitacaoAchado.createMany({
      data: achados.map((a, ordem) => ({
        empresaId, licitacaoId, ordem, tipo: a.tipo, texto: a.texto, pagina: a.pagina, trecho: a.trecho,
        detalhe: a.detalhe as unknown as Prisma.InputJsonValue,
      })),
    }),
    prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId }, data: { leituraEm: new Date() } }),
  ]);
  return { achados: achados.length, cortada, ...cobrado };
}

/** Grava a leitura em ia_uso (origem "licitacao-edital"). Nunca lança: o log não derruba a leitura. */
export async function registrarUsoEdital(d: {
  empresaId: string; usuarioId: string; numero: string; erro?: string; duracaoMs: number;
  resultado?: { uso: Uso; modelo: string; custoUsd: number };
}) {
  const uso = d.resultado?.uso ?? { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 };
  try {
    await prisma.iaUso.create({
      data: {
        empresaId: d.empresaId, usuarioId: d.usuarioId, origem: "licitacao-edital", modelo: d.resultado?.modelo ?? MODELO_IA,
        pergunta: `Leitura do edital ${d.numero}`.slice(0, 300), ferramentas: [],
        tokensEntrada: uso.entrada, tokensSaida: uso.saida, tokensCacheLeitura: uso.cacheLeitura, tokensCacheEscrita: uso.cacheEscrita,
        custoUsd: d.resultado?.custoUsd ?? 0, sucesso: !d.erro, erro: d.erro?.slice(0, 300) ?? null, duracaoMs: d.duracaoMs,
      },
    });
  } catch (e) {
    console.error("[licitacao-edital] não foi possível registrar o uso:", e instanceof Error ? e.message : e);
    return;
  }
  if (d.resultado?.custoUsd) await avisarLimiteIa(d.empresaId);
}

import https from "https";
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { situacaoDoCertificadoPem, type SituacaoCertificadoBanco } from "@/lib/financeiro/certificado-banco";
import { codigosDaConsulta, faltasDoPagador, textoFaltasDoPagador } from "@/lib/financeiro/boleto-situacao";
import {
  corpoCobrancaInter, problemasDaCobrancaInter, textoProblemasDaCobranca, textoErroInter, textoErroDeRede,
  textoErroAutenticacao, problemaDaContaCorrente, chaveDoTokenInter, codigosAposEmissao,
} from "@/lib/financeiro/inter-cobranca";
import { chaveHojeBR } from "@/lib/fuso";

/**
 * Cliente da API do Banco Inter (Cobrança v3). A API exige mTLS: além do
 * client_id/secret (OAuth2 client_credentials), é obrigatório enviar o certificado
 * (.crt) e a chave (.key) emitidos no Internet Banking PJ do Inter. Tudo fica
 * criptografado no banco (model IntegracaoInter) e é descriptografado aqui.
 *
 * Como não há credenciais reais em desenvolvimento, todas as funções lançam erro
 * claro quando a integração não está configurada/ativa.
 */

export interface ConfigInter {
  ambiente: "SANDBOX" | "PRODUCAO";
  clientId: string;
  clientSecret: string;
  contaCorrente: string | null;
  certificado: string;
  chavePrivada: string;
}

function baseUrl(ambiente: string): string {
  return ambiente === "PRODUCAO"
    ? "https://cdpj.partners.bancointer.com.br"
    : "https://cdpj-sandbox.partners.uatinter.co";
}

/** Carrega e descriptografa a configuração do Inter da empresa. */
export async function carregarConfigInter(empresaId: string): Promise<{ ativo: boolean; config: ConfigInter | null }> {
  const reg = await prisma.integracaoInter.findUnique({ where: { empresaId } });
  if (!reg) return { ativo: false, config: null };

  const clientId = reg.clientId;
  const clientSecret = descriptografar(reg.clientSecret);
  const certificado = descriptografar(reg.certificado);
  const chavePrivada = descriptografar(reg.chavePrivada);
  const completo = !!(clientId && clientSecret && certificado && chavePrivada);

  return {
    ativo: reg.ativo && completo,
    config: completo
      ? { ambiente: reg.ambiente, clientId: clientId!, clientSecret: clientSecret!, contaCorrente: reg.contaCorrente, certificado: certificado!, chavePrivada: chavePrivada! }
      : null,
  };
}

/** A situação do certificado da integração do Inter LIGADA (validade lida do próprio arquivo); desligada, sem certificado ou ilegível: null */
export async function situacaoCertificadoInter(empresaId: string, agora: Date = new Date()): Promise<SituacaoCertificadoBanco | null> {
  const reg = await prisma.integracaoInter.findUnique({ where: { empresaId }, select: { ativo: true, certificado: true } });
  if (!reg?.ativo || !reg.certificado) return null;
  try { return situacaoDoCertificadoPem(descriptografar(reg.certificado), agora); } catch { return null; }
}

interface Resposta { status: number; json: any }

/** Quanto esperar o banco responder (por chamada) */
export const LIMITE_RESPOSTA_MS = 20_000;

/** Requisição HTTPS com mTLS (certificado do cliente) para a API do Inter. */
function requisicao(cfg: ConfigInter, path: string, opts: { method?: string; token?: string; body?: any; form?: Record<string, string> }): Promise<Resposta> {
  const url = new URL(baseUrl(cfg.ambiente) + path);
  const payload = opts.form ? new URLSearchParams(opts.form).toString() : opts.body ? JSON.stringify(opts.body) : undefined;
  const headers: Record<string, string | number> = {};
  if (opts.token) headers["Authorization"] = `Bearer ${opts.token}`;
  if (opts.form) headers["Content-Type"] = "application/x-www-form-urlencoded";
  else if (opts.body) headers["Content-Type"] = "application/json";
  if (cfg.contaCorrente) headers["x-conta-corrente"] = cfg.contaCorrente;
  if (payload) headers["Content-Length"] = Buffer.byteLength(payload);

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: url.hostname,
        path: url.pathname + url.search,
        method: opts.method ?? "GET",
        cert: cfg.certificado,
        key: cfg.chavePrivada,
        headers,
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          let json: any = null;
          try { json = data ? JSON.parse(data) : null; } catch { json = data; }
          resolve({ status: res.statusCode ?? 0, json });
        });
      },
    );
    // Recusa do certificado, conexão recusada: a causa em português (o texto técnico só serve para o log)
    req.on("error", (err) => {
      const claro = textoErroDeRede(err?.message);
      if (claro) console.error("[inter] conexão", err?.message);
      reject(claro ? new Error(claro) : err);
    });
    // Banco sem resposta: desiste e diz por quê (sem isso, o Testar conexão e a emissão ficavam presos)
    req.setTimeout(LIMITE_RESPOSTA_MS, () => req.destroy(new Error(`O banco não respondeu em ${LIMITE_RESPOSTA_MS / 1000} s.`)));
    if (payload) req.write(payload);
    req.end();
  });
}

// Cache de token em memória por empresa
const tokenCache = new Map<string, { token: string; expira: number }>();

async function obterToken(empresaId: string, cfg: ConfigInter): Promise<string> {
  // Empresa + ambiente + credencial: trocar Sandbox por Produção não reaproveita o token do outro ambiente
  const chave = chaveDoTokenInter(empresaId, cfg);
  const cached = tokenCache.get(chave);
  if (cached && cached.expira > Date.now() + 30_000) return cached.token;

  const r = await requisicao(cfg, "/oauth/v2/token", {
    method: "POST",
    form: {
      grant_type: "client_credentials",
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      scope: "boleto-cobranca.read boleto-cobranca.write webhook.read webhook.write",
    },
  });
  if (r.status !== 200 || !r.json?.access_token) throw new Error(textoErroAutenticacao(r.status, r.json));
  const token = r.json.access_token as string;
  const expira = Date.now() + (Number(r.json.expires_in ?? 3600) * 1000);
  tokenCache.set(chave, { token, expira });
  return token;
}

/** Testa as credenciais obtendo um token OAuth2. */
export async function testarConexaoInter(empresaId: string): Promise<{ ok: boolean; erro?: string }> {
  const { config } = await carregarConfigInter(empresaId);
  if (!config) return { ok: false, erro: "Integração incompleta. Preencha credenciais, conta e certificado." };
  const conta = problemaDaContaCorrente(config.contaCorrente);
  if (conta) return { ok: false, erro: conta };
  try {
    await obterToken(empresaId, config);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, erro: e?.message ?? "Erro desconhecido" };
  }
}

export interface DadosBoleto {
  seuNumero: string;          // referência interna (ex: número da conta a receber)
  valorNominal: number;
  dataVencimento: string;     // yyyy-mm-dd
  mensagem?: string;
  descontoValor?: number;     // R$ desconto (opcional)
  multaPercentual?: number;   // ex: 2
  jurosPercentualMes?: number; // ex: 1
  pagador: {
    nome: string;
    cpfCnpj: string;
    tipoPessoa: "FISICA" | "JURIDICA";
    cep?: string; endereco?: string; numero?: string; bairro?: string; cidade?: string; uf?: string;
  };
}

export interface BoletoEmitido {
  codigoSolicitacao: string;
  nossoNumero: string | null;
  linhaDigitavel: string | null;
  codigoBarras: string | null;
  /** O Pix do boleto ("copia e cola"); null quando a consulta não trouxe */
  pixCopiaECola: string | null;
}

/** Emite um boleto (cobrança v3) e retorna os identificadores. */
export async function emitirBoletoInter(empresaId: string, d: DadosBoleto): Promise<BoletoEmitido> {
  // Nada inventado: sem os dados do pagador, o boleto não sai (a emissão já recusou antes, com o que falta)
  const faltas = faltasDoPagador({ ...d.pagador });
  if (faltas.length) throw new Error(textoFaltasDoPagador(faltas));
  // O que o banco recusaria (valor mínimo, vencimento, tamanhos, CEP): diz o campo antes de chamar o banco
  const problemas = problemasDaCobrancaInter(d, chaveHojeBR());
  if (problemas.length) throw new Error(textoProblemasDaCobranca(problemas));
  const { ativo, config } = await carregarConfigInter(empresaId);
  if (!ativo || !config) throw new Error("Integração com o Banco Inter não está configurada ou ativa.");
  const conta = problemaDaContaCorrente(config.contaCorrente);
  if (conta) throw new Error(conta);
  const token = await obterToken(empresaId, config);

  // Formato da Cobrança v3 (multa/mora/desconto com "codigo"): lib/financeiro/inter-cobranca.ts
  const body = corpoCobrancaInter(d);

  const r = await requisicao(config, "/cobranca/v3/cobrancas", { method: "POST", token, body });
  if (r.status !== 200 && r.status !== 201 || !r.json?.codigoSolicitacao) {
    // O corpo do erro vai para o log inteiro (o banco devolve as violações campo a campo)
    console.error("[inter] emitir boleto", r.status, JSON.stringify(r.json)?.slice(0, 2000));
    throw new Error(`O banco recusou o boleto (${r.status}): ${textoErroInter(r.json)}`);
  }
  const codigoSolicitacao = r.json.codigoSolicitacao as string;

  // Busca os dados do boleto recém-emitido (códigos e o Pix). A emissão é assíncrona: consulta de novo,
  // com pequenas esperas, até vir o Pix e a linha digitável (antes, uma consulta só deixava o Pix vazio)
  const codigos = await codigosAposEmissao(async () => codigosDaConsulta(await consultarBoletoInter(empresaId, codigoSolicitacao)));

  return { codigoSolicitacao, ...codigos };
}

/** Consulta a situação/dados de uma cobrança pelo código de solicitação. */
export async function consultarBoletoInter(empresaId: string, codigoSolicitacao: string): Promise<any> {
  const { config } = await carregarConfigInter(empresaId);
  if (!config) throw new Error("Integração não configurada.");
  const token = await obterToken(empresaId, config);
  const r = await requisicao(config, `/cobranca/v3/cobrancas/${codigoSolicitacao}`, { method: "GET", token });
  if (r.status !== 200) throw new Error(`Falha ao consultar boleto (${r.status}): ${detalheErro(r.json)}`);
  return r.json;
}

/** Cancela um boleto ainda não pago. */
export async function cancelarBoletoInter(empresaId: string, codigoSolicitacao: string, motivo = "Cancelado pelo emissor"): Promise<void> {
  const { config } = await carregarConfigInter(empresaId);
  if (!config) throw new Error("Integração não configurada.");
  const token = await obterToken(empresaId, config);
  // Cobrança v3: POST .../cobrancas/{codigoSolicitacao}/cancelar (changelog do Inter de 18/05/2026)
  const r = await requisicao(config, `/cobranca/v3/cobrancas/${codigoSolicitacao}/cancelar`, {
    method: "POST", token, body: { motivoCancelamento: motivo },
  });
  if (r.status !== 200 && r.status !== 204) throw new Error(`Falha ao cancelar boleto (${r.status}): ${detalheErro(r.json)}`);
}

/**
 * Muda o vencimento de uma cobrança ainda não paga, sem cancelar e emitir outra: Cobrança v3,
 * PATCH .../cobrancas/{codigoSolicitacao} (changelog do Inter de 18/05/2026). O vencimento entra no
 * código de barras (fator de vencimento): quem chama lê de novo os códigos na consulta.
 */
export async function alterarVencimentoBoletoInter(empresaId: string, codigoSolicitacao: string, dataVencimento: string): Promise<void> {
  const { config } = await carregarConfigInter(empresaId);
  if (!config) throw new Error("Integração não configurada.");
  const token = await obterToken(empresaId, config);
  const r = await requisicao(config, `/cobranca/v3/cobrancas/${codigoSolicitacao}`, { method: "PATCH", token, body: { dataVencimento } });
  if (r.status !== 200 && r.status !== 204) throw new Error(`Falha ao alterar o vencimento (${r.status}): ${detalheErro(r.json)}`);
}

/** Baixa o PDF do boleto em base64 (data URL). */
export async function baixarPdfBoletoInter(empresaId: string, codigoSolicitacao: string): Promise<string> {
  const { config } = await carregarConfigInter(empresaId);
  if (!config) throw new Error("Integração não configurada.");
  const token = await obterToken(empresaId, config);
  const r = await requisicao(config, `/cobranca/v3/cobrancas/${codigoSolicitacao}/pdf`, { method: "GET", token });
  if (r.status !== 200 || !r.json?.pdf) throw new Error(`Falha ao baixar PDF (${r.status}): ${detalheErro(r.json)}`);
  return `data:application/pdf;base64,${r.json.pdf}`;
}

/** Configura a URL de webhook de cobrança no Inter. */
export async function configurarWebhookInter(empresaId: string, webhookUrl: string): Promise<void> {
  const { config } = await carregarConfigInter(empresaId);
  if (!config) throw new Error("Integração não configurada.");
  const token = await obterToken(empresaId, config);
  const r = await requisicao(config, "/cobranca/v3/cobrancas/webhook", { method: "PUT", token, body: { webhookUrl } });
  if (r.status !== 200 && r.status !== 204) throw new Error(`Falha ao configurar webhook (${r.status}): ${detalheErro(r.json)}`);
}

/** A recusa do banco em português, com as violações campo a campo quando o banco manda */
const detalheErro = textoErroInter;

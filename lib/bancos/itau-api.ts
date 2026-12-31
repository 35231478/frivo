/**
 * Cliente da API de Cobrança do Itaú (docs/boletos/itau/README.md). Toda chamada é mTLS (certificado .crt e chave
 * .key da aplicação) e leva o access_token (client_credentials em sts.itau.com.br, vale 5 min). Credencial,
 * certificado e chave ficam cifrados em integracoes_bancarias e só são abertos aqui, na hora da chamada; nada disso
 * (nem o token) vai para o log.
 */
import https from "https";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { textoErroDeRede } from "@/lib/financeiro/inter-cobranca";
import { faltasDoItau } from "@/lib/bancos/registro";
import { HOSTS_ITAU, NOSSO_NUMERO_MAXIMO, idBeneficiarioItau, semRotulo, textoErroItau } from "@/lib/bancos/itau-regras";
import { itauSimulado, respostaItauSimulada } from "@/lib/bancos/itau-simulado";
import { DICA_CONEXAO_ITAU, textoRedeItau } from "@/lib/bancos/itau-regras";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { formatarData } from "@/lib/utils";

export interface ConfigItau {
  integracaoId: string;
  /** SANDBOX = modo teste (etapa "validacao": o banco confere e não registra) */
  ambiente: "SANDBOX" | "PRODUCAO";
  clientId: string;
  clientSecret: string;
  certificado: string;
  chavePrivada: string;
  idBeneficiario: string;
  carteira: string;
  contaBancariaId: string | null;
  /** Pix no boleto (Bolecode) ligado: a chave que vai no QR; null = boleto sem Pix */
  pixChave: string | null;
}

/** A configuração do Itaú da empresa, aberta; incompleta = config null */
export async function carregarConfigItau(empresaId: string): Promise<{ ativo: boolean; config: ConfigItau | null }> {
  const reg = await prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId, banco: "ITAU" } } });
  if (!reg) return { ativo: false, config: null };
  const faltas = faltasDoItau({
    clientId: reg.clientId, temSecret: !!reg.clientSecret, temCertificado: !!reg.certificado, temChave: !!reg.chavePrivada,
    agencia: reg.agencia, conta: reg.conta, carteira: reg.carteira,
  });
  const idBeneficiario = idBeneficiarioItau(reg.agencia, reg.conta);
  if (faltas.length || !idBeneficiario) return { ativo: false, config: null };
  let clientSecret: string | null, certificado: string | null, chavePrivada: string | null;
  try {
    clientSecret = descriptografar(reg.clientSecret);
    certificado = descriptografar(reg.certificado);
    chavePrivada = descriptografar(reg.chavePrivada);
  } catch { return { ativo: false, config: null }; }
  if (!clientSecret || !certificado || !chavePrivada) return { ativo: false, config: null };
  return {
    ativo: reg.ativo,
    config: {
      integracaoId: reg.id, ambiente: reg.ambiente === "PRODUCAO" ? "PRODUCAO" : "SANDBOX",
      clientId: reg.clientId!, clientSecret, certificado, chavePrivada,
      idBeneficiario, carteira: reg.carteira!, contaBancariaId: reg.contaBancariaId,
      pixChave: reg.pixNoBoleto && reg.pixChave?.trim() ? reg.pixChave.trim() : null,
    },
  };
}

export interface RespostaItau { status: number; json: any }

/** Quanto esperar o banco responder (por chamada) */
export const LIMITE_RESPOSTA_ITAU_MS = 20_000;
/** O pedido do certificado espera mais: a resposta perdida leva junto o token, que vale uma vez só */
const LIMITE_CERTIFICADO_MS = 45_000;

/**
 * Requisição HTTPS com mTLS para um dos endereços do Itaú. Sem certificado (o pedido do certificado, com o token
 * temporário): TLS comum. Com ITAU_SIMULADO=1 fora da produção, quem responde é o banco simulado (nada sai daqui).
 */
export function requisicaoItau(
  cfg: Partial<Pick<ConfigItau, "certificado" | "chavePrivada">> & Pick<ConfigItau, "clientId">,
  host: string, caminho: string,
  o: { method?: string; token?: string; body?: unknown; form?: Record<string, string>; texto?: string; limiteMs?: number } = {},
): Promise<RespostaItau> {
  if (itauSimulado()) return respostaItauSimulada(host, caminho, o);
  const payload = o.texto !== undefined ? o.texto : o.form ? new URLSearchParams(o.form).toString() : o.body !== undefined ? JSON.stringify(o.body) : undefined;
  const headers: Record<string, string | number> = { Accept: "application/json", "x-itau-correlationID": randomUUID(), "x-itau-flowID": randomUUID() };
  if (o.token) { headers["Authorization"] = `Bearer ${o.token}`; headers["x-itau-apikey"] = cfg.clientId; }
  if (o.texto !== undefined) headers["Content-Type"] = "text/plain";
  else if (o.form) headers["Content-Type"] = "application/x-www-form-urlencoded";
  else if (payload) headers["Content-Type"] = "application/json";
  if (payload) headers["Content-Length"] = Buffer.byteLength(payload);
  return new Promise((resolve, reject) => {
    const req = https.request(
      { hostname: host, path: caminho, method: o.method ?? "GET", ...(cfg.certificado ? { cert: cfg.certificado, key: cfg.chavePrivada } : {}), headers },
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
    req.on("error", (err) => {
      const claro = textoRedeItau(err?.message) ?? textoErroDeRede(err?.message);
      if (claro) console.error("[itau] conexão", host, err?.message);
      reject(claro ? new Error(claro.replace("(Sandbox ou Produção)", "").replace(/\s+/g, " ")) : err);
    });
    const limite = o.limiteMs ?? LIMITE_RESPOSTA_ITAU_MS;
    req.setTimeout(limite, () => req.destroy(new Error(`O Itaú não respondeu em ${limite / 1000} s.`)));
    if (payload) req.write(payload);
    req.end();
  });
}

const tokens = new Map<string, { token: string; expira: number }>();

/** O access_token da aplicação (5 min no Itaú), guardado em memória por integração e credencial */
export async function tokenItau(cfg: ConfigItau): Promise<string> {
  const chave = `${cfg.integracaoId}:${cfg.clientId}`;
  const c = tokens.get(chave);
  if (c && c.expira > Date.now() + 20_000) return c.token;
  const r = await requisicaoItau(cfg, HOSTS_ITAU.token, "/api/oauth/token", {
    method: "POST", form: { grant_type: "client_credentials", client_id: cfg.clientId, client_secret: cfg.clientSecret },
  });
  if (r.status !== 200 || !r.json?.access_token) {
    if (r.status === 401 || r.status === 400) throw new Error("O Itaú recusou o Client ID ou o Client Secret: confira os dois na gaveta do Itaú.");
    throw new Error(`O Itaú não deu o acesso (${r.status}): ${textoErroItau(r.json)}`);
  }
  const token = String(r.json.access_token);
  tokens.set(chave, { token, expira: Date.now() + Number(r.json.expires_in ?? 300) * 1000 });
  return token;
}

/** Só para os testes: esquece os tokens guardados */
export const esquecerTokensItau = () => tokens.clear();

/**
 * O próximo nosso número da empresa (carteira 109: gerado por nós, crescente e sem repetir). `consumir` = a linha da
 * integração fica travada no UPDATE e o número sobe na mesma instrução (duas emissões ao mesmo tempo nunca pegam o
 * mesmo); sem consumir (modo teste), só lê.
 */
export async function proximoNossoNumeroItau(empresaId: string, consumir: boolean): Promise<number> {
  const linhas = consumir
    ? await prisma.$queryRaw<{ n: bigint }[]>`
        UPDATE integracoes_bancarias SET nosso_numero_proximo = nosso_numero_proximo + 1, atualizado_em = now()
        WHERE empresa_id = ${empresaId} AND banco = 'ITAU' AND nosso_numero_proximo <= ${NOSSO_NUMERO_MAXIMO}
        RETURNING nosso_numero_proximo - 1 AS n`
    : await prisma.$queryRaw<{ n: bigint }[]>`SELECT nosso_numero_proximo AS n FROM integracoes_bancarias WHERE empresa_id = ${empresaId} AND banco = 'ITAU'`;
  const n = linhas[0] ? Number(linhas[0].n) : null;
  if (n === null || n > NOSSO_NUMERO_MAXIMO) throw new Error("Os nossos números do Itaú acabaram (99999999): fale com o banco para seguir emitindo.");
  return n;
}

/** Erro do banco com a causa em português */
export function erroItau(acao: string, r: RespostaItau): Error {
  return new Error(`O Itaú recusou ${acao} (${r.status}): ${textoErroItau(r.json)}`);
}

/** Testar conexão: abre a conexão segura e pega o token (certificado, chave, Client ID e Secret certos) */
export async function testarConexaoItau(empresaId: string): Promise<{ ok: boolean; erro?: string }> {
  const { config } = await carregarConfigItau(empresaId);
  if (!config) return { ok: false, erro: "Integração incompleta: preencha credenciais, certificado e beneficiário." };
  const cert = situacaoDoCertificadoPem(config.certificado);
  if (cert?.vencido) return { ok: false, erro: `O certificado do Itaú venceu em ${formatarData(cert.validoAte)}: envie o novo.` };
  try {
    esquecerTokenDe(config);
    await tokenItau(config);
    return { ok: true };
  } catch (e) {
    const erro = (e as Error)?.message || "Falha ao falar com o Itaú.";
    return { ok: false, erro: erro.startsWith("Não foi possível falar com o") ? `${erro} ${DICA_CONEXAO_ITAU}` : erro };
  }
}

function esquecerTokenDe(cfg: ConfigItau) { tokens.delete(`${cfg.integracaoId}:${cfg.clientId}`); }

/**
 * Registra no Itaú o aviso de pagamento (webhook v3) do beneficiário: a URL do aviso, a do nosso OAuth2 e a
 * credencial que o Itaú usa para pegar o token com a gente. Baixa efetiva e operacional.
 */
export async function registrarAvisoItau(cfg: ConfigItau, o: { urlAviso: string; urlOauth: string; clientIdAviso: string; segredoAviso: string }) {
  const token = await tokenItau(cfg);
  const r = await requisicaoItau(cfg, HOSTS_ITAU.aviso, "/boletos/v3/notificacoes_boletos", {
    method: "POST", token,
    body: {
      data: {
        id_beneficiario: cfg.idBeneficiario,
        webhook_url: o.urlAviso,
        webhook_client_id: o.clientIdAviso,
        webhook_client_secret: o.segredoAviso,
        webhook_oauth_url: o.urlOauth,
        valor_minimo: 0.01,
        tipos_notificacoes: ["BAIXA_EFETIVA", "BAIXA_OPERACIONAL"],
      },
    },
  });
  // A resposta repete o segredo: nunca vai para o log
  if (r.status !== 200 && r.status !== 201 && r.status !== 204) throw new Error(`O Itaú não registrou o aviso de pagamento (${r.status}).`);
}

/**
 * O pedido do certificado da aplicação (1ª vez, guia do Itaú): o .csr vai em texto com o token temporário (vale 7
 * dias) e a resposta traz o Client Secret na primeira linha e o certificado (1 ano) depois. Nada disso vai para o log.
 * Certificado sem o Client Secret não se perde: volta com clientSecret null, e a gaveta diz o que falta.
 */
export async function solicitarCertificadoItau(
  tokenTemporario: string, clientId: string, csrPem: string, atual?: { certificado: string; chavePrivada: string } | null,
): Promise<{ clientSecret: string | null; certificado: string }> {
  // Certificado em dia do mesmo Client ID: é renovação, com endereço próprio na coleção do Itaú e o certificado atual na
  // conexão. Se o banco não aceitar por ali, o mesmo token segue pelo pedido novo (recusado, ele não foi gasto)
  const pedir = (caminho: string, cfg: Parameters<typeof requisicaoItau>[0]) =>
    requisicaoItau(cfg, HOSTS_ITAU.token, `/seguranca/v1/certificado/${caminho}`, { method: "POST", token: tokenTemporario, texto: csrPem, limiteMs: LIMITE_CERTIFICADO_MS })
      .catch((e: unknown) => { throw new Error(`${(e as Error)?.message || "O Itaú não respondeu."} ${MESMO_TOKEN}`); });
  let r = atual ? await pedir("renovacao", { clientId, ...atual }) : null;
  // Sem resposta clara (5xx) o certificado pode ter saído: não pede outro por cima
  if (!r || (r.status >= 400 && r.status < 500)) r = await pedir("solicitacao", { clientId });
  if (r.status === 401 || r.status === 403) throw new Error("O Itaú recusou o token temporário: ele vale 7 dias, uma vez só, e com o Client ID do mesmo e-mail. Confira os dois; se estiverem certos, peça outro token ao gerente.");
  if (r.status >= 500) throw new Error(`O Itaú não emitiu o certificado (${r.status}): ${textoErroItau(r.json)}. ${MESMO_TOKEN}`);
  if (r.status !== 200 && r.status !== 201) throw new Error(`O Itaú não emitiu o certificado (${r.status}): ${textoErroItau(r.json)}`);
  return lerRespostaDoCertificado(r.json);
}

/** Sem resposta clara, ninguém sabe se o token foi usado: uma nova tentativa com ele não custa nada */
const MESMO_TOKEN = "Repita com o mesmo token. Se for recusado, ele já foi usado: peça outro ao gerente.";
const SEM_CERTIFICADO = "A resposta do Itaú não trouxe o certificado. Peça outro token ao gerente e tente de novo.";
/** Todos os textos da resposta, com o nome do campo (a resposta pode vir em texto ou em JSON) */
function textosDaResposta(v: unknown, campo = ""): { campo: string; texto: string }[] {
  if (typeof v === "string") return [{ campo, texto: v }];
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => textosDaResposta(x, Array.isArray(v) ? campo : k));
  return [];
}

/**
 * O guia descreve texto: "Secret: xxx" (ou só o segredo) na primeira linha e o PEM do certificado depois. O token vale
 * uma vez só; por isso a mesma leitura aceita JSON (um campo com o segredo e outro com o certificado), sem perder o pedido.
 */
export function lerRespostaDoCertificado(resposta: unknown): { clientSecret: string | null; certificado: string } {
  const textos = textosDaResposta(resposta).map((t) => ({ ...t, texto: t.texto.replace(/\\r?\\n|\\n/g, "\n") }));
  const comPem = textos.map((t) => ({ ...t, pem: /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/.exec(t.texto)?.[0] })).find((t) => t.pem);
  const pem = comPem?.pem;
  const segredo = textos.find((t) => /secret/i.test(t.campo) && !t.texto.includes("-----"))?.texto
    ?? (pem ? comPem!.texto.replace(pem, "\n") : "").split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith("-----")) ?? "";
  const clientSecret = semRotulo(segredo) || null;
  if (!pem) throw new Error(SEM_CERTIFICADO);
  return { clientSecret, certificado: `${pem}\n` };
}

/**
 * NF-e de produto (PR3): o cliente HTTP do PlugNotas para a NOTA DE PRODUTO (modelo 55). Só o SANDBOX, nesta fase:
 *   base PLUGNOTAS_API_URL (padrão https://api.sandbox.plugnotas.com.br) + token PLUGNOTAS_API_TOKEN.
 * O token de produção (PLUGNOTAS_API_TOKEN_PRODUCAO) nunca é lido aqui, e uma base que aponte para a produção do
 * PlugNotas (api.plugnotas.com.br) é recusada antes de qualquer envio.
 *
 * Endpoints (autenticação pelo cabeçalho `x-api-key`; ver a especificação em docs.plugnotas.com.br/api.json):
 *   PATCH /empresa/{cnpj}                liga a NF-e no emitente já cadastrado (nfe.ativo, homologação)
 *   POST  /nfe                           emite (array; mandamos uma por vez) → { documents: [{ id, idIntegracao }], protocol }
 *   GET   /nfe/{id}/resumo               situação (array com a nota: status, numero, serie, chave, protocolo, mensagem)
 *   GET   /nfe/{cnpj}/{idIntegracao}/resumo   a mesma consulta pelo NOSSO id (quando o envio ficou sem resposta)
 *   POST  /nfe/{id}/cancelamento, GET /nfe/{id}/cancelamento/status   cancelamento (PR4)
 *   POST  /nfe/{id}/cce, GET /nfe/{id}/cce/status                    carta de correção (PR4)
 *   GET   /nfe/{id}/pdf|xml, /cancelamento/xml, /cce/pdf|xml          arquivos (PR5)
 *   POST  /nfe/{id}/email                                             DANFE e XML por e-mail (PR5)
 *
 * Segurança (a mesma do cliente da NFS-e, lib/nfse/plugnotas): https obrigatório (http só no próprio computador),
 * redirecionamento recusado, mensagens sem o token.
 */
import { ErroPlugNotas, semSegredos } from "@/lib/nfse/plugnotas";
import { mensagemErroPlugNotas } from "@/lib/nfse/regras";

const BASE_SANDBOX = "https://api.sandbox.plugnotas.com.br";
const ENV_URL = "PLUGNOTAS_API_URL";
const ENV_TOKEN = "PLUGNOTAS_API_TOKEN";
const TIMEOUT_MS = 20_000;
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Hosts da PRODUÇÃO do PlugNotas: a NF-e de produto ainda não pode falar com eles */
const HOSTS_PRODUCAO = new Set(["api.plugnotas.com.br", "app.plugnotas.com.br", "app2.plugnotas.com.br"]);

/** A base serve para a NF-e de produto? https (ou http local) e nunca a produção do PlugNotas */
export function baseSandboxValida(url: string): { ok: true } | { ok: false; motivo: string } {
  let u: URL;
  try { u = new URL(url); } catch { return { ok: false, motivo: `O endereço do PlugNotas (${ENV_URL}) é inválido. Nada foi enviado.` }; }
  if (!(u.protocol === "https:" || (u.protocol === "http:" && LOCAL.has(u.hostname)))) {
    return { ok: false, motivo: `O endereço do PlugNotas (${ENV_URL}) precisa começar com https://. Nada foi enviado.` };
  }
  if (HOSTS_PRODUCAO.has(u.hostname.toLowerCase())) {
    return { ok: false, motivo: "A NF-e de produto ainda está em teste: o endereço do PlugNotas aponta para a produção. Nada foi enviado." };
  }
  return { ok: true };
}

const baseConfigurada = () => (process.env[ENV_URL]?.trim() || BASE_SANDBOX).replace(/\/$/, "");

/** O servidor tem o token do sandbox e uma base que serve? (a tela avisa antes de tentar) */
export const sandboxDisponivel = () => !!process.env[ENV_TOKEN]?.trim() && baseSandboxValida(baseConfigurada()).ok;

/** Configuração errada: nada saiu do servidor (status < 500, então não é `incerto`) */
const NADA_ENVIADO = 424;

function conexao() {
  const token = process.env[ENV_TOKEN]?.trim();
  if (!token) throw new ErroPlugNotas("A emissão de NF-e ainda não está ligada neste servidor. Fale com o suporte do Frivo.", NADA_ENVIADO);
  const base = baseConfigurada();
  const v = baseSandboxValida(base);
  if (!v.ok) throw new ErroPlugNotas(v.motivo, NADA_ENVIADO);
  return { base, token };
}

async function chamar(caminho: string, init: { method: string; json?: unknown }) {
  const { base, token } = conexao();
  let res: Response;
  try {
    res = await fetch(`${base}${caminho}`, {
      method: init.method,
      headers: { "x-api-key": token, Accept: "application/json", ...(init.json !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
      redirect: "error",
    });
  } catch (e) {
    const tempo = (e as Error)?.name === "TimeoutError";
    throw new ErroPlugNotas(tempo ? "O PlugNotas não respondeu a tempo. Tente de novo." : "Não foi possível falar com o PlugNotas (rede). Tente de novo.", 504);
  }
  const corpo = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, corpo, token };
}

/** Erro do PlugNotas em português, sem o token; as frases prontas da NFS-e viram NF-e */
const falha = (r: { status: number; corpo: unknown; token: string }) =>
  new ErroPlugNotas(semSegredos(mensagemErroPlugNotas(r.status, r.corpo).replace(/NFS-e/g, "NF-e"), [r.token]), r.status >= 500 ? 502 : 422);

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const txt = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** CNPJs já ligados para NF-e neste processo (o PATCH é o mesmo toda vez: não precisa repetir a cada nota) */
const ligados = new Map<string, number>();
const LIGADO_POR_MS = 6 * 60 * 60 * 1000;

/**
 * Liga a NF-e no emitente que a NFS-e já cadastrou no PlugNotas (homologação, sem e-mail automático: o Frivo manda
 * o e-mail no PR4) e grava a inscrição estadual, que a NF-e exige. A numeração não vai: o Frivo manda série e número
 * em cada nota.
 */
export async function ligarNfeNoEmitente(cnpj: string, inscricaoEstadual: string): Promise<void> {
  const ate = ligados.get(cnpj);
  if (ate && ate > Date.now()) return;
  const r = await chamar(`/empresa/${encodeURIComponent(cnpj)}`, {
    method: "PATCH",
    json: { inscricaoEstadual, nfe: { ativo: true, tipoContrato: 0, config: { producao: false, email: { envio: false } } } },
  });
  if (!r.ok) throw falha(r);
  ligados.set(cnpj, Date.now() + LIGADO_POR_MS);
}

/** Só para os testes: esquece os emitentes já ligados */
export const esquecerEmitentesLigados = () => ligados.clear();

/**
 * Envia UMA NF-e (o POST /nfe recebe um array). Devolve o id dela no PlugNotas e o protocolo do lote.
 * Recusa de validação = ErroPlugNotas 422 (com os campos); sem resposta/5xx = `incerto` (pode ter chegado: a consulta
 * pelo idIntegracao decide). Duplicidade (409) = a nota já está lá: devolve o id que o PlugNotas informou.
 */
export async function emitirNfe(nota: { idIntegracao: string }): Promise<{ id: string; protocolo: string | null }> {
  const r = await chamar("/nfe", { method: "POST", json: [nota] });
  if (r.status === 409) {
    const atual = obj(obj(obj(obj(r.corpo)?.error)?.data)?.current);
    const id = txt(atual?.id);
    if (id) return { id, protocolo: null };
  }
  if (!r.ok) throw falha(r);
  const c = obj(r.corpo);
  const docs = Array.isArray(c?.documents) ? (c!.documents as unknown[]).map(obj) : [];
  const doc = docs.find((d) => txt(d?.idIntegracao) === nota.idIntegracao) ?? docs[0];
  const id = txt(doc?.id);
  if (!id) throw new ErroPlugNotas("O PlugNotas recebeu o envio mas não devolveu o identificador da nota. Consulte antes de reenviar.", 502);
  return { id, protocolo: txt(c?.protocol) || null };
}

/** Situação da NF-e pelo id do PlugNotas ou pelo nosso idIntegracao (+ CNPJ do emitente). null = não existe lá */
export async function consultarNfe(ref: { id?: string | null; idIntegracao: string; cnpj: string }): Promise<Record<string, unknown> | null> {
  const caminho = ref.id
    ? `/nfe/${encodeURIComponent(ref.id)}/resumo`
    : `/nfe/${encodeURIComponent(ref.cnpj)}/${encodeURIComponent(ref.idIntegracao)}/resumo`;
  const r = await chamar(caminho, { method: "GET" });
  if (r.status === 404) return null;
  if (!r.ok) throw falha(r);
  const lista = Array.isArray(r.corpo) ? r.corpo : [r.corpo];
  return lista.map(obj).find((d) => d && (!ref.id || txt(d.id) === ref.id)) ?? obj(lista[0]);
}

/* ───────── Cancelamento e carta de correção (PR4) ───────── */

export interface SituacaoEvento {
  status: "CONCLUIDO" | "REJEITADO" | "PROCESSANDO"; protocolo: string | null; motivo: string | null; data: string | null; sequencia: number | null;
  /** O texto que o PlugNotas tem (a correção ou a justificativa): diz se a resposta é do pedido que fizemos */
  texto: string | null;
}

/** O status que o PlugNotas devolve para o evento (cancelamento ou CC-e) */
function situacaoDoEvento(corpo: unknown): SituacaoEvento {
  const d = obj(obj(corpo)?.data) ?? obj(corpo);
  const st = txt(d?.status).toUpperCase();
  const status = st === "CONCLUIDO" ? "CONCLUIDO" : st === "REJEITADO" || st === "ERRO" ? "REJEITADO" : "PROCESSANDO";
  const motivo = txt(d?.mensagemErro) || txt(d?.respostaSefaz) || txt(obj(corpo)?.message);
  const seq = Number(txt(d?.numeroSequencia));
  return {
    status, protocolo: txt(d?.protocolo) || null, motivo: motivo || null, data: txt(d?.date) || null, sequencia: Number.isFinite(seq) && seq > 0 ? seq : null,
    texto: txt(d?.correcao) || txt(d?.justificativa) || null,
  };
}

/** Pede o cancelamento da NF-e autorizada (justificativa de 15 a 255 caracteres). A SEFAZ responde depois: consulte. */
export async function cancelarNfe(id: string, justificativa: string): Promise<void> {
  const r = await chamar(`/nfe/${encodeURIComponent(id)}/cancelamento`, { method: "POST", json: { justificativa } });
  if (!r.ok) throw falha(r);
}

/** Situação do pedido de cancelamento. null = não há pedido lá */
export async function situacaoCancelamentoNfe(id: string): Promise<SituacaoEvento | null> {
  const r = await chamar(`/nfe/${encodeURIComponent(id)}/cancelamento/status`, { method: "GET" });
  if (r.status === 404) return null;
  if (!r.ok) throw falha(r);
  return situacaoDoEvento(r.corpo);
}

/** Envia a carta de correção (texto de 15 a 1.000 caracteres; a nova substitui a anterior). Devolve o protocolo. */
export async function corrigirNfe(id: string, correcao: string): Promise<{ protocolo: string | null }> {
  const r = await chamar(`/nfe/${encodeURIComponent(id)}/cce`, { method: "POST", json: { correcao } });
  if (!r.ok) throw falha(r);
  return { protocolo: txt(obj(obj(r.corpo)?.data)?.protocolo) || null };
}

/** Situação da última carta de correção da nota. null = não há carta lá */
export async function situacaoCorrecaoNfe(id: string): Promise<SituacaoEvento | null> {
  const r = await chamar(`/nfe/${encodeURIComponent(id)}/cce/status`, { method: "GET" });
  if (r.status === 404) return null;
  if (!r.ok) throw falha(r);
  return situacaoDoEvento(r.corpo);
}

/* ───────── Arquivos e e-mail (PR5) ───────── */

/** Limite do arquivo baixado (um DANFE tem dezenas de KB) */
export const MAX_ARQUIVO_NFE = 10 * 1024 * 1024;
const CAMINHO_ARQUIVO: Record<"pdf" | "xml" | "cancelamento-xml" | "cce-pdf" | "cce-xml", (id: string) => string> = {
  pdf: (id) => `/nfe/${id}/pdf`,
  xml: (id) => `/nfe/${id}/xml`,
  "cancelamento-xml": (id) => `/nfe/${id}/cancelamento/xml`,
  "cce-pdf": (id) => `/nfe/${id}/cce/pdf`,
  "cce-xml": (id) => `/nfe/${id}/cce/xml`,
};

/**
 * O arquivo da nota em bytes, para a tela baixar pelo nosso servidor (o endereço do PlugNotas exige o token).
 * 202 = o PlugNotas ainda está gerando: erro que pede para tentar de novo.
 */
export async function baixarArquivoNfe(id: string, tipo: keyof typeof CAMINHO_ARQUIVO): Promise<{ bytes: Uint8Array; contentType: string }> {
  const { base, token } = conexao();
  const pdf = tipo.endsWith("pdf");
  let res: Response;
  try {
    res = await fetch(`${base}${CAMINHO_ARQUIVO[tipo](encodeURIComponent(id))}`, {
      method: "GET", headers: { "x-api-key": token, Accept: pdf ? "application/pdf" : "application/xml" },
      signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", redirect: "error",
    });
  } catch (e) {
    const tempo = (e as Error)?.name === "TimeoutError";
    throw new ErroPlugNotas(tempo ? "O PlugNotas não respondeu a tempo. Tente de novo." : "Não foi possível falar com o PlugNotas (rede). Tente de novo.", 504);
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (res.status === 202) throw new ErroPlugNotas("O PlugNotas ainda está gerando o arquivo. Tente de novo em alguns segundos.", 503);
  const certo = pdf ? /^application\/pdf/i.test(contentType) : /(\/|\+)xml/i.test(contentType);
  if (!res.ok || !certo) {
    const corpo = await res.json().catch(() => null);
    throw falha({ status: res.ok ? 502 : res.status, corpo, token });
  }
  if (Number(res.headers.get("content-length") ?? 0) > MAX_ARQUIVO_NFE) throw new ErroPlugNotas("O arquivo da nota veio grande demais.", 502);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_ARQUIVO_NFE) throw new ErroPlugNotas("O arquivo da nota veio grande demais.", 502);
  return { bytes, contentType: pdf ? "application/pdf" : "application/xml" };
}

/** Envia o DANFE e o XML da nota aos e-mails pelo PlugNotas */
export async function enviarEmailNfe(id: string, destinatarios: string[]): Promise<void> {
  const r = await chamar(`/nfe/${encodeURIComponent(id)}/email`, { method: "POST", json: { destinatarios } });
  if (!r.ok) throw falha(r);
}

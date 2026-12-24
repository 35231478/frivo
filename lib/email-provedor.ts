/**
 * O ÚNICO caminho até o provedor de e-mail (Resend), com o provedor lento, fora do ar ou no limite:
 *  - PRAZO: a biblioteca não tem prazo nenhum. Com o provedor lento, a tela ficava girando e a rotina gastava o tempo
 *    dela inteiro numa mensagem só. Aqui a tentativa é encerrada, e a mensagem com anexo tem mais tempo;
 *  - DE NOVO, SEM REPETIR: sem resposta, tenta mais uma vez com a MESMA chave. Se a primeira tinha sido aceita, o
 *    provedor só confirma, e o cliente recebe um e-mail;
 *  - LIMITE POR SEGUNDO: a rotina que manda muitos espera o tempo que o provedor pede e segue, em vez de perder a mensagem;
 *  - a frase é em português e diz o que fazer: a do provedor vem em inglês.
 */
import { randomUUID } from "node:crypto";
import { Resend } from "resend";

export const PRAZO_MS = 12_000;
/** O anexo sobe junto na mesma chamada */
export const PRAZO_COM_ANEXO_MS = 30_000;
/** Quanto espera quando o provedor pede para ir mais devagar (o limite dele é por segundo) */
export const ESPERA_LIMITE_MS = 1_200;
const VEZES_NO_LIMITE = 8;
/** O total de espera de uma mensagem: a rotina para de começar envio 70 s antes do limite da função */
const ESPERA_TOTAL_MS = 15_000;

export const MSG_CORREIO_SEM_RESPOSTA = "O serviço de e-mail está fora do ar ou lento. Tente de novo em alguns minutos.";
/** Todos os envios caíram por falta de resposta: quem marcou "avisado" devolve a marca, e a rotina manda na rodada seguinte */
export const soCorreioForaDoAr = (envios: { ok: boolean; erro?: string }[]) => envios.length > 0 && envios.every((r) => !r.ok) && envios.some((r) => r.erro === MSG_CORREIO_SEM_RESPOSTA);
const MSG_NAO_ENVIADO = "E-mail não enviado. Tente de novo.";

/** As recusas que o provedor nomeia. O que não está aqui segue com o texto do provedor (o suporte precisa dele) */
const FRASES: Record<string, string> = {
  application_error: MSG_CORREIO_SEM_RESPOSTA,
  internal_server_error: MSG_CORREIO_SEM_RESPOSTA,
  concurrent_idempotent_requests: MSG_CORREIO_SEM_RESPOSTA,
  invalid_idempotent_request: "Uma tentativa anterior deste e-mail já chegou ao Resend. Confira lá antes de mandar de novo.",
  rate_limit_exceeded: "Muitos e-mails ao mesmo tempo. Tente de novo em alguns minutos.",
  daily_quota_exceeded: "O limite diário de e-mails da conta do Resend acabou. Aguarde até amanhã ou mude o plano no Resend.",
  monthly_quota_exceeded: "O limite mensal de e-mails da conta do Resend acabou. Mude o plano no Resend.",
  missing_api_key: "Credencial do e-mail recusada. Confira a chave em Configurações › E-mail.",
  invalid_api_key: "Credencial do e-mail recusada. Confira a chave em Configurações › E-mail.",
  restricted_api_key: "A credencial do e-mail não permite enviar. Confira a chave em Configurações › E-mail.",
};
const SEM_RESPOSTA = new Set(["application_error", "internal_server_error", "concurrent_idempotent_requests"]);

type ErroProvedor = { name?: string; message?: string; /** O que o provedor pediu para esperar */ esperaMs?: number };
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function mandarPeloProvedor(chaveApi: string, mensagem: Record<string, unknown>, chaveUnica: string = randomUUID()): Promise<{ ok: true; id?: string } | { ok: false; erro: string }> {
  const prazo = Array.isArray(mensagem.attachments) && mensagem.attachments.length ? PRAZO_COM_ANEXO_MS : PRAZO_MS;
  /** O código do envio no provedor: com ele dá para perguntar depois se o e-mail voltou */
  let id: string | undefined;
  const mandar = async (): Promise<ErroProvedor | null> => {
    // A biblioteca repassa as opções ao fetch: o `signal` encerra a tentativa
    const opcoes = { idempotencyKey: chaveUnica, signal: AbortSignal.timeout(prazo) };
    const r = await new Resend(chaveApi).emails.send(mensagem as never, opcoes as never);
    id = (r as { data?: { id?: string } | null } | null)?.data?.id;
    const { error, headers } = (r ?? {}) as { error?: ErroProvedor | null; headers?: Record<string, string> | null };
    return error ? { ...error, esperaMs: Number(headers?.["retry-after"]) * 1000 || undefined } : null;
  };
  try {
    let erro = await mandar();
    for (let i = 1, total = 0; erro?.name === "rate_limit_exceeded" && i < VEZES_NO_LIMITE; i++) {
      // O acaso no fim espalha os que foram recusados juntos
      const ms = (erro.esperaMs ?? ESPERA_LIMITE_MS) + Math.random() * 300;
      if ((total += ms) > ESPERA_TOTAL_MS) break;
      await esperar(ms);
      erro = await mandar();
    }
    if (erro && SEM_RESPOSTA.has(erro.name ?? "")) erro = await mandar();
    return erro ? { ok: false, erro: FRASES[erro.name ?? ""] ?? erro.message ?? MSG_NAO_ENVIADO } : { ok: true, id };
  } catch (e) {
    return { ok: false, erro: (e as Error)?.message || MSG_NAO_ENVIADO };
  }
}

/**
 * O que aconteceu com um envio (o `last_event` do Resend). A resposta dele traz o e-mail inteiro: só o evento sai daqui.
 * `semAcesso`: a chave é só de envio. `naoExiste`: a conta do Resend não tem este envio.
 */
export async function consultarNoProvedor(chaveApi: string, id: string): Promise<{ ok: true; evento: string | null } | { ok: false; erro: string; semAcesso?: boolean; naoExiste?: boolean }> {
  const falha = (erro: string) => ({ ok: false as const, erro });
  const consultar = async () => {
    let relogio: ReturnType<typeof setTimeout> | undefined;
    // A consulta da biblioteca não aceita prazo: quem espera é que desiste
    const prazo = new Promise<{ data: null; error: ErroProvedor }>((r) => { relogio = setTimeout(() => r({ data: null, error: { name: "application_error" } }), PRAZO_MS); });
    try { return await Promise.race([new Resend(chaveApi).emails.get(id), prazo]); } finally { clearTimeout(relogio); }
  };
  try {
    let r = await consultar();
    for (let i = 1; r.error?.name === "rate_limit_exceeded" && i < VEZES_NO_LIMITE; i++) { await esperar(ESPERA_LIMITE_MS); r = await consultar(); }
    const nome = r.error?.name;
    if (!r.error) return { ok: true, evento: r.data?.last_event ?? null };
    if (nome === "restricted_api_key") return { ...falha(FRASES.restricted_api_key), semAcesso: true };
    if (nome === "not_found") return { ...falha("Envio não encontrado no Resend."), naoExiste: true };
    return falha(FRASES[nome ?? ""] ?? r.error.message ?? MSG_CORREIO_SEM_RESPOSTA);
  } catch {
    return falha(MSG_CORREIO_SEM_RESPOSTA);
  }
}

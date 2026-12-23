/**
 * Push no NAVEGADOR (cliente): o estado deste aparelho, ativar e desativar. A chave pública vem do servidor
 * (/api/push/chave, lida do ambiente na hora); sem as chaves no servidor, `ligadoNoServidor` é false e a tela
 * nem oferece ativar. Ativar = pedir a permissão do aparelho, inscrever no service worker e gravar a inscrição.
 */
import { precisaInstalarNoIphone } from "@/lib/push/tipos";

export function pushSuportado(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** O app está aberto como app instalado (tela de início), não na aba do navegador */
export function appInstalado(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function base64ParaBytes(base64: string): Uint8Array {
  const b64 = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from([...atob(b64)].map((c) => c.charCodeAt(0)));
}

/** Bytes → base64url sem "=" (o formato da chave VAPID pública) */
export function bytesParaBase64Url(bytes: ArrayBuffer | Uint8Array | null | undefined): string | null {
  if (!bytes) return null;
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!u.length) return null;
  return btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * HOTFIX push: a inscrição do navegador foi feita com ESTA chave do servidor? Inscrição feita com outra chave (as
 * chaves foram trocadas, ou o aparelho se inscreveu num ambiente de teste) é recusada pelo serviço de push com 403 —
 * antes ela era reaproveitada e o aviso sumia sem erro.
 */
export function mesmaChave(sub: { options?: { applicationServerKey?: ArrayBuffer | null } } | null | undefined, chave: string): boolean {
  const usada = bytesParaBase64Url(sub?.options?.applicationServerKey ?? null);
  return !!usada && usada === chave.replace(/=+$/, "");
}

/** Desligado aqui pela pessoa (ou revogado de longe): a conferência automática não religa, só o botão "Ativar" */
const MARCA_DESATIVADO = "frivo:push-desativado";
/** De quem é a inscrição já conferida nesta aba (components/push/sincronizar-push) */
export const MARCA_SINCRONIZADO = "frivo:push-sincronizado";
const desativadoAqui = () => { try { return localStorage.getItem(MARCA_DESATIVADO) !== null; } catch { return false; } };
function marcarDesativado(sim: boolean) {
  try { if (sim) localStorage.setItem(MARCA_DESATIVADO, "1"); else localStorage.removeItem(MARCA_DESATIVADO); } catch { /* sem armazenamento: segue */ }
}

export type EstadoPush =
  | { situacao: "desligado" }            // o servidor não tem as chaves: nada a oferecer
  | { situacao: "sem-suporte" }          // navegador antigo
  | { situacao: "instalar-iphone" }      // iPhone fora da tela de início: só a orientação
  | { situacao: "bloqueado" }            // a pessoa negou a permissão no aparelho
  | { situacao: "inativo"; chave: string }
  | { situacao: "ativo"; chave: string; endpoint: string };

/** A resposta do servidor; `respondeu` = false quando a rede ou o servidor falhou (aí não vale guardar) */
async function buscarChave(): Promise<{ chave: string | null; respondeu: boolean }> {
  const r = await fetch("/api/push/chave", { cache: "no-store" }).catch(() => null);
  const d = r?.ok ? await r.json().catch(() => null) : null;
  if (!d) return { chave: null, respondeu: false };
  return { chave: d.ligado && typeof d.chave === "string" ? d.chave : null, respondeu: true };
}

let chaveGuardada: Promise<{ chave: string | null; respondeu: boolean }> | null = null;

/**
 * A chave pública do servidor, buscada uma vez por página (g1-05, g4-41: o guia, o cartão e a tela de Avisos pediam
 * cada um a sua, até 5 vezes). Pedidos ao mesmo tempo esperam a mesma busca. Se a busca falhou (sem rede, erro do
 * servidor), nada fica guardado: a próxima chamada pergunta de novo.
 */
export async function chaveDoServidor(): Promise<string | null> {
  const busca = chaveGuardada ?? buscarChave();
  chaveGuardada = busca;
  const { chave, respondeu } = await busca;
  if (!respondeu && chaveGuardada === busca) chaveGuardada = null;
  return chave;
}

/** Só para os testes: esquece a chave guardada */
export function esquecerChaveDoServidor() { chaveGuardada = null; }

/** O service worker pronto, sem esperar para sempre (em desenvolvimento ele fica desligado) */
async function registro(ms = 8000): Promise<ServiceWorkerRegistration | null> {
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

export async function estadoDoAparelho(): Promise<EstadoPush> {
  const chave = await chaveDoServidor();
  if (!chave) return { situacao: "desligado" };
  if (precisaInstalarNoIphone(typeof navigator !== "undefined" ? navigator.userAgent : "", appInstalado())) return { situacao: "instalar-iphone" };
  if (!pushSuportado()) return { situacao: "sem-suporte" };
  if (Notification.permission === "denied") return { situacao: "bloqueado" };
  const reg = await registro(3000);
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  // Inscrição com outra chave não recebe nada: é como se não estivesse ativa (ativar refaz)
  return sub && mesmaChave(sub, chave) ? { situacao: "ativo", chave, endpoint: sub.endpoint } : { situacao: "inativo", chave };
}

/** Grava a inscrição no servidor (a mesma chamada de ativar; o servidor confere a chave) */
async function gravarNoServidor(sub: PushSubscription, chave: string, automatico = false): Promise<Response | null> {
  const json = sub.toJSON();
  return fetch("/api/push/subscribe", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys, userAgent: navigator.userAgent, chave, ...(automatico && { automatico }) }),
  }).catch(() => null);
}

/** A inscrição com a chave ATUAL: reaproveita a que já é dela; a de outra chave sai e nasce outra */
async function inscricaoAtual(reg: ServiceWorkerRegistration, chave: string): Promise<PushSubscription> {
  const atual = await reg.pushManager.getSubscription();
  if (atual && mesmaChave(atual, chave)) return atual;
  if (atual) await atual.unsubscribe().catch(() => false);
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaBytes(chave) as BufferSource });
}

/**
 * HOTFIX push: ao abrir o app (ou o painel), com a permissão JÁ dada, confere a inscrição deste aparelho e grava de
 * novo no servidor — refaz a que estava com outra chave e devolve ao servidor a que ele apagou (o serviço de push
 * recusou). Nunca pede permissão (isso é só no botão "Ativar") nem religa o aparelho que a pessoa desligou. Devolve o que aconteceu, para os testes.
 */
export async function sincronizarAparelho(): Promise<"desligado" | "sem-permissao" | "desativado" | "sincronizado" | "falhou"> {
  if (!pushSuportado()) return "sem-permissao";
  if (Notification.permission !== "granted") return "sem-permissao";
  if (desativadoAqui()) return "desativado";
  const chave = await chaveDoServidor();
  if (!chave) return "desligado";
  const reg = await registro(5000);
  if (!reg) return "falhou";
  try {
    const sub = await inscricaoAtual(reg, chave);
    const res = await gravarNoServidor(sub, chave, true);
    if (res?.status === 409 && (await res.json().catch(() => null))?.revogado) {
      marcarDesativado(true);
      await sub.unsubscribe().catch(() => false);
      return "desativado";
    }
    return res?.ok ? "sincronizado" : "falhou";
  } catch {
    return "falhou";
  }
}

/** Pede a permissão e inscreve ESTE aparelho. Devolve o erro em texto (para a tela) ou null. */
export async function ativarNesteAparelho(chave: string): Promise<string | null> {
  if (!pushSuportado()) return "Este navegador não recebe notificações.";
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") return permissao === "denied" ? "As notificações foram bloqueadas neste aparelho." : "A permissão não foi dada.";
  const reg = await registro();
  if (!reg) return "O serviço do app ainda não está ativo neste aparelho. Recarregue a página e tente de novo.";
  const sub = await inscricaoAtual(reg, chave);
  const res = await gravarNoServidor(sub, chave);
  if (!res?.ok) return (await res?.json().catch(() => null))?.erro ?? "Não foi possível ativar. Tente de novo.";
  marcarDesativado(false);
  return null;
}

/** Desliga ESTE aparelho: cancela a inscrição no navegador e apaga no servidor. */
export async function desativarNesteAparelho(): Promise<void> {
  marcarDesativado(true);
  const reg = pushSuportado() ? await registro(3000) : null;
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return;
  await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => null);
  await sub.unsubscribe().catch(() => false);
}

/**
 * O "Sair": a inscrição deste aparelho sai do nome de quem está saindo (a do navegador fica, para quem entrar depois).
 * Sem permissão dada não há inscrição: sai na hora.
 */
export async function soltarAparelho(): Promise<void> {
  try { sessionStorage.removeItem(MARCA_SINCRONIZADO); } catch { /* ok */ }
  if (!pushSuportado() || Notification.permission !== "granted") return;
  const reg = await registro(1000);
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return;
  await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
}

/** Compat do banner de instalação: depois de instalar, já oferece as notificações (sem chave no servidor, nada). */
export async function solicitarPermissaoEPush(): Promise<boolean> {
  const chave = await chaveDoServidor();
  if (!chave) return false;
  return (await ativarNesteAparelho(chave)) === null;
}

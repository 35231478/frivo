/**
 * O PEDIDO DE INSTALAÇÃO DO NAVEGADOR (Android/Chrome), guardado cedo. O navegador avisa uma vez só, quase sempre ainda
 * no login ou na criação da senha do convite; a troca de tela dali para o app não recarrega a página, e o aviso se
 * perdia: o passo "Instale o app" ficava sem o botão. Um script curto nas telas de entrada e no app guarda o aviso em
 * `window`; quem oferece o botão (o guia do app e a faixa do painel) lê daqui.
 */
export interface EventoInstalar extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

declare global { interface Window { __frivoInstalar?: EventoInstalar | null; __frivoInstalado?: boolean } }

/** Avisa quem está na tela que o pedido chegou, foi usado ou o app foi instalado */
export const EVENTO_INSTALACAO = "frivo:instalacao";

export const SCRIPT_INSTALACAO = "(function(){if(window.__frivoInstalar!==undefined)return;window.__frivoInstalar=null;"
  + `function a(){window.dispatchEvent(new Event(${JSON.stringify(EVENTO_INSTALACAO)}))}`
  + 'window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__frivoInstalar=e;a()});'
  + 'window.addEventListener("appinstalled",function(){window.__frivoInstalar=null;window.__frivoInstalado=true;a()})})()';

/** O pedido guardado (null: o navegador não ofereceu, ou já foi usado) */
export const pedidoDeInstalacao = (): EventoInstalar | null => (typeof window === "undefined" ? null : window.__frivoInstalar ?? null);
/** O app foi instalado com esta página aberta (ela continua sendo a aba do navegador) */
export const acabouDeInstalar = (): boolean => typeof window !== "undefined" && window.__frivoInstalado === true;

/** Mostra o pedido (vale uma vez); true = a pessoa aceitou */
export async function pedirInstalacao(): Promise<boolean> {
  const evento = pedidoDeInstalacao();
  if (!evento) return false;
  await evento.prompt();
  const { outcome } = await evento.userChoice.catch(() => ({ outcome: "dismissed" as const }));
  window.__frivoInstalar = null;
  if (outcome === "accepted") window.__frivoInstalado = true;
  window.dispatchEvent(new Event(EVENTO_INSTALACAO));
  return outcome === "accepted";
}

export function aoMudarInstalacao(fazer: () => void): () => void {
  window.addEventListener(EVENTO_INSTALACAO, fazer);
  return () => window.removeEventListener(EVENTO_INSTALACAO, fazer);
}

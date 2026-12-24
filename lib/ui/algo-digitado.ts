/**
 * Há algo digitado e ainda não salvo na tela? Um lugar só, para quem recarrega ou troca a página por conta própria
 * (sessão vencida, volta da conexão) não apagar o que a pessoa preencheu, na página, na gaveta ou na janela.
 *
 * Conta o que se digita ou muda em qualquer campo. Não contam as buscas nem o que estiver em [data-sem-aviso]. Deixa de
 * contar ao trocar de tela, no aviso de formulário salvo e quando o formulário (ou a janela dele) sai da página.
 */
import { EVENTO_FORMULARIO_SALVO } from "@/lib/ui/sair-sem-salvar";

/** A sessão acabou com algo digitado na tela: components/acesso/entrar-de-novo abre a entrada por cima */
export const EVENTO_SESSAO_VENCIDA = "frivo:sessao-vencida";

/** Os formulários (ou janelas) em que se digitou: a janela fechada depois de salvar não conta mais */
const comDigitacao = new Set<Element>();
export function algoDigitado(): boolean {
  for (const el of comDigitacao) if (!el.isConnected) comDigitacao.delete(el);
  return comDigitacao.size > 0;
}
export const esquecerDigitado = () => comDigitacao.clear();

function mudou(ev: Event) {
  const alvo = ev.target as HTMLElement | null;
  if (!alvo?.matches?.("input, textarea, select, [contenteditable]") && !alvo?.isContentEditable) return;
  if (alvo.matches?.('input[type="search"], [role="searchbox"]') || alvo.closest?.("[data-sem-aviso]")) return;
  comDigitacao.add(alvo.closest?.('[role="dialog"], form') ?? alvo.closest?.("main") ?? alvo);
}

/** Liga o vigia no documento; devolve o que desliga */
export function vigiarDigitacao(): () => void {
  document.addEventListener("input", mudou, true);
  document.addEventListener("change", mudou, true);
  window.addEventListener(EVENTO_FORMULARIO_SALVO, esquecerDigitado);
  return () => {
    document.removeEventListener("input", mudou, true);
    document.removeEventListener("change", mudou, true);
    window.removeEventListener(EVENTO_FORMULARIO_SALVO, esquecerDigitado);
  };
}

/** A resposta é de uma API do escritório? (a entrada, o portal, os links públicos e o app têm o aviso deles) */
export function apiDoEscritorio(endereco: string, origem: string): boolean {
  try {
    const u = new URL(endereco, origem);
    return u.origin === origem && u.pathname.startsWith("/api/") && !/^\/api\/(auth|portal|portal-auth|publico|tecnico|qr)(\/|$)/.test(u.pathname);
  } catch { return false; }
}

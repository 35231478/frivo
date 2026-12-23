/**
 * D15 — "com alteração não salva, pergunta": a camada (modal, gaveta) sabe sozinha se a pessoa mexeu em algo dentro
 * dela — conta o que é digitado ou mudado no painel (como o aviso de sair sem salvar dos formulários; o que estiver em
 * [data-sem-aviso] e as buscas não contam). O voltar do aparelho, o Esc, o clique fora e o X, então, perguntam antes de
 * fechar; sem mexer, fecham direto.
 */
import { cancelarConfirmacao, confirmar } from "@/components/ui/avisos";
import { TEXTO_SAIR_SEM_SALVAR } from "@/lib/ui/sair-sem-salvar";

export function vigiarAlteracoes(painel: () => HTMLElement | null): {
  podeSair: () => boolean | Promise<boolean>;
  /** O Esc, o clique fora e o X: sem texto digitado, true; com texto, a pergunta "Sair sem salvar?" */
  perguntarAoFechar: () => boolean | Promise<boolean>;
  /** Algum texto foi digitado dentro da camada */
  alterado: () => boolean;
  cancelarPergunta: () => void;
  parar: () => void;
} {
  let sujo = false;
  // Texto digitado (caixa de texto, área de texto, conteúdo editável): é ele que o Esc, o clique fora e o X protegem.
  // Marcar uma caixa ou trocar uma opção não conta: não se perde nada digitado.
  let digitado = false;
  // No documento (o painel pode montar depois da camada abrir: a gaveta anima), conferindo se foi dentro dele
  const mudou = (ev: Event) => {
    const alvo = ev.target as HTMLElement | null;
    const p = painel();
    if (!alvo || !p || !p.contains(alvo) || alvo.closest?.("[data-sem-aviso]")) return;
    // Uma busca (filtrar uma lista dentro da janela) não é dado digitado
    if (alvo.matches?.('input[type="search"], [role="searchbox"]')) return;
    sujo = true;
    if (ev.type === "input" && (alvo.isContentEditable || alvo.tagName === "TEXTAREA" || (alvo.tagName === "INPUT" && !/^(checkbox|radio|range|color|file|button|submit|reset)$/i.test((alvo as HTMLInputElement).type)))) digitado = true;
  };
  document.addEventListener("input", mudou, true);
  document.addEventListener("change", mudou, true);
  return {
    // A pergunta não ganha entrada própria no histórico: o voltar com ela na tela é "continuar" (cancelarPergunta)
    podeSair: () => !sujo || confirmar({ ...TEXTO_SAIR_SEM_SALVAR, perigo: true, semVoltar: true }),
    perguntarAoFechar: () => !digitado || confirmar({ ...TEXTO_SAIR_SEM_SALVAR, perigo: true }),
    alterado: () => digitado,
    cancelarPergunta: () => cancelarConfirmacao(),
    parar: () => { document.removeEventListener("input", mudou, true); document.removeEventListener("change", mudou, true); },
  };
}

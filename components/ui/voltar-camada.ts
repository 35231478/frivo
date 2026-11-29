/**
 * D15 — "com alteração não salva, pergunta": a camada (modal, gaveta) sabe sozinha se a pessoa mexeu em algo dentro
 * dela — conta o que é digitado ou mudado no painel (como o aviso de sair sem salvar dos formulários; o que estiver em
 * [data-sem-aviso] não conta). O voltar do aparelho, então, pergunta antes de fechar; sem mexer, fecha direto.
 */
import { cancelarConfirmacao, confirmar } from "@/components/ui/avisos";
import { TEXTO_SAIR_SEM_SALVAR } from "@/lib/ui/sair-sem-salvar";

export function vigiarAlteracoes(painel: () => HTMLElement | null): { podeSair: () => boolean | Promise<boolean>; cancelarPergunta: () => void; parar: () => void } {
  let sujo = false;
  // No documento (o painel pode montar depois da camada abrir: a gaveta anima), conferindo se foi dentro dele
  const mudou = (ev: Event) => {
    const alvo = ev.target as HTMLElement | null;
    const p = painel();
    if (!alvo || !p || !p.contains(alvo) || alvo.closest?.("[data-sem-aviso]")) return;
    sujo = true;
  };
  document.addEventListener("input", mudou, true);
  document.addEventListener("change", mudou, true);
  return {
    // A pergunta não ganha entrada própria no histórico: o voltar com ela na tela é "continuar" (cancelarPergunta)
    podeSair: () => !sujo || confirmar({ ...TEXTO_SAIR_SEM_SALVAR, perigo: true, semVoltar: true }),
    cancelarPergunta: () => cancelarConfirmacao(),
    parar: () => { document.removeEventListener("input", mudou, true); document.removeEventListener("change", mudou, true); },
  };
}

"use client";

/**
 * Fechar o painel do lançamento volta uma entrada no histórico (history.back(), em use-detalhe-na-url). O popstate
 * que vem depois faz o Next restaurar a página daquela entrada como estava ANTES da ação: um router.refresh()
 * chamado no mesmo clique (recebimento, pagamento, edição) era descartado e a lista ficava parada até recarregar
 * (varredura 16/12). Quem fecha avisa com `marcarVoltando()`; quem atualiza chama `depoisDoVoltar(...)`, que roda
 * na hora quando não há volta em curso e, havendo, logo depois do popstate.
 */
let voltando = false;
let pendentes: (() => void)[] = [];

function soltar() {
  if (!voltando) return;
  voltando = false;
  const fila = pendentes;
  pendentes = [];
  for (const fn of fila) fn();
}

export function marcarVoltando() {
  voltando = true;
  window.addEventListener("popstate", soltar, { once: true });
  // Se o popstate não vier (histórico vazio, navegador sem suporte), a atualização sai assim mesmo
  window.setTimeout(soltar, 1500);
}

export function depoisDoVoltar(fn: () => void) {
  if (voltando) pendentes.push(fn);
  else fn();
}

// @vitest-environment happy-dom
/**
 * Importações › Anexar e informar pagamento (auditoria, linha 255): o clique leva a ?conta=ID&painel=pagar, e a lista monta
 * antes de o Next trocar o endereço. O painel abria só ao recarregar a página.
 */
import { afterEach, expect, it } from "vitest";
import { act, createElement, useInsertionEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useDetalheNaUrl } from "@/components/financeiro/detalhe/use-detalhe-na-url";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let raiz: Root | null = null;
afterEach(() => { act(() => raiz?.unmount()); raiz = null; });

/** Monta a tela com a conta lida pelo servidor; `destino`: o endereço que o roteador grava depois de montar */
function abrir(inicial: string | null, de: string, destino: string) {
  window.history.replaceState({}, "", de);
  let visto: ReturnType<typeof useDetalheNaUrl> | undefined;
  const Tela = () => { visto = useDetalheNaUrl({ inicial }); return null; };
  const Roteador = () => { useInsertionEffect(() => { window.history.pushState({}, "", destino); }, []); return createElement(Tela); };
  raiz = createRoot(document.createElement("div"));
  act(() => raiz!.render(createElement(Roteador)));
  return () => visto!;
}

it("o clique que leva ao pagamento abre o Informar pagamento, sem recarregar", () => {
  const tela = abrir("c1", "/financeiro/importacoes", "/financeiro/contas-pagar?conta=c1&painel=pagar");
  expect(tela()).toMatchObject({ id: "c1", painel: "pagar" });
  // Fechar volta um nível: o detalhe continua aberto
  act(() => tela().fecharPainel());
  expect(tela()).toMatchObject({ id: "c1", painel: null });
  expect(window.location.search).toBe("?conta=c1");
});

it("sem conta aberta ou sem painel no endereço, nada abre por cima", () => {
  expect(abrir(null, "/", "/financeiro/contas-pagar?painel=pagar")()).toMatchObject({ id: null, painel: null });
  act(() => raiz?.unmount());
  expect(abrir("c1", "/", "/financeiro/contas-pagar?conta=c1")()).toMatchObject({ id: "c1", painel: null });
});

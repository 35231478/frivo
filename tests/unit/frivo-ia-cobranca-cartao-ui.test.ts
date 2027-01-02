// @vitest-environment happy-dom
/** Cobrança de vários clientes no cartão: um link por mensagem de WhatsApp, só depois do Confirmar, e nenhum endereço de fora */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CartaoPropostaIA } from "@/components/ia/cartao-proposta-ia";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { permissoesTotais } from "@/lib/permissoes";
import { propostaValida } from "@/lib/ia/proposta";
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const PROPOSTA = { tipo: "lembrete_cobranca", titulo: "Lembrete de cobrança", token: "selo", linhas: ["Santa Clara: R$ 3.200,00, WhatsApp (62) 99111-0001", "Pão Quente: R$ 450,00, WhatsApp (62) 99111-0002"], avisos: [] };
const FEITO = { texto: "2 mensagens prontas: cada uma sai quando for enviada.", mensagens: [
  { rotulo: "Abrir o WhatsApp: Santa Clara", url: "https://wa.me/5562991110001?text=Oi" }, { rotulo: "Abrir o WhatsApp: Pão Quente", url: "https://wa.me/5562991110002?text=Oi" },
  { rotulo: "Endereço de fora", url: "https://exemplo.test/x" },
] };
let caixa: HTMLDivElement, root: Root;
beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ feito: FEITO }), { status: 200 })));
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const links = () => [...caixa.querySelectorAll<HTMLAnchorElement>("[data-abrir-mensagem]")].map((a) => [a.textContent, a.href]);
function Tela() {
  const [p, setP] = useState<any>(propostaValida(PROPOSTA));
  return createElement(CartaoPropostaIA, { proposta: p, aoMudar: (desfecho: any) => setP((x: any) => ({ ...x, desfecho })) });
}

describe("Cobrança de vários clientes no cartão", () => {
  it("valor e destinatário aparecem antes; os links, só depois do Confirmar", async () => {
    await act(async () => { root.render(createElement(ModulosProvider, { desligados: [], children: createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(Tela) } as any) } as any)); });
    for (const l of PROPOSTA.linhas) expect(caixa.textContent).toContain(l);
    expect(links()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-confirmar-proposta]")!.click(); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
    expect(links()).toEqual(FEITO.mensagens.slice(0, 2).map((m) => [m.rotulo, m.url]));
  });
});

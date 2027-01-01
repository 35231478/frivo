// @vitest-environment happy-dom
/** Memória da empresa no cartão do chat: a regra usada aparece antes de confirmar; a pergunta, depois; só a resposta da pessoa chama a API */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CartaoPropostaIA } from "@/components/ia/cartao-proposta-ia";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { permissoesTotais } from "@/lib/permissoes";
import { feitoValido, propostaValida } from "@/lib/ia/proposta";
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const PERGUNTA = { tipo: "equipe", gatilho: "cliente:c1", texto: "Usar Equipe Norte nas próximas OS de Santa Clara?", opcoes: [{ valor: "q-norte", rotulo: "Sim" }] };
const DOIS = { tipo: "vencimento", gatilho: "cliente:c1", texto: "Qual vencimento usar nas próximas faturas de Santa Clara?", opcoes: [{ valor: "dias:20", rotulo: "20 dias depois da fatura" }, { valor: "dia:4", rotulo: "Todo dia 4" }] };
const PROPOSTA = { tipo: "criar_os", titulo: "Nova OS", token: "selo", linhas: ["Cliente: Santa Clara", "Quem executa: Equipe Norte"], avisos: [], aprendidos: ["Equipe Norte (Santa Clara)"] };
let caixa: HTMLDivElement, root: Root, pedidos: [string, unknown][], pergunta: unknown, resposta: { status: number; corpo: unknown }, atual: any;
beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); pedidos = []; pergunta = PERGUNTA; resposta = { status: 200, corpo: { id: "m1" } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    pedidos.push([url, init.body ? JSON.parse(String(init.body)) : null]);
    if (url === "/api/ia/acoes") return new Response(JSON.stringify({ feito: { texto: "OS-205 aberta.", href: "/ordens/os5", ...(pergunta ? { pergunta } : {}) } }), { status: 200 });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
  }));
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const $ = <T extends Element = HTMLElement>(s: string) => caixa.querySelector(s) as T | null;
const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (s: string) => { expect($(s), s).not.toBeNull(); await act(async () => { $(s)!.click(); }); await act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); }); };
function Tela() {
  const [p, setP] = useState<any>(propostaValida(PROPOSTA));
  atual = p;
  return createElement(CartaoPropostaIA, { proposta: p, aoMudar: (desfecho: any) => setP((x: any) => ({ ...x, desfecho })) });
}
const abrir = () => act(async () => { root.render(createElement(ModulosProvider, { desligados: [], children: createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(Tela) }) })); });
const daMemoria = () => pedidos.filter(([u]) => u === "/api/ia/memoria").map(([, c]) => c);

describe("Memória da empresa no cartão", () => {
  it("diz a regra usada antes de confirmar; depois de confirmado, pergunta e grava só com o Sim", async () => {
    await abrir();
    expect(txt($("[data-aprendidos]"))).toBe("Memória da empresa: Equipe Norte (Santa Clara)");
    expect($("[data-pergunta-memoria]")).toBeNull();
    await clicar("[data-confirmar-proposta]");
    expect($("[data-aprendidos]")).toBeNull();
    expect(txt($("[data-pergunta-memoria]"))).toBe("Usar Equipe Norte nas próximas OS de Santa Clara?SimNão");
    expect(daMemoria()).toEqual([]);
    await clicar("[data-resposta-memoria='q-norte']");
    expect(daMemoria()).toEqual([{ tipo: "equipe", gatilho: "cliente:c1", valor: "q-norte" }]);
    expect($("[data-pergunta-memoria]")).toBeNull();
    expect(txt($("[data-memoria-respondida]"))).toBe("Regra gravada na Memória da empresa.");
    // A conversa guardada volta com a resposta, sem perguntar de novo
    expect(feitoValido(JSON.parse(JSON.stringify(atual.desfecho.feito)))!.pergunta!.resposta).toBe("Regra gravada na Memória da empresa.");
  });
  it("dois vencimentos possíveis: um botão para cada, e o Não vale para os dois", async () => {
    pergunta = DOIS;
    await abrir(); await clicar("[data-confirmar-proposta]");
    expect([...caixa.querySelectorAll("[data-resposta-memoria]")].map(txt)).toEqual(["20 dias depois da fatura", "Todo dia 4", "Não"]);
    await clicar("[data-resposta-memoria=nao]");
    expect(daMemoria()).toEqual([{ tipo: "vencimento", gatilho: "cliente:c1", valor: null }]);
    expect(txt($("[data-memoria-respondida]"))).toBe("Regra recusada. A pergunta não se repete.");
  });
  it("sem resposta do servidor, a pergunta fica; a que não vale mais fecha com o motivo", async () => {
    resposta = { status: 503, corpo: { erro: "Não foi possível gravar agora. Tente de novo." } };
    await abrir(); await clicar("[data-confirmar-proposta]"); await clicar("[data-resposta-memoria='q-norte']");
    expect(txt($("[data-erro-memoria]"))).toBe("Não foi possível gravar agora. Tente de novo.");
    expect($("[data-pergunta-memoria]")).not.toBeNull();
    resposta = { status: 409, corpo: { erro: "A pergunta não vale mais. Ela volta na próxima correção igual." } };
    await clicar("[data-resposta-memoria='q-norte']");
    expect(txt($("[data-memoria-respondida]"))).toBe("A pergunta não vale mais. Ela volta na próxima correção igual.");
  });
  it("sem pergunta e com pergunta inválida, o cartão confirmado fica como antes", async () => {
    pergunta = { ...PERGUNTA, tipo: "preco" };
    await abrir(); await clicar("[data-confirmar-proposta]");
    expect(txt(caixa)).toContain("OS-205 aberta.");
    expect($("[data-pergunta-memoria]")).toBeNull();
  });
});

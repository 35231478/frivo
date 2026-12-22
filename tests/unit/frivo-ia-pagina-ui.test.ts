// @vitest-environment happy-dom
/**
 * Frivo IA, Fase 1 — PR4: a página inteira (/frivo-ia, opção de tela inicial). Limpa, sem cara de assistente: sem
 * emoji, sem saudação; as perguntas prontas do dia com o número ao lado; a resposta com a lista clicável; a conversa
 * guardada na aba (abrir um registro e voltar não perde nada). O número das perguntas é provado no PostgreSQL real
 * (frivo-ia-ferramentas-pg › PR4).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const RAIZ = path.resolve(__dirname, "../..");
const ler = (p: string) => readFileSync(path.join(RAIZ, p), "utf8");

const LISTA = {
  titulo: "Contas a receber vencidas", href: "/financeiro/contas-receber?card=VENCIDO&periodo=todos", quantidade: 2, total: 8130,
  unidade: ["conta", "contas"], restantes: 0,
  itens: [{ rotulo: "Hotel Ipê Real", detalhe: "2 contas", valor: 8130, href: "/financeiro/contas-receber?card=VENCIDO&periodo=todos&clienteId=c1" }],
};

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => {
  window.sessionStorage.clear();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  (globalThis as any).fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ resposta: "São 2 contas vencidas, R$ 8.130,00.", ferramentas: ["contas_receber"], listas: [LISTA] }) }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const montar = async (props: Partial<Parameters<typeof ConversaFrivoIA>[0]> = {}) => {
  await act(async () => {
    root.render(createElement(ConversaFrivoIA, {
      pagina: true, guardarEm: "frivo-ia:u1", estado: { disponivel: true, ferramentas: ["contas_receber"] },
      sugestoes: [{ texto: "Quem está com conta vencida?", detalhe: "2 contas · R$ 8.130,00" }, { texto: "Quais OS estão atrasadas?", detalhe: "13 OS" }],
      ...props,
    }));
  });
  await esperar();
};

describe("a página do Frivo IA", () => {
  it("abre com as perguntas prontas do dia, cada uma com o número ao lado, sem saudação e sem consultar a IA", async () => {
    await montar();
    const prontas = [...document.querySelectorAll("[data-pergunta-pronta]")];
    expect(prontas.map((b) => b.textContent)).toEqual(["Quem está com conta vencida?2 contas · R$ 8.130,00", "Quais OS estão atrasadas?13 OS"]);
    expect(caixa.textContent).not.toMatch(/Olá|Bem-vind|Como posso ajudar|assistente/i);
    expect((globalThis as any).fetch).not.toHaveBeenCalled();
  });

  it("clicar numa pergunta pronta pergunta à IA e mostra a resposta com a lista clicável", async () => {
    await montar();
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-pergunta-pronta]")!.click(); });
    await esperar();
    const [url, opcoes] = (globalThis as any).fetch.mock.calls[0];
    expect(url).toBe("/api/ia/chat");
    expect(JSON.parse(opcoes.body)).toEqual({ pergunta: "Quem está com conta vencida?", historico: [] });
    expect(caixa.textContent).toContain("São 2 contas vencidas, R$ 8.130,00.");
    const item = caixa.querySelector<HTMLAnchorElement>("[data-item-lista-ia]")!;
    expect(item.getAttribute("href")).toBe("/financeiro/contas-receber?card=VENCIDO&periodo=todos&clienteId=c1");
    expect(caixa.querySelector("[data-resumo-lista]")!.textContent).toMatch(/^2 contas · R\$\s8\.130,00$/);
    // as perguntas prontas saem depois da primeira pergunta
    expect(caixa.querySelector("[data-perguntas-prontas]")).toBeNull();
  });

  it("a conversa fica guardada na aba: abrir um registro e voltar à página traz a conversa de volta", async () => {
    await montar();
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-pergunta-pronta]")!.click(); });
    await esperar();
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar();
    expect(caixa.textContent).toContain("Quem está com conta vencida?");
    expect(caixa.querySelector("[data-item-lista-ia]")).toBeTruthy();
    // guardada por usuário: outra pessoa na mesma aba não vê
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar({ guardarEm: "frivo-ia:u2" });
    expect(caixa.querySelector("[data-item-lista-ia]")).toBeNull();
  });

  it("indisponível: aviso curto, campo travado, sem perguntas prontas", async () => {
    await montar({ estado: { disponivel: false, ferramentas: [] } });
    expect(caixa.textContent).toContain("O Frivo IA está indisponível no momento.");
    expect(caixa.querySelector("textarea")!.disabled).toBe(true);
    expect(caixa.querySelector("[data-perguntas-prontas]")).toBeNull();
  });

  it("a página: título e linha do que faz, sem emoji, sem brilho; perguntas calculadas no servidor pelas ferramentas", () => {
    const pagina = ler("app/(dashboard)/frivo-ia/page.tsx");
    expect(pagina).toContain("perguntasProntas(ctx)");
    expect(pagina).toContain("Consulta os dados do sistema · só grava com confirmação");
    expect(pagina).not.toMatch(/Sparkles|bg-gradient|\p{Extended_Pictographic}/u);
    expect(pagina).not.toMatch(/ANTHROPIC_API_KEY\}|chave/i);
    expect(ler("components/ia/conversa-frivo-ia.tsx")).not.toMatch(/Sparkles|\p{Extended_Pictographic}/u);
  });
});

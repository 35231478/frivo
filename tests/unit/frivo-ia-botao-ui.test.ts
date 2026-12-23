// @vitest-environment happy-dom
/**
 * Frivo IA na tela.
 *  - IN-08 (varredura 16/12): só aparece com a IA configurada; o servidor manda só o booleano, nunca a chave.
 *  - Decisão do Edione (18/12): volta como um ícone discreto no topo, ao lado de Conversas e do sino (como o
 *    assistente no topo do CA). Nenhum botão flutuante em tela nenhuma; sem brilho, gradiente nem animação;
 *    tooltip "Frivo IA"; o clique abre o mesmo painel. Some com o módulo desligado ou sem permissão
 *    (lib/ia/ferramentas › iaNoTopo, testado em frivo-ia.test.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { FrivoIA } from "@/components/ia/frivo-ia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const RAIZ = path.resolve(__dirname, "../..");
const ler = (p: string) => readFileSync(path.join(RAIZ, p), "utf8");

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  (globalThis as any).fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ disponivel: true, ferramentas: [] }) }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const montar = async () => {
  await act(async () => { root.render(createElement(FrivoIA)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const botao = () => document.querySelector<HTMLButtonElement>('[data-acao="abrir-frivo-ia"]');
const abrir = async () => {
  await act(async () => { botao()!.click(); });
  // A conversa só baixa quando o painel abre: espera ela chegar
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelector("[data-conversa-carregando]")).toBeNull();
  }, { timeout: 30_000 });
};

describe("o ícone do Frivo IA no topo", () => {
  it("é um ícone só, com o tooltip Frivo IA, no lugar onde foi posto (não flutua) e sem alerta aberto, nenhuma contagem", async () => {
    await montar();
    const b = botao()!;
    expect(b).toBeTruthy();
    expect(caixa.contains(b)).toBe(true);
    expect(b.getAttribute("title")).toBe("Frivo IA");
    expect(b.getAttribute("aria-label")).toBe("Frivo IA");
    expect(b.textContent).toBe("");
    expect(b.className).not.toMatch(/\bfixed\b|bottom-|shadow|rounded-full|gradient|animate-/);
    // Antes do clique, só a contagem dos alertas; a conversa e o modelo não são consultados
    expect((globalThis as any).fetch.mock.calls.map((c: any[]) => c[0])).toEqual(["/api/ia/alertas"]);
  });

  it("o clique abre o mesmo painel", async () => {
    await montar();
    await abrir();
    expect(document.querySelector('[data-painel="frivo-ia"]')).toBeTruthy();
    expect(botao()!.getAttribute("aria-expanded")).toBe("true");
  });

  it("o topo desenha o ícone só quando o layout manda (IA configurada e algo que o perfil pode perguntar)", () => {
    const header = ler("components/layout/header.tsx");
    expect(header).toContain("{frivoIA && <FrivoIA />}");
    // ao lado de Conversas e do sino
    expect(header.indexOf("<FrivoIA />")).toBeLessThan(header.indexOf("<IconeConversas />"));
    expect(header.indexOf("<IconeConversas />")).toBeLessThan(header.indexOf("data-botao-sino"));
    const layout = ler("app/(dashboard)/layout.tsx");
    expect(layout).toMatch(/iaNoTopo\(!!process\.env\.ANTHROPIC_API_KEY,/);
    expect(layout).toContain("frivoIA={frivoIA}");
  });

  it("nenhuma outra tela desenha o Frivo IA (sem botão flutuante na lista de OS, no app do técnico nem no portal)", () => {
    const usos: string[] = [];
    const varrer = (dir: string) => {
      for (const n of readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
        const p = path.join(dir, n.name);
        if (n.isDirectory()) { varrer(p); continue; }
        if (p.endsWith(".tsx") && /<FrivoIA\b/.test(readFileSync(path.join(RAIZ, p), "utf8"))) usos.push(p);
      }
    };
    varrer("app"); varrer("components");
    expect(usos).toEqual(["components/layout/header.tsx"]);
  });

  it("18/12 (Visão geral): o painel não traz a IA; a chave nunca vai para a tela", () => {
    const pagina = ler("app/(dashboard)/dashboard/page.tsx");
    expect(pagina).not.toMatch(/FrivoIA/);
    // O servidor só diz se há chave (sim ou não); a chave em si não vai para nenhum componente
    expect(pagina.match(/process\.env\.ANTHROPIC_API_KEY/g)).toHaveLength(1);
    expect(pagina).toContain("iaNoTopo(!!process.env.ANTHROPIC_API_KEY,");
    expect(ler("components/ia/frivo-ia.tsx")).not.toMatch(/ANTHROPIC|process\.env/);
  });
});

describe("anotação do Edione (16/12 e 18/12): sem cara de IA", () => {
  it("o ícone e o painel não usam brilho (Sparkles), gradiente nem animação no ícone", () => {
    const fonte = ler("components/ia/frivo-ia.tsx");
    expect(fonte).not.toMatch(/\bSparkles\b/);
    expect(fonte).not.toMatch(/bg-gradient|bg-linear|\bfrom-[a-z]/);
  });

  it("indisponível: a mensagem não fala de chave nem de fornecedor", async () => {
    (globalThis as any).fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ disponivel: false, ferramentas: [] }) }));
    await montar();
    await abrir();
    const painel = document.querySelector('[data-painel="frivo-ia"]')?.textContent ?? "";
    expect(painel).toContain("O Frivo IA está indisponível no momento.");
    expect(painel).not.toMatch(/Anthropic|chave/i);
  });
});

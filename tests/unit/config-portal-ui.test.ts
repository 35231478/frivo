// @vitest-environment happy-dom
/**
 * Configurações › Portal do cliente (varredura de Configurações, pontas soltas): a tela num DOM de verdade, API simulada.
 *  - salvar avisa com o toast de sempre; erro do servidor e falta de conexão aparecem na tela;
 *  - a leitura falhou: não deixa salvar (salvar regravaria os padrões por cima do que a empresa escolheu);
 *  - quem só visualiza vê tudo travado, sem o botão Salvar;
 *  - a explicação do "pedir confirmação" fica no (i), não solta na tela.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()),
  toast: (m: string) => { avisos.toasts.push(m); },
}));

let root: Root; let caixa: HTMLDivElement;
let leitura: { status: number; corpo: unknown } | "offline";
let gravacao: { status: number; corpo: unknown } | "offline";
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/config/portal-config-client");
}, 120_000);

beforeEach(() => {
  chamadas.length = 0; avisos.toasts = [];
  leitura = { status: 200, corpo: { portalCorPrimaria: "#0e7490", portalBoasVindas: "Olá", portalLogo: null, portalAceiteObrigatorio: true, preventivaToleranciaDias: 5 } };
  gravacao = { status: 200, corpo: {} };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = metodo === "GET" ? leitura : gravacao;
    if (r === "offline") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (s: string) => { const el = $(s); expect(el, s).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const puts = () => chamadas.filter((c) => c.metodo === "PUT" && c.url === "/api/configuracoes");

async function abrir(permissoes: Permissoes = permissoesTotais()) {
  const [{ PermissoesProvider }, { PortalConfigClient }] = await Promise.all([
    import("@/components/providers/permissoes-provider"), import("@/components/config/portal-config-client"),
  ]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(PortalConfigClient) })); });
  await esperar();
}

describe("Configurações › Portal do cliente", () => {
  it("salva os valores lidos e avisa com o toast (não com texto que some sozinho)", async () => {
    await abrir();
    await clicar("[data-salvar-portal]");
    expect(puts()).toHaveLength(1);
    expect(puts()[0].corpo).toMatchObject({ portalCorPrimaria: "#0e7490", portalBoasVindas: "Olá", portalAceiteObrigatorio: true, preventivaToleranciaDias: 5 });
    expect(avisos.toasts).toEqual(["Portal do cliente salvo."]);
    expect($("[data-erro-portal]")).toBeNull();
  });

  it("o servidor recusou: a mensagem dele aparece na tela, sem toast", async () => {
    gravacao = { status: 400, corpo: { erro: "Tolerância acima do máximo." } };
    await abrir();
    await clicar("[data-salvar-portal]");
    expect(texto($("[data-erro-portal]"))).toBe("Tolerância acima do máximo.");
    expect(avisos.toasts).toEqual([]);
  });

  it("limites de vídeo: abre com o da empresa e salva os dois como número", async () => {
    leitura = { status: 200, corpo: { portalVideosPorChamado: 3, portalVideosPorDia: 7 } };
    await abrir();
    expect([$<HTMLInputElement>("[data-videos-chamado]")!.value, $<HTMLInputElement>("[data-videos-dia]")!.value]).toEqual(["3", "7"]);
    await clicar("[data-salvar-portal]");
    expect(puts()[0].corpo).toMatchObject({ portalVideosPorChamado: 3, portalVideosPorDia: 7 });
  });

  it("Voltar ao padrão preenche também os dois limites de vídeo, e só o Salvar grava", async () => {
    leitura = { status: 200, corpo: { portalVideosPorChamado: 3, portalVideosPorDia: 7, preventivaToleranciaDias: 5 } };
    await abrir();
    await clicar("[data-voltar-ao-padrao]");
    expect([$<HTMLInputElement>("[data-videos-chamado]")!.value, $<HTMLInputElement>("[data-videos-dia]")!.value]).toEqual(["5", "10"]);
    expect(puts()).toHaveLength(0);
    await clicar("[data-salvar-portal]");
    expect(puts()[0].corpo).toMatchObject({ portalVideosPorChamado: 5, portalVideosPorDia: 10, preventivaToleranciaDias: 0 });
  });

  it("quem só visualiza vê o que a empresa escolheu, não o padrão", async () => {
    await abrir(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect($<HTMLInputElement>("[data-config-tolerancia-preventiva] input")!.value).toBe("5");
  });

  it("sem conexão ao salvar: avisa (antes ficava mudo)", async () => {
    gravacao = "offline";
    await abrir();
    await clicar("[data-salvar-portal]");
    expect(texto($("[data-erro-portal]"))).toBe("Sem conexão. Tente de novo.");
    expect(($("[data-salvar-portal]") as HTMLButtonElement).disabled).toBe(false); // pode tentar de novo
  });

  it("a leitura falhou: avisa e não deixa salvar (não regrava os padrões por cima)", async () => {
    for (const falha of ["offline", { status: 500, corpo: {} }] as const) {
      leitura = falha;
      await abrir();
      expect(texto($("[data-erro-portal]"))).toContain("Não foi possível carregar a configuração do portal");
      expect(($("[data-salvar-portal]") as HTMLButtonElement).disabled).toBe(true);
      expect(($("[data-portal-config] fieldset") as HTMLFieldSetElement).disabled).toBe(true);
      await act(async () => { ($("[data-salvar-portal]") as HTMLElement).click(); }); await esperar();
      expect(puts()).toHaveLength(0);
      act(() => root.unmount()); caixa.remove();
    }
  });

  it("quem só visualiza: tudo travado, sem Salvar, com o aviso de somente leitura", async () => {
    await abrir(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect($("[data-salvar-portal]")).toBeNull();
    expect($("[data-somente-leitura]")).not.toBeNull();
    expect(($("[data-portal-config] fieldset") as HTMLFieldSetElement).disabled).toBe(true);
  });

  it("a explicação do 'pedir a confirmação' fica no (i), não solta na tela", async () => {
    await abrir();
    expect(texto($("[data-config-aceite]"))).not.toContain("Desligado, o portal só mostra as pendências");
    expect($("[data-config-aceite] button[aria-label^='Ajuda']")).not.toBeNull();
  });
});

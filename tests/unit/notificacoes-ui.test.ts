// @vitest-environment happy-dom
/**
 * O sino e a Central de notificações na tela (comparação com o Field, 15 a 19) e o Ctrl+K da busca (5). O servidor é um
 * substituto; a regra e o banco estão em dif-field-lote1 e dif-field-lote1-pg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {}, replace: vi.fn(), back: () => {} }),
  usePathname: () => caminho.atual, useSearchParams: () => new URLSearchParams(""),
}));

const caminho = vi.hoisted(() => ({ atual: "/x" }));
const HOJE = new Date().toISOString();
const nova = { id: "n1", titulo: "Orçamento aprovado", texto: "Padaria aprovou o ORC-0012", url: "/orcamentos/o1", em: HOJE, lida: false, favorita: false };
const antiga = { id: "n2", titulo: "Chamado novo", texto: "", url: null, em: "2026-01-05T15:30:00Z", lida: true, favorita: true };
let root: Root | undefined;
let gravadas: unknown[] = [];
let falhar = false;
let lista: Record<string, unknown> = {};

beforeEach(() => {
  gravadas = []; falhar = false;
  lista = { itens: [nova, antiga], total: 2, naoLidas: 1, favoritas: 1, temMais: false };
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      if (falhar) return new Response("{}", { status: 500 });
      gravadas.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    }
    if (u.startsWith("/api/notificacoes")) return Response.json(u.includes("aba=favoritas") ? { ...lista, itens: [antiga] } : lista);
    return Response.json({ osSemTecnico: 3, osSemTecnicoId: "os1", total: 3, totalGeral: 3, lidos: [], notificacoes: lista.naoLidas });
  }));
  const caixa = document.createElement("div");
  document.body.replaceChildren(caixa);
  root = createRoot(caixa);
});
afterEach(() => { caminho.atual = "/x"; act(() => root!.unmount()); vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (s: string) => {
  const el = $(s);
  expect(el, s).not.toBeNull();
  el.addEventListener("click", (e) => e.preventDefault(), { once: true });
  await act(async () => { el.click(); });
  await esperar();
};

async function sino() {
  const [{ Header }, { PermissoesProvider }] = await Promise.all([import("@/components/layout/header"), import("@/components/providers/permissoes-provider")]);
  const permissoes = permissoesTotais();
  const sessao = { user: { id: "u1", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes }, expires: "2099-01-01T00:00:00Z" };
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes } as any, createElement(Header, { session: sessao, avatarUrl: null } as any))); });
  await esperar();
}

describe("sino", () => {
  it("abre em Todas: cada acontecimento com título, texto e hora, por dia; as pendências na aba delas", async () => {
    await sino();
    expect(txt($("[data-botao-sino]"))).toBe("3"); // o número é o das pendências, o mesmo da aba
    expect($("[data-sino-ponto]")).not.toBeNull(); // a não lida acende o ponto
    expect($("[data-botao-sino]").getAttribute("aria-label")).toBe("Notificações, 1 não lida, 3 pendências");
    await clicar("[data-botao-sino]");
    expect($$("[data-aba-sino]").map(txt)).toEqual(["Todas (2)", "Favoritas (1)", "Pendências (3)"]);
    expect(txt($("[data-dia-notificacoes] h3"))).toBe("Hoje");
    expect(txt($("[data-notificacao=n1]"))).toContain("Orçamento aprovado (não lida)Padaria aprovou o ORC-0012");
    expect(txt($("[data-notificacao=n2] time"))).toBe("12:30"); // Brasília
    expect($("[data-notificacao=n1] a").getAttribute("href")).toBe("/orcamentos/o1");
    expect($("[data-sino-rodape]").getAttribute("href")).toBe("/notificacoes");
    await clicar("[data-aba-sino=pendencias]");
    expect(txt($("[data-sino-menu]"))).toContain("OS sem técnico");
    expect($("[data-sino-rodape]").getAttribute("href")).toBe("/pendencias");
  });

  it("o envelope marca e o ponto apaga na hora; o toque abre e fecha o sino; a estrela favorita", async () => {
    await sino();
    await clicar("[data-botao-sino]");
    await clicar("[data-notificacao=n1] [data-favoritar]");
    expect(txt($("[data-aba-sino=favoritas]"))).toBe("Favoritas (2)");
    lista = { ...lista, naoLidas: 0 };
    await clicar("[data-notificacao=n1] [data-marcar-lida]");
    expect($("[data-notificacao=n1] [data-ponto]").getAttribute("data-ponto")).toBe("lida");
    expect($("[data-sino-ponto]")).toBeNull();
    expect(txt($("[data-botao-sino]"))).toBe("3"); // ler a notificação não resolve pendência
    expect(gravadas).toEqual([{ id: "n1", favorita: true }, { id: "n1", lida: true }]);
    await clicar("[data-notificacao=n1] a");
    expect($("[data-sino-menu]")).toBeNull();
    expect(gravadas).toHaveLength(2); // já lida: abrir não grava outra vez
  });

  it("a gravação que falha volta ao que estava e avisa", async () => {
    await sino();
    await clicar("[data-botao-sino]");
    falhar = true;
    await clicar("[data-notificacao=n1] [data-marcar-lida]");
    expect($("[data-notificacao=n1] [data-ponto]").getAttribute("data-ponto")).toBe("nao-lida");
    expect(txt($("[data-sino-menu] [role=alert]"))).toContain("Não foi possível salvar. Tente de novo.");
  });
});

describe("Central de notificações", () => {
  it("Todas, Não lidas e Favoritas com a contagem; marcar todas como lidas", async () => {
    const { CentralNotificacoes } = await import("@/components/notificacoes/central-notificacoes");
    await act(async () => { root!.render(createElement(CentralNotificacoes, { inicial: lista as any })); });
    expect(txt($("[data-central-notificacoes] h1"))).toBe("Notificações");
    expect($$(".card button").map(txt).slice(0, 3)).toEqual(["Todas2", "Não lidas1", "Favoritas1"]);
    await clicar("[data-marcar-todas]");
    expect(gravadas).toEqual([{ todas: true }]);
    expect($$("[data-ponto=nao-lida]")).toHaveLength(0);
    expect($<HTMLButtonElement>("[data-marcar-todas]").disabled).toBe(true);
  });
});

describe("Ctrl+K", () => {
  it("leva o cursor para a busca; com uma janela aberta, não", async () => {
    await sino();
    const tecla = () => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true })); });
    const janela = document.createElement("div");
    janela.setAttribute("aria-modal", "true");
    document.body.appendChild(janela);
    await tecla();
    expect(document.activeElement?.tagName).not.toBe("INPUT");
    janela.setAttribute("aria-modal", "false");
    await tecla();
    expect(document.activeElement?.tagName).toBe("INPUT");
  });
});

describe("tela aberta o dia todo (24/12): o sino acompanha sozinho", () => {
  it("abrir a OS avisa o servidor uma vez; em outra tela, ou sem nada por ler, não pergunta", async () => {
    caminho.atual = "/ordens/abc";
    await sino(); await esperar();
    expect(gravadas).toEqual([{ aberto: "/ordens/abc" }]);
  });
  it("na lista de OS não dá baixa em nada", async () => {
    caminho.atual = "/ordens";
    await sino(); await esperar();
    expect(gravadas).toEqual([]);
  });
  it("o endereço do registro: só ficha, nunca lista", async () => {
    const { registroAberto } = await import("@/lib/notificacoes/regras");
    expect(["/ordens/a1", "/orcamentos/o1", "/financeiro/faturas/f1"].map((c) => registroAberto(c))).toEqual(["/ordens/a1", "/orcamentos/o1", "/financeiro/faturas/f1"]);
    expect([registroAberto("/ocorrencias", "?id=p1&aba=x"), registroAberto("/atendimento", "?c=w1")]).toEqual(["/ocorrencias?id=p1", "/atendimento?c=w1"]);
    for (const c of ["/ordens", "/ordens/nova", "/ordens/etapas", "/ocorrencias", "/clientes/c1", "/ordens/a1/editar"]) expect(registroAberto(c), c).toBeNull();
  });
  it("relê a cada minuto com a aba à vista, a cada 5 escondida, e na volta", async () => {
    const { horaDeRelerSino: hora } = await import("@/lib/ui/sino");
    expect([hora(59_000, true), hora(60_000, true), hora(60_000, false), hora(300_000, false), hora(5_000, true, true), hora(20_000, true, true)]).toEqual([false, true, false, true, false, true]);
  });
  it("Central aberta: o aviso novo entra em cima sem recarregar, e o que já estava carregado continua", async () => {
    const { useNotificacoes } = await import("@/components/notificacoes/use-notificacoes");
    const { EVENTO_NAO_LIDAS } = await import("@/lib/ui/sino");
    const velha = { ...antiga, id: "n3", titulo: "Mais antiga" };
    function Lista() { const { pagina } = useNotificacoes("todas", { ...lista, itens: [nova, antiga, velha] } as any); return createElement("p", null, pagina?.itens.map((i) => i.id).join(",")); }
    await act(async () => { root!.render(createElement(Lista)); });
    lista = { ...lista, naoLidas: 2, itens: [{ ...nova, id: "n0" }, nova, antiga] };
    await act(async () => { window.dispatchEvent(new CustomEvent(EVENTO_NAO_LIDAS, { detail: 1 })); }); await esperar();
    expect(txt($("p"))).toBe("n1,n2,n3");
    await act(async () => { window.dispatchEvent(new CustomEvent(EVENTO_NAO_LIDAS, { detail: 2 })); }); await esperar();
    expect(txt($("p"))).toBe("n0,n1,n2,n3");
  });
});

// @vitest-environment happy-dom
/**
 * Frivo IA, Fase 6, num DOM de verdade: SUA SEMANA e os NÍVEIS DE AUTONOMIA.
 *  - os cartões com o número, a lista clicável, o "Ver todos" e a ação preparada (o cartão de proposta, só grava no Confirmar);
 *  - lembrete: o Confirmar registra e devolve o botão que abre o WhatsApp (link externo validado);
 *  - nível 1 ou sem permissão: o cartão mostra o motivo no lugar da ação; nenhum cartão (ou 403): o bloco some;
 *  - sem conexão: aviso discreto e nova tentativa quando a conexão volta, sem travar a tela;
 *  - níveis: uma linha por ação com seletor; acima do teto a opção fica desabilitada; mudar grava e, com erro, volta ao anterior; sem o SQL, só leitura.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SuaSemana } from "@/components/ia/sua-semana";
import { NiveisAutonomia } from "@/components/ia/niveis-autonomia";
import { MAPA_PADRAO, TIPOS_AUTONOMIA } from "@/lib/ia/autonomia";
import type { CartaoSemana } from "@/lib/ia/semana";

vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const cartao = (c: Partial<CartaoSemana> & Pick<CartaoSemana, "id" | "titulo" | "numero">): CartaoSemana => ({
  unidade: ["item", "itens"], href: "/x", itens: [], restantes: 0, nivel: 2, acao: null, ...c,
});

const SEMANA: CartaoSemana[] = [
  cartao({
    id: "pmoc", titulo: "OS do PMOC a gerar", numero: 7, unidade: ["OS", "OS"], href: "/pmoc", legenda: "2 planos",
    itens: [{ rotulo: "PMOC Loja Centro", href: "/pmoc/p1", detalhe: "Padaria Pão Quente · 4 OS a gerar" }, { rotulo: "PMOC Matriz", href: "/pmoc/p2", detalhe: "3 OS a gerar" }],
    acao: { tipo: "gerar_os_pmoc", titulo: "Gerar as OS do PMOC", linhas: ["Planos: PMOC Loja Centro, PMOC Matriz", "OS a gerar: 7"], avisos: [], token: "selo.pmoc" },
  }),
  cartao({
    id: "devendo", titulo: "Quem está devendo", numero: 6, unidade: ["cliente", "clientes"], href: "/financeiro/relatorios/inadimplentes", total: 4280.5,
    itens: [{ rotulo: "Mercado Bom Preço", href: "/financeiro/contas-receber?cliente=c1", valor: 1800, detalhe: "2 contas · maior atraso 40 dias" }],
    restantes: 5,
    acao: { tipo: "lembrete_cobranca", titulo: "Lembrete de cobrança", linhas: ["Cliente: Mercado Bom Preço"], avisos: ["A mensagem só sai quando for enviada no WhatsApp ou no e-mail."], token: "selo.lembrete" },
  }),
  cartao({ id: "contratos", titulo: "Contratos vencendo", numero: 2, nivel: 1, semAcao: "A empresa deixou só para mostrar.", itens: [{ rotulo: "CT-12 · Hotel Mar", href: "/contratos/k1" }] }),
  cartao({ id: "repetido", titulo: "Equipamento com problema repetido", numero: 0 }),
  cartao({ id: "agenda", titulo: "Técnicos com agenda vazia", numero: 0, erro: true }),
];

let caixa: HTMLDivElement; let root: Root;
let resposta: { status: number; corpo: unknown } | "falha";
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeEach(() => {
  chamadas.length = 0;
  resposta = { status: 200, corpo: { cartoes: SEMANA } };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: init.method ?? "GET", corpo: init.body ? JSON.parse(String(init.body)) : null });
    if (url === "/api/ia/semana") {
      if (resposta === "falha") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
    }
    if (url === "/api/ia/acoes") {
      return new Response(JSON.stringify({ feito: { texto: "Lembrete registrado.", href: "/financeiro/contas-receber?cliente=c1", abrir: { rotulo: "Abrir o WhatsApp", url: "https://wa.me/5511999998888?text=Ol%C3%A1" } } }), { status: 200 });
    }
    if (url === "/api/ia/autonomia") return autonomia();
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); Object.defineProperty(navigator, "onLine", { value: true, configurable: true }); });

let autonomia: () => Response = () => new Response(JSON.stringify({ niveis: { ...MAPA_PADRAO, abrir_os: 1 } }), { status: 200 });

const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const q = (s: string) => caixa.querySelector(s) as HTMLElement | null;
const qs = (s: string) => [...caixa.querySelectorAll(s)] as HTMLElement[];
const clicar = async (el: HTMLElement | null) => { await act(async () => { el!.click(); }); await esperar(); };

describe("Sua semana", () => {
  it("cada cartão com o número real, a lista clicável e o Ver todos", async () => {
    act(() => root.render(createElement(SuaSemana)));
    expect(q("[data-semana-carregando]")).not.toBeNull();
    await esperar();
    const pmoc = q('[data-cartao-semana="pmoc"]')!;
    expect(pmoc.querySelector("[data-numero-semana]")!.textContent).toBe("7");
    expect(pmoc.textContent).toContain("2 planos");
    expect([...pmoc.querySelectorAll("[data-item-semana]")].map((a) => a.getAttribute("href"))).toEqual(["/pmoc/p1", "/pmoc/p2"]);
    expect(pmoc.querySelector("[data-ver-todos-semana]")!.getAttribute("href")).toBe("/pmoc");
    const dev = q('[data-cartao-semana="devendo"]')!;
    expect(dev.querySelector("[data-total-semana]")!.textContent).toMatch(/4\.280,50/);
    expect(dev.querySelector("[data-ver-todos-semana]")!.textContent).toBe("Ver todos na tela (6)");
    expect(q('[data-cartao-semana="agenda"] [data-cartao-erro]')).not.toBeNull();
  });

  it("no Início, o cartão sem nada a fazer vira um nome na linha Sem pendência; na página do Frivo IA, continua cartão", async () => {
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    expect(q('[data-cartao-semana="repetido"]')).toBeNull();
    expect(q("[data-semana-sem-pendencia]")!.textContent).toBe("Sem pendência: Equipamento com problema repetido.");
    // O que não carregou não é "sem pendência": o cartão continua, com o aviso
    expect(q('[data-cartao-semana="agenda"]')).not.toBeNull();
    act(() => root.unmount()); root = createRoot(caixa);
    act(() => root.render(createElement(SuaSemana, { compacto: true })));
    await esperar();
    expect(q('[data-cartao-semana="repetido"] [data-cartao-vazio]')!.textContent).toBe("Nenhum problema repetido em 90 dias.");
    expect(q("[data-semana-sem-pendencia]")).toBeNull();
  });

  it("a ação vem preparada e nada é gravado antes do Confirmar", async () => {
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    expect(q('[data-cartao-semana="pmoc"] [data-proposta-ia="gerar_os_pmoc"]')!.textContent).toContain("OS a gerar: 7");
    expect(chamadas.filter((c) => c.url === "/api/ia/acoes")).toHaveLength(0);
    await clicar(q('[data-cartao-semana="pmoc"] [data-cancelar-proposta]'));
    expect(q('[data-cartao-semana="pmoc"] [data-proposta-cancelada]')).not.toBeNull();
    expect(chamadas.filter((c) => c.url === "/api/ia/acoes")).toHaveLength(0);
  });

  it("lembrete: o Confirmar manda só o selo e devolve o botão do WhatsApp", async () => {
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    await clicar(q('[data-cartao-semana="devendo"] [data-confirmar-proposta]'));
    const c = chamadas.find((x) => x.url === "/api/ia/acoes")!;
    expect(c.corpo).toEqual({ token: "selo.lembrete" });
    const abrir = q('[data-cartao-semana="devendo"] [data-abrir-mensagem]')!;
    expect(abrir.getAttribute("href")).toBe("https://wa.me/5511999998888?text=Ol%C3%A1");
    expect(abrir.getAttribute("target")).toBe("_blank");
  });

  it("nível 1: a lista aparece e a ação dá lugar ao motivo", async () => {
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    const ct = q('[data-cartao-semana="contratos"]')!;
    expect(ct.querySelector("[data-proposta-ia]")).toBeNull();
    expect(ct.querySelector("[data-sem-acao]")!.textContent).toBe("A empresa deixou só para mostrar.");
  });

  it("nenhum cartão para o perfil ou módulo desligado (403): o bloco some", async () => {
    resposta = { status: 200, corpo: { cartoes: [] } };
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    expect(q("[data-sua-semana]")).toBeNull();
    act(() => root.unmount()); root = createRoot(caixa);
    resposta = { status: 403, corpo: { erro: "Módulo desligado" } };
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    expect(q("[data-sua-semana]")).toBeNull();
  });

  it("sem conexão: aviso discreto e carrega sozinho quando a conexão volta", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    expect(q("[data-semana-erro]")!.textContent).toContain("Sem conexão com a internet.");
    expect(chamadas).toHaveLength(0);
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperar();
    expect(q('[data-cartao-semana="pmoc"]')).not.toBeNull();
  });

  it("falha do servidor: avisa e deixa tentar de novo", async () => {
    resposta = "falha";
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    expect(q("[data-semana-erro]")).not.toBeNull();
    resposta = { status: 200, corpo: { cartoes: SEMANA } };
    await clicar(q("[data-semana-erro] [data-tentar-de-novo]"));
    expect(qs("[data-cartao-semana]")).toHaveLength(4); // o quinto está em dia: fica na linha Sem pendência
  });

  it("sem cara de IA nos textos", async () => {
    act(() => root.render(createElement(SuaSemana)));
    await esperar();
    expect(caixa.textContent).not.toMatch(/\b(você|pra|Vamos|Olá|Clique aqui)\b|!/);
  });
});

describe("Níveis de autonomia", () => {
  const seletor = (tipo: string) => q(`[data-tipo-autonomia="${tipo}"] select`) as HTMLSelectElement;
  const escolher = async (tipo: string, nivel: number) => {
    const s = seletor(tipo);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, String(nivel));
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
  };
  const desabilitados = (tipo: string) => [...seletor(tipo).options].filter((o) => o.disabled).map((o) => o.textContent);

  it("uma linha por ação, com um seletor e o rótulo ligado a ele", async () => {
    act(() => root.render(createElement(NiveisAutonomia, { inicial: MAPA_PADRAO, semTabela: false })));
    expect(qs("[data-tipo-autonomia]")).toHaveLength(TIPOS_AUTONOMIA.length);
    expect(qs("[data-tipo-autonomia] button")).toHaveLength(0);
    const s = seletor("abrir_os");
    expect([...s.options].map((o) => o.textContent)).toEqual(["Desligado", "Só mostrar", "Preparar e confirmar", "Fazer e avisar"]);
    expect(s.value).toBe("2");
    expect(q(`label[for="${s.id}"]`)!.textContent).toContain("Abrir OS");
  });

  it("acima do teto: a opção fica desabilitada e o motivo vai para o leitor de tela", async () => {
    act(() => root.render(createElement(NiveisAutonomia, { inicial: MAPA_PADRAO, semTabela: false })));
    expect(desabilitados("gerar_os_pmoc")).toEqual([]);
    for (const t of ["abrir_os", "agendar_visita", "renovar_contrato", "criar_cobranca", "faturar_mes", "lembrete_cobranca"]) expect(desabilitados(t), t).toEqual(["Fazer e avisar"]);
    expect(q('[data-tipo-autonomia="faturar_mes"] [data-motivo-teto]')!.textContent).toMatch(/dinheiro/);
    expect(q('[data-tipo-autonomia="lembrete_cobranca"] [data-motivo-teto]')!.textContent).toMatch(/Mensagem ao cliente/);
    expect(seletor("faturar_mes").getAttribute("aria-describedby")).toBe("motivo-faturar_mes");
    expect(q('[data-tipo-autonomia="gerar_os_pmoc"] [data-motivo-teto]')).toBeNull();
  });

  it("mudar grava pelo PUT e mostra o que o servidor devolveu", async () => {
    act(() => root.render(createElement(NiveisAutonomia, { inicial: MAPA_PADRAO, semTabela: false })));
    await escolher("abrir_os", 1);
    expect(chamadas.find((c) => c.url === "/api/ia/autonomia")).toMatchObject({ metodo: "PUT", corpo: { tipo: "abrir_os", nivel: 1 } });
    expect(seletor("abrir_os").value).toBe("1");
  });

  it("erro do servidor: volta ao nível anterior e mostra o motivo", async () => {
    autonomia = () => new Response(JSON.stringify({ erro: "Sem permissão para esta ação. Fale com o administrador." }), { status: 403 });
    act(() => root.render(createElement(NiveisAutonomia, { inicial: MAPA_PADRAO, semTabela: false })));
    await escolher("agendar_visita", 0);
    expect(seletor("agendar_visita").value).toBe("2");
    expect(q('[data-tipo-autonomia="agendar_visita"] [role="alert"]')!.textContent).toBe("Sem permissão para esta ação. Fale com o administrador.");
  });

  it("sem o SQL: mostra os padrões, avisa e não grava", async () => {
    act(() => root.render(createElement(NiveisAutonomia, { inicial: MAPA_PADRAO, semTabela: true, mudancas: [] })));
    expect(q("[data-autonomia-sem-sql]")).not.toBeNull();
    expect(qs("[data-tipo-autonomia] select").every((s) => (s as HTMLSelectElement).disabled)).toBe(true);
    expect(chamadas).toHaveLength(0);
  });

  it("últimas mudanças, sem cara de IA", async () => {
    act(() => root.render(createElement(NiveisAutonomia, { inicial: MAPA_PADRAO, semTabela: false, mudancas: [{ texto: "Autonomia: Abrir OS de Preparar e confirmar para Só mostrar", detalhe: "Marina · 22/12 10:00" }] })));
    expect(q("[data-mudancas-autonomia]")!.textContent).toContain("Abrir OS de Preparar e confirmar para Só mostrar");
    expect(caixa.textContent).not.toMatch(/\b(você|pra|Vamos|Olá|Clique aqui)\b|!/);
  });
});

// @vitest-environment happy-dom
/**
 * LOGIN COM IMAGEM DE FUNDO QUE TROCA POR DIA:
 *  - a escolha é determinística pelo dia do ano em BRASÍLIA (todos veem a mesma no dia; a virada do dia e a do ano são
 *    as de Brasília, não as de UTC);
 *  - a lista é o arquivo de créditos: cada imagem listada tem as duas versões na pasta, leves, e os créditos completos;
 *    nada sobra na pasta sem estar na lista;
 *  - na TELA: o formulário aparece primeiro (antes da imagem); a foto só entra inteira; falhou, menos dados, menos
 *    movimento ou app instalado no celular = o fundo limpo; no celular, a versão de celular;
 *  - CONTRASTE AA sobre qualquer foto (o pior caso, preto e branco embaixo); o formulário (e o erro no campo do #303)
 *    funciona sem a imagem;
 *  - as imagens não passam pelo middleware (a página /login passa).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";
import {
  contraste, diaDoAnoBR, enderecoDoFundo, ESCURECIDO, FAIXA, fundoDoDia, fundoPedido, lerCreditos, OPACIDADE_FAIXA, semFundo, sobre, type FundoLogin,
} from "@/lib/login/fundo-do-dia";
import { neutro } from "@/lib/ui/tokens";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/login", useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }) }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn(async () => ({ ok: true })) }));

const PASTA = path.join(__dirname, "../../public/login");
const CREDITOS = fs.readFileSync(path.join(PASTA, "CREDITOS.md"), "utf8");
const LISTA = lerCreditos(CREDITOS);
const z = (s: string) => new Date(s);

describe("uma imagem por dia, a mesma para todos (Brasília)", () => {
  it("dia do ano em Brasília: a virada do dia e a do ano são as de Brasília (UTC−3)", () => {
    expect(diaDoAnoBR(z("2027-01-01T02:59:59Z"))).toBe(365); // ainda 31/12/2026 em Brasília
    expect(diaDoAnoBR(z("2027-01-01T03:00:00Z"))).toBe(1);
    expect(diaDoAnoBR(z("2027-03-01T02:59:00Z"))).toBe(59); // 28/02
    expect(diaDoAnoBR(z("2027-03-01T03:00:00Z"))).toBe(60); // 01/03
    expect(diaDoAnoBR(z("2028-12-31T15:00:00Z"))).toBe(366); // ano bissexto
  });

  it("o dia inteiro a mesma; o dia seguinte, a próxima; na virada do ano recomeça a conta", () => {
    const l = ["a", "b", "c"].map((arquivo) => ({ arquivo } as FundoLogin));
    const de = (s: string) => fundoDoDia(l, z(s))!.arquivo;
    expect([de("2027-03-01T03:00:00Z"), de("2027-03-01T14:00:00Z"), de("2027-03-02T02:59:00Z")]).toEqual(["c", "c", "c"]); // dia 60
    expect(de("2027-03-02T03:00:00Z")).toBe("a"); // dia 61
    expect(de("2027-01-01T02:59:00Z")).toBe("b"); // dia 365 de 2026
    expect(de("2027-01-01T03:00:00Z")).toBe("a"); // dia 1 de 2027
    expect(fundoDoDia([], z("2027-03-01T12:00:00Z"))).toBeNull();
  });
});

describe("a lista é o arquivo de créditos (trocar = arquivo na pasta + uma linha)", () => {
  it("lê a tabela: só as linhas de imagem (cabeçalho, separador, versão de celular e nome inválido ficam de fora)", () => {
    const md = "| arquivo | origem | autor | licença | baixada em |\n|---|---|---|---|---|\n| ceu-01 | https://x | Ana | Unsplash License | 2026-11-29 |\n| ceu-01-celular | x | x | x | x |\n| Céu Errado | x | x | x | x |\n| `mar-02` | https://y | Beto | Pexels License | 2026-11-30 |\ntexto solto";
    expect(lerCreditos(md)).toEqual([
      { arquivo: "ceu-01", origem: "https://x", autor: "Ana", licenca: "Unsplash License", baixadaEm: "2026-11-29" },
      { arquivo: "mar-02", origem: "https://y", autor: "Beto", licenca: "Pexels License", baixadaEm: "2026-11-30" },
    ]);
  });

  it("cada imagem listada tem as duas versões (leves) e os créditos completos; nada na pasta fora da lista", () => {
    expect(LISTA.length).toBeGreaterThanOrEqual(3);
    for (const f of LISTA) {
      for (const [celular, max] of [[false, 200 * 1024], [true, 80 * 1024]] as const) {
        const arq = path.join(PASTA, path.basename(enderecoDoFundo(f, celular)));
        expect(fs.existsSync(arq), arq).toBe(true);
        expect(fs.statSync(arq).size, arq).toBeLessThanOrEqual(max);
      }
      expect(f.origem.length && f.autor.length && f.licenca.length, f.arquivo).toBeTruthy();
      expect(f.baixadaEm, f.arquivo).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const listados = new Set(LISTA.flatMap((f) => [`${f.arquivo}.webp`, `${f.arquivo}-celular.webp`]));
    const naPasta = fs.readdirSync(PASTA).filter((n) => n !== "CREDITOS.md");
    expect(naPasta.filter((n) => !listados.has(n))).toEqual([]);
  });

  it("?fundo=<nome> mostra aquela imagem (para aprovar a foto); nome fora da lista = a do dia", () => {
    const l = ["a", "b", "c"].map((arquivo) => ({ arquivo } as FundoLogin));
    const dia60 = z("2027-03-01T12:00:00Z");
    expect(fundoPedido(l, "b", dia60)!.arquivo).toBe("b");
    expect(fundoPedido(l, "../../x", dia60)!.arquivo).toBe("c");
    expect(fundoPedido(l, null, dia60)!.arquivo).toBe("c");
  });

  it("versão de celular e de tela grande", () => {
    expect(enderecoDoFundo({ arquivo: "ceu-01" } as FundoLogin, false)).toBe("/login/ceu-01.webp");
    expect(enderecoDoFundo({ arquivo: "ceu-01" } as FundoLogin, true)).toBe("/login/ceu-01-celular.webp");
  });
});

describe("contraste AA sobre qualquer foto", () => {
  const PIORES = [[0, 0, 0], [255, 255, 255], [14, 116, 144]];
  it("logo, subtítulo e rodapé sobre a faixa branca: ≥ 4,5:1 com qualquer pixel embaixo (preto, branco, petróleo)", () => {
    for (const px of PIORES) {
      const fundo = sobre("#FFFFFF", OPACIDADE_FAIXA, px);
      expect(contraste(neutro.secundario, fundo), `secundário sobre ${px}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(neutro.texto, fundo), `texto sobre ${px}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("a página (do servidor) recebe as classes da faixa de um módulo comum, nunca de um módulo 'use client'", () => {
    const pagina = fs.readFileSync(path.join(__dirname, "../../app/(auth)/login/page.tsx"), "utf8");
    expect(pagina).toMatch(/import \{ FAIXA \} from "@\/lib\/login\/fundo-do-dia"/);
    expect(fs.readFileSync(path.join(__dirname, "../../lib/login/fundo-do-dia.ts"), "utf8")).not.toMatch(/^"use client"/);
    expect(FAIXA).toMatch(/group-data-\[com-foto\]:bg-white\/95/);
  });

  it("a faixa precisa ser quase opaca (com 85%, o texto de apoio já não passa no preto) — por isso 95%, com folga", () => {
    expect(contraste(neutro.secundario, sobre("#FFFFFF", 0.85, [0, 0, 0]))).toBeLessThan(4.5);
    expect(OPACIDADE_FAIXA).toBeGreaterThanOrEqual(0.95);
    expect(ESCURECIDO).toBeLessThanOrEqual(0.35); // escurecido leve: estética, não é ele que garante a leitura
  });
});

describe("quando fica o fundo limpo", () => {
  it("menos dados, economia de dados e menos movimento", () => {
    expect(semFundo({})).toBe(false);
    for (const k of ["economiaDeDados", "menosDados", "menosMovimento"] as const) expect(semFundo({ [k]: true }), k).toBe(true);
  });
  it("as imagens não passam pelo middleware; a página /login passa", async () => {
    const { config } = await import("@/middleware");
    const re = new RegExp(`^${config.matcher[0]}$`);
    expect(re.test("/login")).toBe(true);
    for (const p of ["/login/abstrato-01.webp", "/login/abstrato-01-celular.webp", "/login/CREDITOS.md"]) expect(re.test(p), p).toBe(false);
  });
});

/* ───────── a tela ───────── */
let root: Root | null = null; let caixa: HTMLDivElement;
let carregamento: "ok" | "erro" = "ok";
const midia: Record<string, boolean> = {};
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  carregamento = "ok";
  for (const k of Object.keys(midia)) delete midia[k];
  fetchMock = vi.fn(async (u: string) => (String(u).endsWith("CREDITOS.md") ? new Response(CREDITOS) : new Response("", { status: 404 })));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: Object.entries(midia).some(([k, v]) => v && q.includes(k)), addEventListener() {}, removeEventListener() {} }));
  // A imagem "carrega" (ou falha) quando o endereço é posto, como no navegador
  vi.stubGlobal("Image", class { onload: (() => void) | null = null; onerror: (() => void) | null = null; set src(_v: string) { setTimeout(() => (carregamento === "ok" ? this.onload?.() : this.onerror?.()), 0); } });
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 0));
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); });
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;

async function montarLogin() {
  const { default: LoginPage } = await import("@/app/(auth)/login/page");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  act(() => { root!.render(createElement(LoginPage)); });
}

describe("a tela de login com o fundo do dia", () => {
  it("o formulário aparece PRIMEIRO (no fundo limpo); a foto do dia entra depois, inteira, com fade", async () => {
    await montarLogin();
    expect($('input[type="email"]')).toBeTruthy(); // já está aí antes de qualquer imagem
    expect($("[data-com-foto]")).toBeNull();
    await esperar();
    const hoje = fundoDoDia(LISTA)!;
    expect($("[data-foto-fundo]")!.getAttribute("data-foto-fundo")).toBe(enderecoDoFundo(hoje, false));
    expect($("[data-fundo-login]")!.hasAttribute("data-com-foto")).toBe(true);
    expect($("[data-foto-fundo]")!.className).toMatch(/transition-opacity/);
    expect($("[data-escurecido]")!.className).toContain(`bg-ink/${ESCURECIDO * 100}`); // o escurecido leve, na cor do sistema
    expect(fetchMock).toHaveBeenCalledWith("/login/CREDITOS.md");
    // Com a foto, TUDO o que fica fora do cartão branco (logo, subtítulo, rodapé) está numa faixa (contraste AA)
    const faixas = [...document.querySelectorAll("[data-faixa-login]")];
    expect(faixas).toHaveLength(2);
    for (const f of faixas) expect(f.className, f.textContent ?? "").toContain(FAIXA);
    expect(faixas.map((f) => f.textContent).join(" ")).toMatch(/Gestão para empresas[\s\S]*Frivo · by Termofrio/);
  });

  it("no celular, a versão de celular", async () => {
    midia["max-width"] = true;
    await montarLogin(); await esperar();
    expect($("[data-foto-fundo]")!.getAttribute("data-foto-fundo")).toBe(enderecoDoFundo(fundoDoDia(LISTA)!, true));
  });

  it("a imagem falhou: o fundo limpo de hoje (e o formulário segue igual)", async () => {
    carregamento = "erro";
    await montarLogin(); await esperar();
    expect($("[data-foto-fundo]")).toBeNull();
    expect($("[data-com-foto]")).toBeNull();
    expect($('input[type="password"]')).toBeTruthy();
  });

  it.each([["prefers-reduced-motion", "menos movimento"], ["prefers-reduced-data", "menos dados"]])("%s (%s): nem busca a imagem", async (q) => {
    midia[q] = true;
    await montarLogin(); await esperar();
    expect(fetchMock).not.toHaveBeenCalled();
    expect($("[data-foto-fundo]")).toBeNull();
  });

  it("o app do técnico instalado no celular: a versão LEVE (medido: ~5–12 KB, o formulário não espera)", async () => {
    midia["max-width"] = true; midia["display-mode: standalone"] = true;
    await montarLogin(); await esperar();
    expect($("[data-foto-fundo]")!.getAttribute("data-foto-fundo")).toBe(enderecoDoFundo(fundoDoDia(LISTA)!, true));
  });

  it("economia de dados do aparelho (Save-Data): o fundo limpo", async () => {
    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true } });
    await montarLogin(); await esperar();
    expect(fetchMock).not.toHaveBeenCalled();
    Object.defineProperty(navigator, "connection", { configurable: true, value: undefined });
  });

  it("sem a imagem, o formulário funciona e o erro no campo (#303) continua igual", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("sem rede"); }));
    await montarLogin(); await esperar();
    await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await esperar();
    const email = $<HTMLInputElement>('input[type="email"]')!;
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(document.body.textContent).toMatch(/Informe o e-mail|e-mail/i);
  });
});

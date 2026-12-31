// @vitest-environment happy-dom
/**
 * Erro 418 do React (varredura de 23/12: 5 em 204 aberturas). A tela montada no navegador era IGUAL à do servidor; o
 * React é que se perdia quando o filho de um elemento chegava bem na hora de montar (scripts/react-hidratacao.cjs).
 * Aqui o React que vai para o navegador, com a correção da compilação, monta por cima do HTML do servidor com o filho
 * chegando nesse instante. Sem a correção, os casos em que o filho chega na hora falham com "Hydration failed".
 *
 * O "1 Issue" da ficha do contrato (31/12) vem do mesmo instante: o useId perdia um nível, e o título saía com um
 * identificador no servidor e outro no navegador. Sem a correção, os casos de useId falham nos dois modos.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { nextConfig } from "../../next.config";

const requerer = createRequire(path.resolve(__dirname, "../../package.json"));
const aoCompilar = requerer("./scripts/react-hidratacao.cjs") as (fonte: string) => string;
const { corrigirHidratacao, corrigirIdentificador } = requerer("./scripts/react-hidratacao.cjs");
const PASTA = path.dirname(requerer.resolve("next/dist/compiled/react-dom/package.json"));

function carregar(arquivo: string, pedir: (nome: string) => unknown, passar = (fonte: string) => fonte) {
  const modulo = { exports: {} as any };
  new Function("module", "exports", "require", "process", passar(fs.readFileSync(arquivo, "utf8")))(modulo, modulo.exports, pedir, process);
  return modulo.exports;
}

/** Carrega o react-dom do Next como o build carrega: o React do Next e a fonte já passada pelo loader */
function reactDoNavegador(modo: "production" | "development") {
  vi.stubEnv("NODE_ENV", modo);
  const arquivo = path.join(PASTA, `cjs/react-dom-client.${modo}.js`);
  // Cada modo pelo próprio arquivo: o index.js do pacote escolhe um só e o guarda para o processo inteiro
  const react = requerer(`next/dist/compiled/react/cjs/react.${modo}.js`);
  // Os arquivos do Next pedem "next/dist/compiled/react", "…/react-dom" e "…/scheduler"
  const pedir = (n: string): unknown => (/(^|\/)react$/.test(n) ? react : /(^|\/)react-dom$/.test(n) ? dom : requerer(n));
  const dom = carregar(path.join(PASTA, `cjs/react-dom.${modo}.js`), pedir);
  return { React: react, hydrateRoot: carregar(arquivo, pedir, aoCompilar).hydrateRoot as (c: Element, e: unknown, o: object) => { unmount(): void } };
}

/** Um pedaço da tela que ainda está chegando: igual ao que o Next entrega ("$L12"), pronto logo depois do 1º pedido */
function chegando(valor: unknown) {
  let pronto!: (v: unknown) => void;
  const pedaco: any = new Promise((r) => { pronto = r; });
  pedaco.status = "pending";
  let pedido = false;
  return {
    $$typeof: Symbol.for("react.lazy"), _payload: pedaco,
    _init: (p: any) => {
      if (p.status === "fulfilled") return p.value;
      if (!pedido) { pedido = true; queueMicrotask(() => { p.status = "fulfilled"; p.value = valor; pronto(valor); }); }
      throw p;
    },
  };
}

afterEach(() => { vi.unstubAllEnvs(); document.body.innerHTML = ""; });

async function montar(modo: "production" | "development", html: string, tela: (h: any) => unknown) {
  const { React, hydrateRoot } = reactDoNavegador(modo);
  const caixa = document.createElement("div");
  caixa.innerHTML = html; document.body.appendChild(caixa);
  const antes = [...caixa.querySelectorAll("*")];
  const erros: string[] = [];
  let raiz!: { unmount(): void };
  React.startTransition(() => { raiz = hydrateRoot(caixa, tela(Object.assign((...a: unknown[]) => React.createElement(...a), { React })), { onRecoverableError: (e: Error) => erros.push(e.message) }); });
  await new Promise((r) => setTimeout(r, 60));
  const depois = [...caixa.querySelectorAll("*")];
  const r = { erros, html: caixa.innerHTML, mesmosElementos: antes.length === depois.length && antes.every((el, i) => el === depois[i]) };
  raiz.unmount();
  return r;
}

describe.each(["production", "development"] as const)("o React do navegador (%s)", (modo) => {
  it("o filho chega na hora de montar: aproveita o HTML do servidor, sem erro", async () => {
    const html = `<main><div class="a"><p>um</p></div><i>fim</i></main>`;
    const r = await montar(modo, html, (h) => h("main", null, h("div", { className: "a" }, chegando(h("p", null, "um"))), h("i", null, "fim")));
    expect(r).toEqual({ erros: [], html, mesmosElementos: true });
  });
  it("um filho no meio da lista e um dentro do outro", async () => {
    const html = `<main><b>0</b><div><h1>t</h1><section><p>um</p></section><p>dois</p></div></main>`;
    const r = await montar(modo, html, (h) => h("main", null, h("b", null, "0"), h("div", null, h("h1", null, "t"), chegando(h("section", null, chegando(h("p", null, "um")))), h("p", null, "dois"))));
    expect(r).toEqual({ erros: [], html, mesmosElementos: true });
  });
  it("texto que chega na hora", async () => {
    const html = `<main><p>texto</p><i>fim</i></main>`;
    const r = await montar(modo, html, (h) => h("main", null, h("p", null, chegando("texto")), h("i", null, "fim")));
    expect(r).toEqual({ erros: [], html, mesmosElementos: true });
  });
  it("a diferença de verdade continua acusada: a correção não esconde o aviso", async () => {
    const r = await montar(modo, `<main><p>servidor</p></main>`, (h) => h("main", null, h("div", null, "navegador")));
    expect(r.erros).toHaveLength(1);
    expect(r.html).toBe("<main><div>navegador</div></main>");
  });
});

describe.each(["production", "development"] as const)("o useId do navegador (%s)", (modo) => {
  /** O identificador de cada título, no HTML do servidor e no que o navegador calculou; e os avisos do console */
  async function medir(tela: (h: any, titulo: (n: string) => unknown, chega: (v: unknown) => unknown) => unknown) {
    const doServidor: Record<string, string> = {}, doNavegador: Record<string, string> = {};
    const RS = requerer("next/dist/compiled/react"), { renderToString } = requerer("next/dist/compiled/react-dom/server.edge");
    const titulo = (React: any, ids: Record<string, string>) => {
      const Titulo = ({ n }: { n: string }) => { const id = React.useId(); ids[n] = id; return React.createElement("h1", { id }, n); };
      return (n: string) => React.createElement(Titulo, { key: n, n });
    };
    const html = renderToString(tela(RS.createElement, titulo(RS, doServidor), (v) => v));
    const avisos: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a) => { avisos.push(a.map(String).join(" ")); });
    let React: any;
    const r = await montar(modo, html, (h) => {
      React = h.React; return tela(h, titulo(React, doNavegador), chegando);
    });
    vi.restoreAllMocks();
    return { ...r, igual: r.html === html, doServidor, doNavegador, avisos };
  }
  it.each([
    ["sem espera", (h: any, t: any) => h("main", null, h("b", null, "0"), h("div", null, t("a")), h("i", null, "fim"))],
    ["o título chega na hora", (h: any, t: any, chega: any) => h("main", null, h("b", null, "0"), h("div", null, chega(t("a"))), h("i", null, "fim"))],
    ["o irmão do título chega na hora, em dois níveis", (h: any, t: any, chega: any) => h("main", null, h("b", null, "0"),
      h("div", null, chega(h("p", { key: "p" }, "um")), h("section", { key: "s" }, h("i", null, "x"), h("div", null, chega(t("a")), t("b")))), t("c"))],
  ])("%s: o identificador do servidor, sem aviso", async (_caso, tela) => {
    const r = await medir(tela);
    expect(Object.keys(r.doServidor).length).toBeGreaterThan(0);
    expect(r.doNavegador).toEqual(r.doServidor);
    expect(r).toMatchObject({ erros: [], avisos: [], igual: true, mesmosElementos: true });
  });
});

describe("a correção entra na compilação", () => {
  it("o next.config passa o React do navegador pelo loader", () => {
    const saida = (nextConfig.webpack as any)({ module: { rules: [] } }, { dev: false });
    const regra = saida.module.rules.find((r: any) => r.use?.[0]?.loader?.endsWith("react-hidratacao.cjs"));
    expect(regra).toBeTruthy();
    for (const modo of ["production", "development"]) expect(regra.test.test(path.join(PASTA, `cjs/react-dom-client.${modo}.js`))).toBe(true);
    expect(fs.existsSync(regra.use[0].loader)).toBe(true);
  });
  it("React já corrigido passa sem mudança; React desconhecido para a compilação com o motivo", () => {
    const corrigido = corrigirHidratacao("case 5: resetHooksOnUnwind(next); default: unwindInterruptedWork(current, next)");
    expect(corrigido).toContain("next === hydrationParentFiber");
    const do193 = "case 5: resetHooksOnUnwind(next); var fiber = next; fiber === hydrationParentFiber && 1; default: unwindInterruptedWork(a, next)";
    expect(corrigirHidratacao(do193)).toBe(do193);
    expect(() => corrigirHidratacao("outro arquivo")).toThrow(/erro 418/);
    const mascara = (n: number) => `function resetWorkInProgress(workInProgress, renderLanes) { workInProgress.flags &= ${n};`;
    expect(corrigirIdentificador(mascara(65011714))).toBe(mascara(65011714 + 1048576));
    expect(corrigirIdentificador(mascara(1206910978))).toBe(mascara(1206910978)); // React 19.3.1
    expect(() => corrigirIdentificador("outro arquivo")).toThrow(/useId/);
  });
});

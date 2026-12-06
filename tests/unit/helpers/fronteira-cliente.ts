/**
 * O que uma página (server component) entrega aos componentes cliente ("use client") — e se atravessa a fronteira.
 *
 * No vitest não há RSC: a página devolve a árvore de elementos e ninguém confere a fronteira. Aqui a árvore é
 * percorrida como o servidor faria: componente de SERVIDOR do projeto (arquivo sem "use client") é chamado e o
 * resultado percorrido; componente CLIENTE (arquivo com "use client", ou de biblioteca) é a fronteira: as props
 * dele são o que vai ao navegador e são conferidas. O que não atravessa (como o React acusa):
 *  - Decimal do Prisma (o bug: "Only plain objects can be passed to Client Components… Decimal");
 *  - qualquer outro objeto que não seja simples (classe), fora Date/Map/Set/listas, que o React sabe passar.
 * Também devolve, por componente cliente, as props que ele recebeu (para conferir o conteúdo).
 */
import fs from "node:fs";
import path from "node:path";
import { isValidElement, type ReactElement } from "react";
import { Prisma } from "@prisma/client";

const RAIZ = path.resolve(__dirname, "../../..");
const SEM_FIM = Symbol("sem-fim");

export interface Fronteira {
  /** "Componente › caminho.da.prop: o que é" — vazio quando tudo atravessa */
  problemas: string[];
  /** Cada componente cliente alcançado, com as props (sem children) que ele recebeu */
  clientes: { nome: string; props: Record<string, unknown> }[];
}

function resolver(de: string, esp: string): string | null {
  let base: string;
  if (esp.startsWith("@/")) base = path.join(RAIZ, esp.slice(2));
  else if (esp.startsWith(".")) base = path.resolve(path.dirname(de), esp);
  else return null;
  for (const ext of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    const f = base + ext;
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}

const ehArquivoCliente = (f: string) => /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use client["']/.test(fs.readFileSync(f, "utf8"));

/** Os componentes da página, a partir dos imports (só app/ e components/): quais são cliente e quais servidor */
async function mapearComponentes(paginaRel: string) {
  const clientes = new Set<unknown>();
  const servidores = new Set<unknown>();
  const vistos = new Set<string>();
  const fila = [path.join(RAIZ, paginaRel)];
  while (fila.length) {
    const f = fila.shift()!;
    if (vistos.has(f)) continue;
    vistos.add(f);
    const cliente = ehArquivoCliente(f);
    const mod = await import(/* @vite-ignore */ f);
    for (const v of Object.values(mod)) if (v) (cliente ? clientes : servidores).add(v);
    if (cliente) continue; // o que o cliente importa já roda no navegador
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:import|export)\s+(?!type\b)[^"';]*?from\s+["']([^"']+)["']/g)) {
      const alvo = resolver(f, m[1]);
      if (alvo && /\.tsx$/.test(alvo) && /[\\/](app|components)[\\/]/.test(alvo)) fila.push(alvo);
    }
  }
  // Componentes cliente de bibliotecas usados pelas páginas
  for (const lib of ["next/link", "next/image"]) {
    const mod = await import(/* @vite-ignore */ lib);
    for (const v of Object.values(mod)) if (v) clientes.add(v);
  }
  return { clientes, servidores };
}

const nomeDe = (t: unknown) => (typeof t === "function" ? t.name : (t as any)?.displayName ?? (t as any)?.render?.name) || "Anônimo";

function naoAtravessa(v: unknown, caminho: string, problemas: string[], vistos = new Set<object>()) {
  if (v === null || typeof v !== "object") return;
  if (vistos.has(v)) return;
  vistos.add(v);
  if (Prisma.Decimal.isDecimal(v) || (v as object).constructor?.name === "Decimal") { problemas.push(`${caminho}: Decimal (${String(v)})`); return; }
  if (isValidElement(v)) return; // elementos são percorridos à parte
  if (v instanceof Date) return;
  if (Array.isArray(v)) { v.forEach((x, i) => naoAtravessa(x, `${caminho}[${i}]`, problemas, vistos)); return; }
  if (v instanceof Map) { for (const [k, x] of v) naoAtravessa(x, `${caminho}<${String(k)}>`, problemas, vistos); return; }
  if (v instanceof Set) { let i = 0; for (const x of v) naoAtravessa(x, `${caminho}{${i++}}`, problemas, vistos); return; }
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) { problemas.push(`${caminho}: objeto de classe ${(v as object).constructor?.name ?? "?"}`); return; }
  for (const [k, x] of Object.entries(v)) naoAtravessa(x, `${caminho}.${k}`, problemas, vistos);
}

/** Os elementos que vêm dentro de uma prop (children, ou slots como `actions`), em qualquer profundidade */
function elementosEm(v: unknown, saida: unknown[], vistos = new Set<object>()) {
  if (v === null || typeof v !== "object" || vistos.has(v)) return;
  vistos.add(v);
  if (isValidElement(v)) { saida.push(v); return; }
  if (Array.isArray(v)) { v.forEach((x) => elementosEm(x, saida, vistos)); return; }
  if (Object.getPrototypeOf(v) === Object.prototype) for (const x of Object.values(v)) elementosEm(x, saida, vistos);
}

/**
 * Monta a página (o elemento que ela devolveu) até a fronteira e confere o que vai ao cliente.
 * `paginaRel`: o arquivo da página, relativo à raiz (ex.: "app/(dashboard)/ordens/[id]/page.tsx").
 */
export async function conferirFronteira(paginaRel: string, arvore: unknown): Promise<Fronteira> {
  const { clientes, servidores } = await mapearComponentes(paginaRel);
  const problemas: string[] = [];
  const achados: Fronteira["clientes"] = [];

  async function percorrer(no: unknown, onde: string, profundidade: number): Promise<void> {
    if (profundidade > 200) throw new Error(`árvore funda demais em ${onde}`);
    if (no === null || no === undefined || typeof no !== "object") return;
    if (typeof (no as any).then === "function") return percorrer(await (no as Promise<unknown>), onde, profundidade + 1);
    if (Array.isArray(no)) { for (const x of no) await percorrer(x, onde, profundidade + 1); return; }
    if (!isValidElement(no)) return;
    const el = no as ReactElement<Record<string, unknown>>;
    const { type } = el;
    const props = (el.props ?? {}) as Record<string, unknown>;
    // Tag do HTML, Fragment, Suspense, Provider: segue pelos filhos
    if (typeof type === "string" || typeof type === "symbol" || (typeof type === "object" && (type as any)?.$$typeof === Symbol.for("react.context"))) {
      const filhos: unknown[] = [];
      elementosEm(props.children, filhos);
      for (const f of filhos) await percorrer(f, onde, profundidade + 1);
      return;
    }
    const nome = nomeDe(type);
    if (typeof type === "function" && !clientes.has(type)) {
      // Componente de servidor (do projeto ou local da página): roda e segue
      let r: unknown = SEM_FIM;
      try { r = await (type as (p: unknown) => unknown)(props); } catch (e) {
        if (!servidores.has(type)) { problemas.push(`${onde} › ${nome}: não rodou no servidor (${(e as Error).message.split("\n")[0]}) — é cliente de biblioteca?`); return; }
        throw e;
      }
      return percorrer(r, `${onde} › ${nome}`, profundidade + 1);
    }
    // Fronteira: componente cliente. As props (menos os elementos) vão ao navegador
    const { children, ...resto } = props;
    const semElementos: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(resto)) if (!isValidElement(v)) semElementos[k] = v;
    achados.push({ nome, props: semElementos });
    naoAtravessa(semElementos, `${onde} › <${nome}>`, problemas);
    const filhos: unknown[] = [];
    elementosEm(children, filhos);
    for (const v of Object.values(resto)) elementosEm(v, filhos);
    for (const f of filhos) await percorrer(f, `${onde} › <${nome}>`, profundidade + 1);
  }

  await percorrer(arvore, path.basename(path.dirname(paginaRel)), 0);
  return { problemas, clientes: achados };
}

/**
 * Cópia com as datas em texto ISO e o resto intacto (um Decimal continua Decimal): é o que se compara com
 * `JSON.parse(JSON.stringify(x))` — iguais só quando x não tem nada que o JSON transforme além das datas.
 */
export function datasEmTexto(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(datasEmTexto);
  if (v === null || typeof v !== "object" || Object.getPrototypeOf(v) !== Object.prototype) return v;
  const saida: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (x !== undefined && typeof x !== "function") saida[k] = datasEmTexto(x);
  return saida;
}

/** Nenhum Decimal (em qualquer profundidade)? Para a "função de dados" de uma página, fora da árvore. */
export function decimaisEm(v: unknown, caminho = "dados"): string[] {
  const problemas: string[] = [];
  naoAtravessa(v, caminho, problemas);
  return problemas;
}

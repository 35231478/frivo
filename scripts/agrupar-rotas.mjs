#!/usr/bin/env node
/**
 * Agrupa as rotas dinâmicas de app/api na hora da compilação, para caber no limite de 2.048 rotas por deploy da
 * Vercel (cada rota com [id] vira 3 entradas lá). O código-fonte não muda. Ver docs/limite-de-rotas-vercel.md.
 *
 * Para cada prefixo fixo com 2 ou mais rotas dinâmicas: cada route.ts dinâmico vira rota.ts (o Next ignora o nome) e
 * nasce um só app/api/PREFIXO/[...rota]/route.ts, que entrega o pedido pelo lib/http/despachante-rotas.
 * Quem chama é o scripts/build.mjs, antes do next build, só com VERCEL=1, CI=true ou FRIVO_AGRUPAR_ROTAS=1.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const API = "app/api";
/** O que foi feito, para desfazer (gravado ANTES de mexer: um build morto no meio é desfeito no seguinte) */
export const DIARIO = ".agrupar-rotas.json";
export const LIMITE_VERCEL = 2048;
export const TETO_FRIVO = 1500;

const ARQUIVO_DE_ROTA = /^route\.(ts|tsx|js|jsx)$/;
const FORA_DO_CODIGO = new Set(["node_modules", "tests", "docs", "public", "prisma"]);

export const ehDinamico = (segmento) => segmento.startsWith("[");
/** O tamanho de uma lista de rotas dinâmicas na Vercel (3 entradas cada) mais as fixas do Next */
export const entradasNaVercel = (dinamicas) => dinamicas * 3 + 40;
export const deveAgrupar = (env) => !!env.VERCEL || env.CI === "true" || env.FRIVO_AGRUPAR_ROTAS === "1";

function* andar(raiz, rel) {
  for (const e of readdirSync(path.join(raiz, rel), { withFileTypes: true })) {
    const filho = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) yield* andar(raiz, filho);
    else if (e.isFile()) yield filho;
  }
}

/** Por que a rota não entra num grupo (o Next precisa vê-la como ela é); null = entra */
function motivoDeFora(padrao, fonte) {
  if (/\[\.\.\.nextauth\]/.test(padrao)) return "Auth.js";
  if (/\[\[\.\.\./.test(padrao)) return "opcional ([[...x]])";
  if (/(^|\/)[(@_]/.test(padrao)) return "pasta especial do Next";
  if (/export\s+const\s+runtime\s*=\s*["'](experimental-)?edge["']/.test(fonte)) return "runtime edge";
  const config = fonte.match(/export\s+const\s+(revalidate|dynamicParams|fetchCache|preferredRegion)\b/);
  if (config) return config[1];
  if (/export\s+(async\s+)?(function|const)\s+generateStaticParams\b/.test(fonte)) return "generateStaticParams";
  if (/export\s+const\s+dynamic\s*=\s*["'](?!force-dynamic|auto)/.test(fonte)) return "dynamic";
  return null;
}

function maxDurationDe(arquivo, fonte) {
  const m = fonte.match(/export\s+const\s+maxDuration\s*=\s*([^;\n]+)/);
  if (!m) return null;
  if (!/^\d+\s*$/.test(m[1])) throw new Error(`[rotas] ${arquivo}: maxDuration precisa ser um número escrito (é "${m[1].trim()}").`);
  return Number(m[1]);
}

/** O tempo da função que não declara nada: functionDefaultTimeout do projeto na Vercel */
const TEMPO_PADRAO = 300;

/** Alguma rota sem maxDuration: o maior entre o declarado e o padrão. Todas declaram: o maior. Nenhuma: nada no grupo */
function tempoDoGrupo(rotas) {
  const declaradas = rotas.map((r) => r.maxDuration).filter((d) => d !== null);
  if (!declaradas.length) return null;
  return Math.max(...declaradas, ...(declaradas.length < rotas.length ? [TEMPO_PADRAO] : []));
}

/** As rotas dinâmicas de app/api no disco: { arquivo, padrao ("ordens/[id]/faturar"), prefixo ("ordens"), fora, maxDuration } */
export function lerRotas(raiz) {
  const rotas = [];
  for (const arquivo of andar(raiz, API)) {
    if (!ARQUIVO_DE_ROTA.test(path.posix.basename(arquivo))) continue;
    const padrao = path.posix.dirname(arquivo).slice(API.length + 1);
    const segmentos = padrao.split("/");
    const primeira = segmentos.findIndex(ehDinamico);
    if (primeira < 0) continue;
    const fonte = readFileSync(path.join(raiz, arquivo), "utf8");
    rotas.push({ arquivo, padrao, prefixo: segmentos.slice(0, primeira).join("/"), fora: motivoDeFora(padrao, fonte), maxDuration: maxDurationDe(arquivo, fonte) });
  }
  return rotas.sort((a, b) => (a.padrao < b.padrao ? -1 : 1));
}

/** A rota pode receber um caminho que começa com o prefixo? ("contratos/[id]/itens" recebe "contratos/itens/…") */
function alcanca(padrao, prefixo) {
  const s = padrao.split("/"), p = prefixo.split("/");
  for (let i = 0; i < p.length; i++) {
    if (s[i] === undefined) return false;
    if (s[i].startsWith("[...")) return true;
    if (!ehDinamico(s[i]) && s[i] !== p[i]) return false;
  }
  return s.length > p.length;
}

/**
 * Os grupos: um por prefixo fixo com 2 ou mais rotas dinâmicas. Prefixo com alguma rota "de fora" não agrupa (o Next
 * recusa [id] e [...rota] na mesma pasta). A tabela leva também as rotas de um prefixo de cima que alcançam este: sem
 * o grupo, o Next cairia nelas quando nada aqui serve; com ele, o [...rota] atende primeiro.
 */
export function planejar(rotas) {
  const porPrefixo = new Map();
  for (const r of rotas) porPrefixo.set(r.prefixo, [...(porPrefixo.get(r.prefixo) ?? []), r]);
  const grupos = [];
  for (const [prefixo, proprias] of porPrefixo) {
    if (!prefixo || proprias.length < 2 || proprias.some((r) => r.fora)) continue;
    const deCima = rotas.filter((r) => r.prefixo !== prefixo && !r.fora && `${prefixo}/`.startsWith(r.prefixo ? `${r.prefixo}/` : "") && alcanca(r.padrao, prefixo));
    const todas = [...proprias, ...deCima];
    grupos.push({ prefixo, arquivo: `${API}/${prefixo}/[...rota]/route.ts`, proprias, rotas: todas, maxDuration: tempoDoGrupo(todas) });
  }
  return grupos.sort((a, b) => (a.prefixo < b.prefixo ? -1 : 1));
}

const renomeada = (arquivo) => arquivo.replace(/route(\.\w+)$/, "rota$1");
const semExtensao = (arquivo) => arquivo.replace(/\.\w+$/, "");

/** O route.ts gerado de um grupo. `renomeadas`: as rotas que viraram rota.ts (as outras continuam em route.ts) */
export function fonteDoGrupo(grupo, renomeadas) {
  const linhas = grupo.rotas.map((r) => {
    const alvo = semExtensao(renomeadas.has(r.arquivo) ? renomeada(r.arquivo) : r.arquivo);
    return `  [${JSON.stringify(r.padrao)}, () => import(${JSON.stringify(`@/${alvo}`)})],`;
  });
  return [
    "// Gerado na compilação por scripts/agrupar-rotas.mjs. Não editar nem gravar no repositório.",
    `import { despachante } from "@/lib/http/despachante-rotas";`,
    "",
    `export const dynamic = "force-dynamic";`,
    `export const runtime = "nodejs";`,
    ...(grupo.maxDuration === null ? [] : [`export const maxDuration = ${grupo.maxDuration};`]),
    "",
    `export const { GET, HEAD, OPTIONS, POST, PUT, DELETE, PATCH } = despachante(${JSON.stringify(grupo.prefixo)}, [`,
    ...linhas,
    "]);",
    "",
  ].join("\n");
}

/** Os arquivos do código que importam uma rota renomeada (app/api/ia/acoes usa as da OS e do contrato), já com o nome novo */
export function reescreverImportadores(raiz, renomeadas) {
  const semExt = new Set([...renomeadas].map(semExtensao));
  const mudancas = [];
  const pastas = readdirSync(raiz, { withFileTypes: true }).filter((e) => !e.name.startsWith(".") && !FORA_DO_CODIGO.has(e.name));
  const arquivos = pastas.flatMap((e) => (e.isDirectory() ? [...andar(raiz, e.name)] : e.isFile() ? [e.name] : []));
  for (const arquivo of arquivos) {
    if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(arquivo)) continue;
    const antes = readFileSync(path.join(raiz, arquivo), "utf8");
    const depois = antes.replace(/(["'`])((?:@\/|\.{1,2}\/)[^"'`\n]*?)route(\.\w+)?\1/g, (tudo, aspa, base, ext = "") => {
      const alvo = base.startsWith("@/") ? base.slice(2) : path.posix.join(path.posix.dirname(arquivo), base, ".") + "/";
      return semExt.has(path.posix.normalize(`${alvo}route`)) ? `${aspa}${base}rota${ext}${aspa}` : tudo;
    });
    if (depois !== antes) mudancas.push({ arquivo, antes, depois });
  }
  return mudancas;
}

/** Volta tudo ao que era, pelo diário. Sem diário, nada a fazer. Cada passo confere o disco: pode rodar de novo */
export function desfazer(raiz) {
  const diario = path.join(raiz, DIARIO);
  if (!existsSync(diario)) return false;
  const d = JSON.parse(readFileSync(diario, "utf8"));
  for (const pasta of d.criadas) rmSync(path.join(raiz, pasta), { recursive: true, force: true });
  // O conteúdo antes do nome: um importador pode ser, ele mesmo, uma rota renomeada
  for (const { arquivo, antes, depois } of d.editados) {
    const onde = [renomeada(arquivo), arquivo].map((a) => path.join(raiz, a)).find((a) => existsSync(a));
    if (onde && readFileSync(onde, "utf8") === depois) writeFileSync(onde, antes);
  }
  for (const [de, para] of d.renomeados) {
    if (existsSync(path.join(raiz, para)) && !existsSync(path.join(raiz, de))) renameSync(path.join(raiz, para), path.join(raiz, de));
  }
  rmSync(diario);
  return true;
}

/** Agrupa no disco e devolve o resumo. Se algo falhar no meio, desfaz e sobe o erro */
export function agrupar(raiz) {
  desfazer(raiz);
  const rotas = lerRotas(raiz);
  const grupos = planejar(rotas);
  const renomeadas = new Set(grupos.flatMap((g) => g.proprias.map((r) => r.arquivo)));
  for (const a of renomeadas) if (existsSync(path.join(raiz, renomeada(a)))) throw new Error(`[rotas] ${renomeada(a)} já existe: o nome rota.* é reservado para o agrupamento.`);
  for (const g of grupos) if (existsSync(path.join(raiz, path.posix.dirname(g.arquivo)))) throw new Error(`[rotas] ${g.arquivo} já existe.`);
  const editados = reescreverImportadores(raiz, renomeadas);
  const renomeados = [...renomeadas].map((a) => [a, renomeada(a)]);
  writeFileSync(path.join(raiz, DIARIO), JSON.stringify({ criadas: grupos.map((g) => path.posix.dirname(g.arquivo)), renomeados, editados }));
  try {
    for (const { arquivo, depois } of editados) writeFileSync(path.join(raiz, arquivo), depois);
    for (const [de, para] of renomeados) renameSync(path.join(raiz, de), path.join(raiz, para));
    for (const g of grupos) {
      mkdirSync(path.join(raiz, path.posix.dirname(g.arquivo)), { recursive: true });
      writeFileSync(path.join(raiz, g.arquivo), fonteDoGrupo(g, renomeadas));
    }
  } catch (e) {
    desfazer(raiz);
    throw e;
  }
  return { grupos: grupos.length, agrupadas: renomeadas.size, soltas: rotas.length - renomeadas.size, importadores: editados.length };
}

/** As rotas dinâmicas do app inteiro (páginas e APIs) antes e depois de agrupar: a conta do limite da Vercel */
export function contar(raiz) {
  // "[" em qualquer ponto: as janelas por cima da tela, @camada/(.)ordens/(.)[id], também contam
  const padroes = [...andar(raiz, "app")].filter((a) => /\/(route|page)\.(ts|tsx|js|jsx)$/.test(a) && a.includes("["));
  const grupos = planejar(lerRotas(raiz));
  const antes = padroes.length;
  const depois = antes - grupos.reduce((s, g) => s + g.proprias.length, 0) + grupos.length;
  return { antes, depois };
}

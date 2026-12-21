// ROBÔ DE VARREDURA — descoberta das rotas (tests/robo/README.md).
// Lê app/**/page.tsx: tira os grupos "(x)", ignora as camadas paralelas "@x" e as interceptações "(.)", "(..)"
// (são a mesma tela aberta por cima da lista; a rota de verdade já está na lista). Cada rota vira um padrão
// ("/clientes/[id]") e uma expressão para reconhecer os links encontrados durante a varredura ("/clientes/abc123").
import fs from "node:fs";
import path from "node:path";

/** Lista os arquivos page.tsx (ou .ts/.jsx/.js) a partir de uma pasta, com o caminho relativo à pasta. */
function listarPaginas(raiz, rel = "") {
  const saida = [];
  for (const e of fs.readdirSync(path.join(raiz, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) saida.push(...listarPaginas(raiz, r));
    else if (/^page\.(tsx|ts|jsx|js)$/.test(e.name)) saida.push(rel);
  }
  return saida;
}

/** Converte o caminho da pasta (relativo a app/) no padrão da URL; null quando não é rota própria. */
export function padraoDaPasta(pasta) {
  const partes = pasta.split("/").filter(Boolean);
  if (partes.some((p) => p.startsWith("@") || /^\(\.{1,3}\)/.test(p) || p.startsWith("_"))) return null;
  const url = partes.filter((p) => !/^\(.*\)$/.test(p));
  return "/" + url.join("/");
}

/** O grupo de primeiro nível ("dashboard", "portal", "publico", "auth", "impressao") ou a pasta solta ("tecnico"). */
export function grupoDaPasta(pasta) {
  const p = pasta.split("/")[0] ?? "";
  return p.replace(/^\((.*)\)$/, "$1");
}

/** Quem a rota atende: interno (escritório), tecnico (app), portal (cliente), publico (sem login). */
export function areaDaRota(padrao, grupo) {
  if (padrao === "/tecnico") return "tecnico";
  if (padrao.startsWith("/portal")) {
    return /^\/portal\/(login|esqueci-senha|definir-senha|trocar-senha)$|^\/portal$/.test(padrao) ? "portal-entrada" : "portal";
  }
  if (grupo === "publico" || grupo === "auth" || padrao === "/offline") return "publico";
  return "interno"; // dashboard e impressão
}

export const ehDinamica = (padrao) => /\[/.test(padrao);

/** Expressão que reconhece um caminho concreto da rota ("[id]" = um segmento; "[...x]" = um ou mais). */
export function regexDoPadrao(padrao) {
  const corpo = padrao
    .split("/")
    .filter(Boolean)
    .map((s) => (/^\[\.\.\..+\]$/.test(s) ? "[^?#]+" : /^\[.+\]$/.test(s) ? "[^/?#]+" : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("/");
  return new RegExp(`^/${corpo}/?$`);
}

/** O módulo do relatório: o primeiro segmento ("financeiro", "configuracoes", "portal", "tecnico"...). */
export function moduloDaRota(padrao) {
  const [, a = "", b = ""] = padrao.split("/");
  if (a === "portal") return "portal";
  if (a === "configuracoes" || a === "financeiro") return b && !b.startsWith("[") ? `${a}/${b}` : a;
  return a || "inicio";
}

/** Todas as rotas da pasta app/, ordenadas e sem repetição. */
export function descobrirRotas(pastaApp) {
  const vistas = new Map();
  for (const pasta of listarPaginas(pastaApp)) {
    const padrao = padraoDaPasta(pasta);
    if (!padrao || vistas.has(padrao)) continue;
    const grupo = grupoDaPasta(pasta);
    vistas.set(padrao, {
      padrao,
      arquivo: `app/${pasta}/page.tsx`.replace("//", "/"),
      grupo,
      area: areaDaRota(padrao, grupo),
      dinamica: ehDinamica(padrao),
      modulo: moduloDaRota(padrao),
    });
  }
  return [...vistas.values()].sort((a, b) => a.padrao.localeCompare(b.padrao));
}

/**
 * Casa os links vistos na varredura com as rotas dinâmicas: devolve Map(padrão → caminho concreto), o primeiro link de
 * cada rota. Uma rota estática nunca "pega" um link de outra (/clientes/novo não vira /clientes/[id]).
 */
export function resolverDinamicas(rotas, hrefs) {
  const estaticas = new Set(rotas.filter((r) => !r.dinamica).map((r) => r.padrao));
  const dinamicas = rotas.filter((r) => r.dinamica).map((r) => ({ ...r, re: regexDoPadrao(r.padrao) }));
  // as mais específicas primeiro (mais segmentos fixos): /ordens/[id]/atividades/[a]/executar antes de /ordens/[id]
  dinamicas.sort((a, b) => b.padrao.split("/").length - a.padrao.split("/").length);
  const achadas = new Map();
  for (const bruto of hrefs) {
    const caminho = String(bruto).split(/[?#]/)[0].replace(/\/$/, "") || "/";
    if (estaticas.has(caminho)) continue;
    const r = dinamicas.find((d) => d.re.test(caminho));
    if (r && !r.padrao.includes("[...") && !achadas.has(r.padrao)) achadas.set(r.padrao, caminho);
  }
  return achadas;
}

/** Caminho de teste para uma rota pública de token: um token que não existe (a tela tem de dar 404, não erro). */
export function caminhoComTokenInexistente(padrao) {
  return padrao.replace(/\[\.\.\.[^\]]+\]/g, "robo-nao-existe").replace(/\[[^\]]+\]/g, "robo-token-inexistente");
}

// ROBÔ DE PERMISSÕES — o catálogo das rotas de API, lido do código (app/api/**/route.ts).
// Para cada método exportado (GET, POST, PUT, PATCH, DELETE) guarda as permissões que o código cita:
//   obrigatorias: exigirPermissao("modulo", "acao")  → sem ela, 403;
//   alternativas: exigirAlgumaPermissao([...]) e pode(..., "modulo", "acao") → uma porta entre várias (ou um corte de campo).
// É uma leitura de texto, não um compilador: o que vem de ajudante (rotasColecao, listas em constantes) fica sem
// permissão citada e o robô trata como "só login" (a lista vai para revisão, não vira achado sozinha).
import fs from "node:fs";
import path from "node:path";

const METODOS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** Rotas que não são do sistema logado: entrada, robôs de fora e links públicos (têm suítes próprias). */
export const API_FORA = /^\/api\/(auth|portal-auth|cron|webhooks|publico|inter|integracoes\/.*webhook|push\/vapid)(\/|$)/;

function arquivos(dir) {
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...arquivos(p));
    else if (d.name === "route.ts" || d.name === "route.js") out.push(p);
  }
  return out;
}

/** "app/api/clientes/[id]/route.ts" → "/api/clientes/[id]" (grupos "(x)" somem). */
export function rotaDoArquivo(arquivo, raiz) {
  const rel = path.relative(raiz, path.dirname(arquivo)).split(path.sep).filter((s) => !/^\(.*\)$/.test(s));
  return "/" + ["api", ...rel].join("/").replace(/^api\/api/, "api");
}

/** As permissões citadas num trecho de código. */
export function permissoesCitadas(codigo) {
  const obrigatorias = [];
  const alternativas = [];
  for (const m of codigo.matchAll(/exigirPermissao\(\s*"(\w+)"\s*(?:,\s*"(\w+)")?\s*\)/g)) obrigatorias.push([m[1], m[2] ?? "visualizar"]);
  for (const m of codigo.matchAll(/exigirAlgumaPermissao\(\s*\[([\s\S]*?)\]\s*\)/g)) {
    for (const p of m[1].matchAll(/\[\s*"(\w+)"\s*,\s*"(\w+)"\s*\]/g)) alternativas.push([p[1], p[2]]);
  }
  for (const m of codigo.matchAll(/\bpode\([^()]*?,\s*"(\w+)"\s*,\s*"(\w+)"/g)) alternativas.push([m[1], m[2]]);
  const unico = (l) => [...new Map(l.map((p) => [p.join("."), p])).values()];
  return { obrigatorias: unico(obrigatorias), alternativas: unico(alternativas) };
}

/** Separa o código de cada método exportado (o resto do arquivo vale para todos: ajudantes locais). */
function trechosPorMetodo(codigo) {
  const marcas = [];
  for (const m of codigo.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b|export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) {
    marcas.push({ metodo: m[1] ?? m[2], ini: m.index });
  }
  return marcas.map((m, i) => ({ metodo: m.metodo, trecho: codigo.slice(m.ini, marcas[i + 1]?.ini ?? codigo.length) }));
}

/** Todos os métodos de todas as rotas de API, com as permissões citadas. */
export function handlersDaApi(pastaApi) {
  const raiz = path.dirname(pastaApi);
  const lista = [];
  for (const arq of arquivos(pastaApi).sort()) {
    const codigo = fs.readFileSync(arq, "utf8");
    const rota = rotaDoArquivo(arq, raiz);
    const trechos = trechosPorMetodo(codigo);
    // ajudantes do próprio arquivo (funções fora dos exports): o "export const GET = (...) => trocar(true)" chama um deles
    const doArquivo = permissoesCitadas(codigo.replace(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b[\s\S]*?(?=export\s|$)/g, ""));
    for (const { metodo, trecho } of trechos) {
      if (!METODOS.includes(metodo)) continue;
      let p = permissoesCitadas(trecho);
      if (!p.obrigatorias.length && !p.alternativas.length) p = doArquivo;
      lista.push({ arquivo: path.relative(path.dirname(raiz), arq), rota, metodo, ...p });
    }
  }
  return lista;
}

/** Que registro vai em cada parâmetro: pelo segmento de antes ("clientes/[id]" → cliente). */
const TIPO_DO_SEGMENTO = {
  clientes: "cliente", unidades: "unidade", equipamentos: "equipamento", ordens: "os", orcamentos: "orcamento",
  contratos: "contrato", "contas-receber": "contaReceber", "contas-pagar": "contaPagar", pmocs: "pmoc", pmoc: "pmoc",
  medicoes: "medicao", notas: "nota", "notas-fiscais": "nota", projetos: "projeto", tecnicos: "tecnico", colaboradores: "tecnico",
  veiculos: "veiculo", usuarios: "usuario", anexos: "anexoOs",
};

export const ID_FALSO = "robo0inexistente0000000000";

/**
 * Troca os parâmetros da rota por ids. `ids` = { cliente, os, ... } da empresa escolhida; o parâmetro sem tipo conhecido
 * (ou sem registro daquele tipo) recebe o id falso. Devolve { url, tipos } (tipos = os registros de verdade usados).
 */
export function montarUrl(rota, ids = {}) {
  const segs = rota.split("/");
  const tipos = [];
  const saida = segs.map((s, i) => {
    const m = /^\[\[?(\.\.\.)?(\w+)\]?\]$/.exec(s);
    if (!m) return s;
    if (m[1]) return "robo";
    const tipo = TIPO_DO_SEGMENTO[segs[i - 1]];
    if (tipo && ids[tipo]) { tipos.push(tipo); return ids[tipo]; }
    return ID_FALSO;
  });
  return { url: saida.join("/"), tipos };
}

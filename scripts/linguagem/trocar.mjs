#!/usr/bin/env node
/**
 * As TROCAS DE PALAVRA da casa, aplicadas por cima de qualquer branch.
 *
 *   node scripts/linguagem/trocar.mjs                 mostra o que mudaria, sem gravar
 *   node scripts/linguagem/trocar.mjs --gravar        grava
 *   node scripts/linguagem/trocar.mjs --grupo erros   só um grupo (nomes, erros)
 *   node scripts/linguagem/trocar.mjs --conferir      sai com erro se sobrou texto antigo (para o CI ou depois de um merge)
 *
 * A tabela é scripts/linguagem/trocas.tsv, uma troca por linha:
 *   grupo · antigo · novo · onde · exceto
 *   - antigo e novo: o texto inteiro, como aparece no código (sem as aspas). Só troca quando o texto é igual do começo
 *     ao fim: "Status" não mexe em "Status da obra". Num texto com variável, cada pedaço entre as variáveis é um texto.
 *   - onde: "*" (todo o código), "testes" (todos os testes) ou caminhos separados por espaço; pasta termina com "/".
 *   - exceto: caminhos em que o texto antigo fica; pasta termina com "/".
 * Só muda texto entre aspas, em crase ou escrito na tela (JSX): nunca nome de variável, comentário, rota ou tipo.
 * Rodar duas vezes dá o mesmo resultado.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TABELA = path.join(RAIZ, "scripts/linguagem/trocas.tsv");
const CODIGO = ["app", "components", "lib"];
/** Nunca: boleto do Inter e do Itaú, webhooks e a integração da nota (arquivos travados) */
const TRAVADOS = [/^lib\/bancos\//, /itau/i, /webhook/i, /plugnotas-api/, /inter-intocado/];

const K = ts.SyntaxKind;
const TEXTO = new Set([K.StringLiteral, K.NoSubstitutionTemplateLiteral, K.TemplateHead, K.TemplateMiddle, K.TemplateTail, K.JsxText]);

/** O texto sem as aspas, a crase ou o "${": [começo, conteúdo, fim] */
export function partes(no, fonte) {
  if (no.kind === K.JsxText) {
    const bruto = fonte.slice(no.pos, no.end);
    const [ini] = bruto.match(/^\s*/), [fim] = bruto.slice(ini.length).match(/\s*$/);
    return [ini, bruto.slice(ini.length, bruto.length - fim.length).replace(/\s+/g, " "), fim];
  }
  const t = fonte.slice(no.getStart(), no.end);
  const fim = no.kind === K.TemplateHead || no.kind === K.TemplateMiddle ? 2 : 1;
  return [t.slice(0, 1), t.slice(1, t.length - fim), t.slice(t.length - fim)];
}

/** Os textos do arquivo que a pessoa pode ler. Classe, data-*, caminho de import e chave ficam de fora. */
export function textos(fonte, arquivo) {
  const sf = ts.createSourceFile(arquivo, fonte, ts.ScriptTarget.Latest, true, arquivo.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const saida = [];
  (function ver(no) {
    if (ts.isImportDeclaration(no) || ts.isExportDeclaration(no) || ts.isTypeNode(no)) return;
    if (ts.isJsxAttribute(no) && /^(className|data-|id$|name$|href$|type$|role$|key$)/.test(no.name.getText(sf))) return;
    if (TEXTO.has(no.kind)) {
      const [ini, conteudo, fim] = partes(no, fonte);
      if (conteudo.trim()) saida.push({ pos: no.kind === K.JsxText ? no.pos : no.getStart(sf), end: no.end, ini, conteudo, fim });
      return;
    }
    ts.forEachChild(no, ver);
  })(sf);
  return saida;
}

export function lerTabela(arquivo = TABELA) {
  return fs.readFileSync(arquivo, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l, i) => {
    const [grupo, antigo, novo, onde, exceto = ""] = l.split("\t");
    if (!grupo || !antigo || novo === undefined || !onde) throw new Error(`Linha ${i + 1} da tabela incompleta: ${l}`);
    return { grupo, antigo, novo, onde: onde.split(" "), exceto: exceto.split(" ").filter(Boolean) };
  });
}

const dentro = (arquivo, lista) => lista.some((o) => o === arquivo || (o.endsWith("/") && arquivo.startsWith(o)) || (o === "testes" ? arquivo.startsWith("tests/") : o === "*" && !arquivo.startsWith("tests/")));
export const travado = (arquivo) => TRAVADOS.some((r) => r.test(arquivo));

/** As trocas de um arquivo: a linha com o caminho vence a que vale para todo o código */
function trocasDe(arquivo, tabela) {
  const m = new Map();
  for (const t of tabela) {
    if (!dentro(arquivo, t.onde) || dentro(arquivo, t.exceto)) continue;
    const especifica = t.onde.some((o) => o.includes("/"));
    if (!m.has(t.antigo) || especifica) m.set(t.antigo, t);
  }
  return m;
}

export function trocarFonte(fonte, arquivo, tabela) {
  const m = trocasDe(arquivo, tabela);
  if (!m.size || travado(arquivo)) return { fonte, feitas: [] };
  const lista = textos(fonte, arquivo);
  const tem = new Set(lista.map((t) => t.conteudo));
  // Corrente (Status → Situação e Situação → Avisos no mesmo arquivo): a segunda só vale enquanto a primeira não foi feita
  const elos = new Map();
  for (const t of m.values()) if (m.has(t.novo)) elos.set(t.novo, t.antigo);
  const feitas = [];
  let saida = fonte;
  for (const t of lista.reverse()) {
    const r = m.get(t.conteudo);
    if (!r || (elos.has(t.conteudo) && !tem.has(elos.get(t.conteudo)))) continue;
    saida = saida.slice(0, t.pos) + t.ini + r.novo + t.fim + saida.slice(t.end);
    feitas.push(r);
  }
  return { fonte: saida, feitas };
}

export function* arquivos(raiz = RAIZ, pastas = [...CODIGO, "tests"]) {
  for (const p of pastas) for (const f of fs.readdirSync(path.join(raiz, p), { recursive: true }))
    if (/\.tsx?$/.test(f) && !f.endsWith(".d.ts")) yield path.posix.join(p, f.split(path.sep).join("/"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv.slice(2);
  const grupo = arg.includes("--grupo") ? arg[arg.indexOf("--grupo") + 1] : null;
  const tabela = lerTabela().filter((t) => !grupo || t.grupo === grupo);
  let nArquivos = 0, nTrocas = 0;
  for (const a of arquivos()) {
    const cheio = path.join(RAIZ, a);
    const r = trocarFonte(fs.readFileSync(cheio, "utf8"), a, tabela);
    if (!r.feitas.length) continue;
    nArquivos++; nTrocas += r.feitas.length;
    if (arg.includes("--gravar")) fs.writeFileSync(cheio, r.fonte);
    else for (const t of r.feitas) console.log(`${a}: ${t.antigo} → ${t.novo}`);
  }
  console.log(`${nTrocas} trocas em ${nArquivos} arquivos${arg.includes("--gravar") ? "" : " (nada gravado)"}`);
  if (arg.includes("--conferir") && nTrocas) process.exit(1);
}

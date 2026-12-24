/**
 * Guarda da linguagem, terceira parte (24/12/2026, pedido do Edione): o que a pessoa lê quando algo dá errado diz o
 * que houve e o próximo passo, sem termo técnico. Três regras, contadas por arquivo:
 *   semPasso    erro que para no problema ("CPF inválido.", "Conta não encontrada", "Sem permissão para editar.")
 *   tecnico     termo de programação em texto de tela (servidor, requisição, token, SQL, JSON, endpoint…)
 *   travessao   travessão no meio da frase ("sem conexão — tente de novo"): use ponto, vírgula ou dois-pontos
 *
 * O teto por arquivo fica em linguagem-proximo-passo.json e só desce. Aqui a limpeza não obriga a regravar: assim
 * dois PRs que limpam textos ao mesmo tempo não derrubam um ao outro. Para baixar o teto:
 *   PROXIMO_PASSO=atualizar npx vitest run tests/unit/linguagem-proximo-passo.test.ts
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const RAIZ = path.resolve(__dirname, "../..");
const TETO = path.join(__dirname, "linguagem-proximo-passo.json");
const REGRAS = ["semPasso", "tecnico", "travessao"] as const;
type Regra = (typeof REGRAS)[number];
type Contagem = Record<Regra, Record<string, number>>;

/** Fora: o que ninguém lê na tela (rotinas, avisos entre sistemas, instrução para a IA), texto legal e de venda, e o Inter, travado. */
const FORA = /^(?:app\/api\/(?:cron|webhooks|dev)\/|app\/\(publico\)\/\((?:institucional|marketing)\)\/|components\/marketing\/|lib\/(?:ia|bancos)\/|lib\/inter-api|lib\/financeiro\/inter-|lib\/nfse\/(?:lc116|tabelas)|components\/config\/bancos\/(?:emissao|gaveta)-inter)|\.(?:test|spec)\.|\.d\.ts$/;

const PARA_NO_PROBLEMA = /(?:(?<![\p{L}])(?:inválid[oa]s?|não encontrad[oa]s?|obrigatóri[oa]s?|expirad[oa]s?)|^(?:Não foi possível|Falha a[oe]|Erro a[oe]|Sem permissão|Sem conexão)[^.:;—]*)\.?$/u;
const TECNICO = /(?<![\p{L}\p{N}_/.-])(?:servidor|requisição|requisições|token|endpoint|payload|backend|timeout|SQL|JSON|HTTP|webhook)(?![\p{L}\p{N}_/-])/u;
const TRAVESSAO = /[\p{Ll})”"] — [\p{Ll}]/u;
/** Rótulos com travessão que são nome, não frase */
const NOMES_COM_TRAVESSAO = /^Não concluída — precisa voltar|^Estrangeira — /;

export function regrasQuebradas(texto: string): Regra[] {
  const t = texto.replace(/\s+/g, " ").trim();
  if (!/\p{L}{2,} \p{L}/u.test(t) || /[{}<>]|=>|::|\b(?:SELECT|INSERT|UPDATE|ALTER|CREATE)\b/.test(t) || /^\[/.test(t)) return [];
  const r: Regra[] = [];
  if (/^[\p{Lu}X“"]/u.test(t) && PARA_NO_PROBLEMA.test(t) && !/[.;:] /.test(t)) r.push("semPasso");
  if (TECNICO.test(t)) r.push("tecnico");
  if (TRAVESSAO.test(t) && !NOMES_COM_TRAVESSAO.test(t)) r.push("travessao");
  return r;
}

/** Os textos de um arquivo: literais, modelos (com X no lugar de cada valor) e o texto solto do JSX. */
function textos(src: string, nome: string): { texto: string; linha: number }[] {
  const sf = ts.createSourceFile(nome, src, ts.ScriptTarget.Latest, true, nome.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: { texto: string; linha: number }[] = [];
  const guarda = (texto: string, n: ts.Node) => out.push({ texto, linha: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1 });
  const visita = (n: ts.Node): void => {
    // console.* e importação não aparecem para ninguém
    if (ts.isImportDeclaration(n) || (ts.isCallExpression(n) && /^console\./.test(n.expression.getText(sf)))) return;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) guarda(n.text, n);
    else if (ts.isTemplateExpression(n)) guarda(n.head.text + n.templateSpans.map((s) => "X" + s.literal.text).join(""), n);
    else if (ts.isJsxText(n)) guarda(n.text, n);
    ts.forEachChild(n, visita);
  };
  visita(sf);
  return out;
}

function listar(rel: string): string[] {
  return readdirSync(path.join(RAIZ, rel), { withFileTypes: true }).flatMap((e) => {
    const r = `${rel}/${e.name}`;
    if (e.isDirectory()) return listar(r);
    return /\.tsx?$/.test(e.name) && !FORA.test(r) ? [r] : [];
  });
}

const GATILHO = /inválid|não encontrad|obrigatóri|expirad|Não foi possível|Falha a|Erro a|Sem permissão|Sem conexão|servidor|requisiç|token|endpoint|payload|backend|timeout|SQL|JSON|HTTP|webhook| — /;

describe("guarda da linguagem: erro com o próximo passo", () => {
  const atual = Object.fromEntries(REGRAS.map((r) => [r, {}])) as Contagem;
  const trechos: Record<string, string[]> = {};
  for (const f of ["app", "components", "lib"].flatMap(listar).sort()) {
    const src = readFileSync(path.join(RAIZ, f), "utf8");
    if (!GATILHO.test(src)) continue;
    for (const { texto, linha } of textos(src, f)) {
      for (const r of regrasQuebradas(texto)) {
        atual[r][f] = (atual[r][f] ?? 0) + 1;
        (trechos[`${r} ${f}`] ??= []).push(`    ${f}:${linha}  ${texto.replace(/\s+/g, " ").trim().slice(0, 110)}`);
      }
    }
  }

  if (process.env.PROXIMO_PASSO === "atualizar") {
    it("regrava o teto: cada arquivo só desce", () => {
      const antes = existsSync(TETO) ? (JSON.parse(readFileSync(TETO, "utf8")) as Contagem) : null;
      const novo = Object.fromEntries(REGRAS.map((r) => [r, Object.fromEntries(Object.entries(atual[r])
        .map(([f, n]) => [f, antes ? Math.min(n, antes[r][f] ?? 0) : n] as const).filter(([, n]) => n > 0))]));
      writeFileSync(TETO, JSON.stringify(novo, null, 1) + "\n");
    });
    return;
  }

  const teto = JSON.parse(readFileSync(TETO, "utf8")) as Contagem;
  const COMO = {
    semPasso: 'diga também o que fazer: "CPF inválido: confira os dígitos.", "Conta não encontrada. Atualize a página.", "Sem permissão para editar. Fale com o administrador."',
    tecnico: "troque o termo técnico pelo que a pessoa entende e pode fazer",
    travessao: "troque o travessão por ponto, vírgula ou dois-pontos",
  } satisfies Record<Regra, string>;
  it.each(REGRAS)("%s: nenhum texto novo fora da regra", (r) => {
    const novos = Object.entries(atual[r]).filter(([f, n]) => n > (teto[r][f] ?? 0))
      .map(([f, n]) => `  ${f}: ${n} (teto ${teto[r][f] ?? 0})\n${trechos[`${r} ${f}`].join("\n")}`);
    expect(novos, `${COMO[r]}\n${novos.join("\n")}`).toEqual([]);
  });
});

describe("as três regras", () => {
  it("erro que para no problema é acusado; com o próximo passo, passa", () => {
    for (const t of ["CPF inválido", "Conta não encontrada.", "Sem permissão para editar contas.", "Não foi possível salvar a OS.", "Data de início obrigatória"]) expect(regrasQuebradas(t), t).toEqual(["semPasso"]);
    for (const t of ["CPF inválido: confira os dígitos.", "Conta não encontrada. Atualize a página.", "Sem permissão para editar contas. Fale com o administrador.", "Não foi possível salvar. Tente de novo.", "Informe a data de início."]) expect(regrasQuebradas(t), t).toEqual([]);
  });
  it("termo técnico é acusado; nome de coluna e rota passam", () => {
    expect(regrasQuebradas("Falta aplicar o SQL dos custos.")).toEqual(["tecnico"]);
    expect(regrasQuebradas("O servidor recusa quem não tem acesso.")).toEqual(["tecnico"]);
    expect(regrasQuebradas("/api/token/novo")).toEqual([]);
  });
  it("travessão no meio da frase é acusado; entre o código e o nome, passa", () => {
    expect(regrasQuebradas("Sem conexão — tente de novo.")).toEqual(["travessao"]);
    expect(regrasQuebradas("Contrato 12 — Clínica Norte")).toEqual([]);
  });
});

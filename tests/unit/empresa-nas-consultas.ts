/**
 * Leitor do código: as consultas ao banco (prisma.x.findMany, tx.x.update…) que não mostram de qual empresa são. Usado por
 * empresa-em-toda-consulta.test.ts. É leitura da árvore do TypeScript, não execução: a consulta passa quando
 *  - os argumentos citam a empresa (empresaId, empresa: {…}), direto ou nas variáveis e funções do arquivo que usam; ou
 *  - o registro foi conferido antes, na mesma função: uma chamada anterior com o mesmo id e a empresa, a sessão ou a guarda;
 *  - é o registro da própria pessoa logada.
 * Na leitura por partes (`lerPorPartes(filtro, (a) => prisma.x.findFirst(a))`), vale o filtro passado a ela.
 * Pedir a coluna de volta (select: { empresaId: true }) não é conferir.
 * Conferida em outro lugar (quem chama já trouxe o registro da empresa): `// sem-empresa: onde foi conferida`, na linha da
 * consulta ou na de cima. Vale só para aquela consulta, e quem revisa o PR lê o motivo.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { Prisma } from "@prisma/client";

const MODELOS = new Set(Prisma.dmmf.datamodel.models.map((m) => m.name[0].toLowerCase() + m.name.slice(1)));
const OPERACAO = /^(find|update|delete|upsert|count|aggregate|groupBy|create)/;
const PROFUNDIDADE = 3;
/** Um nome solto (id, onde) ou espalhado (...onde), nunca a propriedade de outro (os.id) nem a chave de um objeto (id:) */
const NOME_SOLTO = /(?<!\w|(?<!\.\.)\.)([A-Za-z_]\w*)\b(?!\s*:)/g;
const DECLARADA = /\/\/ sem-empresa: \S.{9,}/;

export type Consulta = { linha: number; tabela: string; operacao: string; funcao: string };

export function consultasSemEmpresa(arquivo: string, fonte: string): Consulta[] {
  if (!/prisma|tx\.|db\./.test(fonte)) return [];
  const sf = ts.createSourceFile(arquivo, fonte, ts.ScriptTarget.Latest, true, arquivo.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const declarado = new Map<string, string>();
  const anotar = (nome: string, texto: string) => declarado.set(nome, `${declarado.get(nome) ?? ""}\n${texto}`);
  const varrer = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) anotar(n.name.text, n.initializer.getText(sf));
    if (ts.isFunctionDeclaration(n) && n.name && n.body) anotar(n.name.text, n.body.getText(sf));
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const alvo = /^\w+/.exec(n.left.getText(sf));
      if (alvo) anotar(alvo[0], n.right.getText(sf));
    }
    ts.forEachChild(n, varrer);
  };
  varrer(sf);

  const citaEmpresa = (texto: string, nivel = 0, vistos = new Set<string>()): boolean => {
    if (/empresaId|empresa:\s*\{/.test(texto.replace(/empresaId:\s*true/g, ""))) return true;
    if (nivel > PROFUNDIDADE) return false;
    for (const [, nome] of texto.matchAll(NOME_SOLTO)) {
      if (vistos.has(nome) || !declarado.has(nome)) continue;
      vistos.add(nome);
      if (citaEmpresa(declarado.get(nome)!, nivel + 1, vistos)) return true;
    }
    return false;
  };

  /** Conferido antes, na mesma função de fora: outra chamada com o mesmo id e a empresa (ou a sessão, ou a guarda) */
  const conferidoAntes = (chamada: ts.CallExpression, texto: string): boolean => {
    const ids = [...texto.matchAll(NOME_SOLTO)].map((m) => m[1]).filter((n) => /ids?$/i.test(n) && !/^(usuarioId|userId)$/.test(n));
    let topo: ts.Node = chamada;
    while (topo.parent && !ts.isSourceFile(topo.parent)) topo = topo.parent;
    const antes: string[] = [];
    const juntar = (n: ts.Node) => {
      if (n.pos >= chamada.pos) return;
      if (ts.isCallExpression(n) && n.end <= chamada.pos) {
        const t = n.getText(sf);
        if (/empresaId|empresa:|guard|escopo|contexto|session/i.test(t)) antes.push(t);
      }
      ts.forEachChild(n, juntar);
    };
    juntar(topo);
    const todos = ids.every((id) => antes.some((t) => new RegExp(`\\b${id}\\b`).test(t)));
    return todos && (ids.length > 0 || /\b(usuarioId|userId|session\.user!?\.id)\b/.test(texto));
  };

  const nomeDaFuncao = (n: ts.Node): string => {
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
      if (ts.isFunctionDeclaration(p) && p.name) return p.name.text;
      if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) && p.initializer && ts.isFunctionLike(p.initializer)) return p.name.text;
    }
    return "?";
  };

  /** `lerPorPartes(filtro, (a) => prisma.x.findFirst(a))`: a consulta recebe só o `a`, e o filtro é o 1º argumento de fora */
  const filtroPorPartes = (n: ts.CallExpression): string | null => {
    const [a] = n.arguments, fn = n.parent, fora = fn?.parent;
    if (n.arguments.length !== 1 || !ts.isIdentifier(a) || !ts.isArrowFunction(fn) || !ts.isCallExpression(fora)) return null;
    if (fora.expression.getText(sf) !== "lerPorPartes" || fora.arguments[1] !== fn || fn.parameters[0]?.name.getText(sf) !== a.text) return null;
    return fora.arguments[0].getText(sf);
  };

  const linhas = fonte.split("\n");
  const achadas: Consulta[] = [];
  const procurar = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isPropertyAccessExpression(n.expression.expression)) {
      const operacao = n.expression.name.text, tabela = n.expression.expression.name.text;
      if (OPERACAO.test(operacao) && MODELOS.has(tabela)) {
        const texto = filtroPorPartes(n) ?? n.arguments.map((a) => a.getText(sf)).join(",");
        const linha = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line;
        const declarada = DECLARADA.test(linhas[linha]) || DECLARADA.test(linhas[linha - 1] ?? "");
        if (!declarada && !citaEmpresa(texto) && !conferidoAntes(n, texto)) {
          achadas.push({ linha: linha + 1, tabela, operacao, funcao: nomeDaFuncao(n) });
        }
      }
    }
    ts.forEachChild(n, procurar);
  };
  procurar(sf);
  return achadas;
}

export function arquivosDoServidor(raiz: string, pasta: string): string[] {
  return fs.readdirSync(path.join(raiz, pasta), { withFileTypes: true }).flatMap((e) => {
    const p = `${pasta}/${e.name}`;
    if (e.isDirectory()) return arquivosDoServidor(raiz, p);
    return /\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts") ? [p] : [];
  });
}

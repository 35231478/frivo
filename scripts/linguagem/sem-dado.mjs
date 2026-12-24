/**
 * Os quatro momentos em que a tela não tem dado: a leitura do código e a tabela docs/linguagem/telas-sem-dado.md.
 *
 *   npm run sem-dado:tabela     põe na tabela a lista nova e refaz as células que o código responde
 *
 * A célula que o código não responde fica "?" até alguém escrever o motivo ("não se aplica: …"); o motivo escrito é
 * mantido. tests/unit/telas-sem-dado.test.ts usa as mesmas funções e reprova a lista fora da tabela, o "?" e o "sim"
 * que o código não confirma.
 */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const DOC = "docs/linguagem/telas-sem-dado.md";
const usa = (s, nome) => new RegExp(`<${nome}\\b`).test(s);

/** Os arquivos de tela: app/ e components/, menos o próprio componente dos quatro casos e as duas camadas da tabela */
const FORA = new Set(["components/ui/sem-dado.tsx", "components/ui/sem-dado-quadro.tsx", "components/ui/sem-dado-cliente.tsx", "components/listagem/tabela-pro.tsx", "components/listagem/listagem-ui.tsx", "components/portal/portal-ui.tsx"]);
export function arquivosDeTela() {
  return execFileSync("git", ["ls-files", "-co", "--exclude-standard", "app", "components"], { encoding: "utf8" })
    .split("\n").filter((a) => a.endsWith(".tsx") && !FORA.has(a) && fs.existsSync(a)).sort();
}

/** A tela lê do servidor depois de abrir? (fetch sem `method:`: é leitura) */
function leNoNavegador(s) {
  if (!/useEffect|useCallback/.test(s)) return false;
  return [...s.matchAll(/\bfetch\(/g)].some((m) => {
    const chamada = s.slice(m.index, m.index + 400).split(/\n\s*\n|;\n/)[0];
    return !/method:/.test(chamada);
  });
}

/** O que o código do arquivo diz sobre a lista e os quatro casos */
export function analisar(s) {
  const comentarios = s.replace(/\/\*[^]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
  const tabela = /<(TabelaPro|TabelaProUrl|table)\b/.test(comentarios);
  const repete = /\.map\(\([^]{0,80}?=>[^]{0,40}?<(li|tr)\b/.test(comentarios);
  const le = leNoNavegador(comentarios);
  const banco = /prisma\.\w+\.(findMany|groupBy)/.test(comentarios);
  const erro = usa(comentarios, "ErroAoCarregar") || usa(comentarios, "BlocoComErro");
  const casos = {
    primeira: usa(comentarios, "PrimeiraVez"),
    resultado: usa(comentarios, "SemResultado"),
    permissao: usa(comentarios, "SemPermissao") || /<ErroAoCarregar\b[^>]*?\bmotivo=/.test(comentarios.replace(/=>/g, "")),
    erro,
  };
  return {
    casos, le, itens: tabela || repete, periodo: /<SemResultado\b[^>]*?\bperiodo\b/.test(comentarios.replace(/=>/g, "")),
    pesquisa: /type="search"|<(CampoBusca|BarraFiltros|MaisFiltros|BotaoFiltros|GavetaFiltros|FiltrarAtividades|CampoPesquisa)\b|temFiltro\(/.test(comentarios),
    lista: tabela || (repete && (le || banco)) || Object.values(casos).some(Boolean),
    frase: comentarios.match(/<PrimeiraVez\b[^]{0,160}?\bfrase=(?:"([^"]+)"|\{[^"`}]{0,80}["`]([^"`]+)["`])/),
  };
}

/** A célula que o código responde sozinho; null = precisa de motivo escrito */
export function celulas(a) {
  const frase = (a.frase?.[1] ?? a.frase?.[2])?.replace(/\$\{[^}]*\}/g, "…").replace(/\|/g, "/").trim();
  return {
    primeira: a.casos.primeira ? (frase ? `sim: “${frase}”` : "sim") : a.periodo ? "a mesma do período" : a.itens ? null : "não se aplica: não é lista",
    resultado: a.casos.resultado ? "sim" : a.pesquisa ? null : "sem pesquisa",
    permissao: a.casos.permissao ? "sim" : "página",
    erro: a.casos.erro ? "sim" : a.le ? null : "página",
  };
}
export const CASOS = ["primeira", "resultado", "permissao", "erro"];

/** As linhas da tabela: Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro */
export function lerTabela(md) {
  return md.split("\n").filter((l) => /^\|.*`[^`]+\.tsx`/.test(l)).map((l) => {
    const c = l.split("|").slice(1, -1).map((x) => x.trim());
    return { tela: c[0], arquivo: c[1].replace(/`/g, ""), primeira: c[2], resultado: c[3], permissao: c[4], erro: c[5] };
  });
}

/* ───────── a tabela ───────── */
const MODULOS = [
  ["App do colaborador", /^(app\/tecnico|components\/tecnico)/], ["Portal do cliente", /^(app\/\(portal\)|components\/portal)/],
  ["Início e relatórios", /(dashboard\/|\/relatorio|relatorios|components\/inicio|components\/ia\/|frivo-ia)/],
  ["Financeiro", /(financeiro|faturamento|fiscal|contador)/], ["Vendas e contratos", /(orcamento|contrato|comissoes|pedido-cliente|licitac|medicao)/],
  ["Compras, estoque e produtos", /(compras|estoque|produtos|servicos)/], ["OS e atividades", /(ordens|components\/os\/|atividade|retornos|calendario|mapa|linha-do-tempo|ocorrencias|prazos|atendimento|chat|conversas|anotacoes|pendencias)/],
  ["Clientes, locais e equipamentos", /(clientes|equipament|qrcodes|pmoc|unidade|contatos)/], ["Obras", /(projeto|obra|arts)/],
  ["Equipe e frota", /(colaborador|equipe|admiss|folha|desempenho|veiculos|documentac|tecnicos)/], ["Configurações e cadastros", /(config|cadastro|assinatura|perfi|admin|implantacao|documentos-empresa)/],
];
const moduloDe = (a) => { const r = a.replace(/^app\/\(dashboard\)\/|\/page\.tsx$/g, ""); return (MODULOS.find(([, re]) => re.test(a.startsWith("app/(dashboard)") ? r : a)) ?? ["Outras partes do sistema"])[0]; };

/** O nome da tela: o título da página que usa o componente (a mais próxima pelos imports) e o que a lista carrega */
function nomes(arqs) {
  const texto = new Map(arqs.map((a) => [a, fs.readFileSync(a, "utf8")]));
  const importa = (a) => [...texto.get(a).matchAll(/["']@\/((?:app|components)\/[^"']+)["']|import\(["']@\/([^"']+)["']\)/g)].map((m) => `${m[1] ?? m[2]}.tsx`).concat([...texto.get(a).matchAll(/from ["']\.\/([^"']+)["']/g)].map((m) => a.replace(/[^/]+$/, `${m[1]}.tsx`))).filter((x) => texto.has(x));
  const perto = new Map();
  for (const p of arqs.filter((a) => /\/page\.tsx$/.test(a))) {
    const titulo = p === "app/tecnico/page.tsx" ? "App" : texto.get(p).match(/title:\s*"([^"]+)"/)?.[1]?.replace(/ [·|].*$/, "") ?? p.replace(/^app\/|\([^)]*\)\/|\/page\.tsx$/g, "");
    let fila = [p], d = 0; const visto = new Set(fila);
    while (fila.length) {
      for (const a of fila) { const x = perto.get(a); if (!x || d < x.d) perto.set(a, { d, t: new Set([titulo]) }); else if (d === x.d) x.t.add(titulo); }
      fila = [...new Set(fila.flatMap(importa))].filter((a) => !visto.has(a) && visto.add(a)); d++;
    }
  }
  return (a) => {
    const t = [...(perto.get(a)?.t ?? [])];
    const oque = a.endsWith("/page.tsx") ? null : texto.get(a).match(/<ErroAoCarregar\b[^>]*?oque="([^"]+)"/)?.[1]?.replace(/^(os|as|o|a) /, "");
    const parte = a.endsWith("/page.tsx") ? null : oque ?? a.split("/").pop().replace(/\.tsx$|-(client|view|tela)\.tsx$/, "").replace(/-/g, " ");
    return [t.length === 0 ? null : t.length > 2 ? "Várias telas" : t.join(" e "), parte].filter(Boolean).join(" · ");
  };
}

export function montar(md) {
  const arqs = arquivosDeTela(), antes = new Map(lerTabela(md).map((l) => [l.arquivo, l])), nome = nomes(arqs), por = new Map();
  for (const a of arqs) {
    const x = analisar(fs.readFileSync(a, "utf8"));
    if (!x.lista) continue;
    const c = celulas(x), v = antes.get(a);
    const motivo = (k) => (v && /^não se aplica: ./.test(v[k]) && v[k] !== "não se aplica: não é lista" ? v[k] : "?");
    const m = moduloDe(a);
    if (!por.has(m)) por.set(m, []);
    por.get(m).push(`| ${v?.tela ?? nome(a)} | \`${a}\` | ${CASOS.map((k) => c[k] ?? motivo(k)).join(" | ")} |`);
  }
  const ordem = [...MODULOS.map(([m]) => m), "Outras partes do sistema"].filter((m) => por.has(m));
  return ordem.map((m) => `## ${m}\n\n| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |\n|---|---|---|---|---|---|\n${por.get(m).sort((a, b) => a.localeCompare(b, "pt-BR")).join("\n")}`).join("\n\n");
}

const MARCA = "<!-- tabela: npm run sem-dado:tabela -->";
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const md = fs.existsSync(DOC) ? fs.readFileSync(DOC, "utf8") : `${MARCA}\n`;
  const novo = `${md.split(MARCA)[0]}${MARCA}\n\n${montar(md)}\n`;
  fs.writeFileSync(DOC, novo);
  const linhas = lerTabela(novo), falta = linhas.filter((l) => CASOS.some((k) => l[k] === "?"));
  console.log(`${linhas.length} linhas, ${falta.length} sem motivo`);
  for (const l of falta) console.log(l.arquivo, CASOS.filter((k) => l[k] === "?").join(","));
}

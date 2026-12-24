import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { DOC, analisar, arquivosDeTela, celulas, lerTabela } from "../../scripts/linguagem/sem-dado.mjs";

/**
 * Os quatro momentos em que a tela não tem dado (docs/linguagem/telas-sem-dado.md): vazia pela primeira vez, pesquisa
 * ou filtro sem resultado, sem permissão e erro ou sem internet. Nenhuma lista nova nasce sem os quatro.
 *
 * Reprovou? Use PrimeiraVez, SemResultado, SemPermissao e ErroAoCarregar (components/ui/sem-dado.tsx), rode
 * `npm run sem-dado:tabela` e, na célula que ficou "?", escreva "não se aplica: " e o motivo.
 */
type Caso = "primeira" | "resultado" | "permissao" | "erro";
type Linha = Record<Caso, string> & { tela: string; arquivo: string };
const CASOS: Caso[] = ["primeira", "resultado", "permissao", "erro"];
const ler = (a: string) => readFileSync(a, "utf8");
const tabela = lerTabela(ler(DOC)) as Linha[];
const arquivos = arquivosDeTela() as string[];

/** O que falta na linha da tabela para o arquivo; vazio = certa */
function problemas(codigo: string, linha: Linha | undefined): string[] {
  const a = analisar(codigo);
  if (!a.lista) return linha ? ["está na tabela e não tem lista"] : [];
  if (!linha) return ["fora da tabela"];
  const certo = celulas(a) as Record<Caso, string | null>;
  return CASOS.flatMap((k) => {
    const v = linha[k];
    if (/^não se aplica: \S/.test(v)) return a.casos[k] ? [`${k}: a tabela diz que não se aplica, e a tela tem`] : [];
    // A frase ao lado do "sim" é só para leitura: trocar a frase não reprova
    return certo[k] === null || certo[k]!.split(":")[0] !== v.split(":")[0] ? [`${k}: "${v}", o código diz "${certo[k] ?? "falta"}"`] : [];
  });
}

describe("telas sem dado: os quatro casos em toda lista", () => {
  it("toda lista está na tabela, e a tabela diz o que o código faz", () => {
    const por = new Map(tabela.map((l) => [l.arquivo, l]));
    const falhas = arquivos.flatMap((a) => problemas(ler(a), por.get(a)).map((p) => `${a} · ${p}`));
    expect(falhas).toEqual([]);
    expect(tabela.filter((l) => !existsSync(l.arquivo)).map((l) => l.arquivo), "linha de arquivo que não existe mais").toEqual([]);
    expect(new Set(tabela.map((l) => l.arquivo)).size, "arquivo repetido").toBe(tabela.length);
    expect(tabela.length).toBeGreaterThan(300);
  });

  it("a trava funciona: a lista nova sem os casos reprova", () => {
    const linha = (x: Partial<Linha>) => ({ tela: "Nova", arquivo: "x.tsx", primeira: "sim", resultado: "sim", permissao: "página", erro: "sim", ...x });
    const nova = `"use client"; useEffect(() => { fetch("/api/x").then(ler); }, []); return <table>{itens.map((i) => <tr key={i.id} />)}</table>;`;
    expect(problemas(nova, undefined)).toEqual(["fora da tabela"]);
    expect(problemas(nova, linha({ resultado: "sem pesquisa" })).map((p) => p.split(":")[0])).toEqual(["primeira", "erro"]);
    // Lista que lê no navegador não pode deixar o erro para a página
    expect(problemas(nova, linha({ primeira: "não se aplica: sempre tem linha", resultado: "sem pesquisa", erro: "página" }))[0]).toMatch(/^erro/);
    // Com pesquisa, o "sem resultado" é obrigatório
    expect(problemas(`${nova} <CampoBusca />`, linha({ primeira: "não se aplica: sempre tem linha", resultado: "sem pesquisa", erro: "não se aplica: a TV tenta sozinha" }))[0]).toMatch(/^resultado/);
    const certa = `${nova} <PrimeiraVez frase="Nenhum x cadastrado." /> <CampoBusca /> <SemResultado /> <ErroAoCarregar oque="os x" onTentar={ler} />`;
    expect(problemas(certa, linha({}))).toEqual([]);
  });

  it("um componente por caso: nenhum uso novo das camadas antigas nem Tentar de novo feito à mão", () => {
    const VELHOS = /<(ListaVazia|PortalVazio)\b/;
    const usam = arquivos.filter((a) => VELHOS.test(ler(a)));
    expect(usam, "use PrimeiraVez ou SemResultado").toEqual(["components/portal/portal-desligado.tsx"]);
    const aMao = arquivos.filter((a) => /data-erro-lista[^>]*>[^<]*<(span|p)>\{erro\}[^]{0,400}?Tentar de novo/.test(ler(a)));
    expect(aMao, "use ErroAoCarregar").toEqual([]);
  });

  it("a página inteira: sem permissão diz quem libera; o erro e a falta de internet têm Tentar de novo", () => {
    expect(ler("app/(dashboard)/sem-permissao/page.tsx")).toContain("Solicite o acesso ao administrador.");
    for (const p of ["app/error.tsx", "app/(dashboard)/error.tsx", "app/(portal)/portal/(protegido)/error.tsx"]) expect(ler(p), p).toContain("<BotaoTentarDeNovo");
    expect(ler("app/offline/page.tsx")).toContain("Tentar de novo");
  });

  it("a página lida no servidor não passa função para componente do navegador (a tela vazia caía com erro 500)", () => {
    // Quem desenha o ícone recebe a função dele: não pode ser "use client"
    for (const a of ["components/ui/sem-dado.tsx", "components/ui/sem-dado-quadro.tsx"]) expect(ler(a), a).not.toMatch(/^"use client"/m);
    const falhas = arquivos.filter((a) => !/^\s*["']use client["']/.test(ler(a)))
      .filter((a) => /<(SemResultado|ErroAoCarregar)\b[^>]*\b(onLimpar|onTentar)=/.test(ler(a)));
    expect(falhas).toEqual([]);
  });
});

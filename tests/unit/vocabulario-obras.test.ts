import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { LABEL_SITUACAO, ACOES_HISTORICO, mensagemListaVazia, lerFiltrosProjetos } from "@/lib/projetos/regras";
import { MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO } from "@/lib/projetos/servidor";

/**
 * Vocabulário único (docs/vocabulario.md, aprovado em 07/12/2026), grupo Obras: Obra (não Projeto) em todo texto que a
 * pessoa vê nas telas, avisos e mensagens das obras. Rotas, tabelas e chaves seguem "projetos" (não aparecem na tela).
 * Fica "Projeto" onde é outra coisa: o tipo de documento (o projeto executivo) e a referência interna do e-mail.
 */
const PASTAS = ["components/projetos", "app/(dashboard)/projetos", "lib/projetos", "app/api/projetos"];
const AVULSOS = ["app/api/pedidos-compra/route.ts", "lib/importacao/lotes-regras.ts"];

function listar(pasta: string): string[] {
  return readdirSync(join(process.cwd(), pasta)).flatMap((n) => {
    const p = join(pasta, n);
    if (statSync(join(process.cwd(), p)).isDirectory()) return listar(p);
    return /\.tsx?$/.test(n) ? [p] : [];
  });
}

/** O arquivo sem comentários de bloco e de linha (o vocabulário vale para o texto da tela) */
function semComentarios(caminho: string) {
  return readFileSync(join(process.cwd(), caminho), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "").replace(/\s\/\/\s.*$/, "")).join("\n");
}

/** Os textos do arquivo: entre aspas, entre crases (sem o que está em ${}) e o texto do JSX */
function textos(fonte: string): string[] {
  return [
    ...[...fonte.matchAll(/"([^"\n]*)"/g)].map((m) => m[1]),
    ...[...fonte.matchAll(/'([^'\n]*)'/g)].map((m) => m[1]),
    ...[...fonte.matchAll(/`([^`]*)`/g)].flatMap((m) => m[1].split(/\$\{[^}]*\}/)),
    ...[...fonte.matchAll(/>([^<>{}\n]*)</g)].map((m) => m[1]),
  ];
}

const PALAVRA_ANTIGA = /(^|[\s(])[Pp]rojetos?([\s.,:;!?)]|$)/;
/** Chaves ("projetos" do módulo e da numeração), o tipo de documento e a referência do e-mail; o exemplo do documento */
const PERMITIDOS = new Set(["projeto", "projetos", "Projeto", "Ex.: Projeto executivo revisão 2"]);

describe("vocabulário único nas telas de Obras", () => {
  const arquivos = [...PASTAS.flatMap(listar), ...AVULSOS];

  it("lê as pastas das obras", () => {
    expect(arquivos.length).toBeGreaterThan(100);
    expect(arquivos).toContain("components/projetos/projeto-gaveta.tsx");
  });

  it("nenhum texto de tela diz projeto no lugar de obra", () => {
    const antigos = arquivos.flatMap((a) => textos(semComentarios(a)).filter((t) => PALAVRA_ANTIGA.test(t) && !PERMITIDOS.has(t)).map((t) => `${a}: ${t}`));
    expect(antigos).toEqual([]);
  });

  it("propriedade de texto (rótulo, título, placeholder) também não diz projeto", () => {
    const PROP = /\b(rotulo|titulo|placeholder|label|aria-label|title|entidade)=\{?["'`][^"'`]*\b[Pp]rojetos?\b(?! executivo)/;
    expect(arquivos.filter((a) => PROP.test(semComentarios(a)))).toEqual([]);
  });

  it("a situação concorda com a obra", () => {
    expect(Object.values(LABEL_SITUACAO)).toEqual(["Em orçamento", "Aprovada", "Em execução", "Pausada", "Entregue", "Encerrada", "Cancelada"]);
  });

  it("mensagens, trilha e lista vazia", () => {
    expect(MSG_PROJETO_NAO_ENCONTRADO).toBe("Obra não encontrada. Atualize a página.");
    expect(MSG_PROJETO_INATIVO).toBe("A obra está inativa. Reative para alterar.");
    expect([ACOES_HISTORICO.CRIOU, ACOES_HISTORICO.EDITOU]).toEqual(["Criou a obra", "Editou a obra"]);
    expect(mensagemListaVazia(lerFiltrosProjetos({}), true)).toBe("Cadastre a primeira obra em Nova obra.");
  });

  it("a gaveta, o cabeçalho e a lista", () => {
    const gaveta = semComentarios("components/projetos/projeto-gaveta.tsx");
    expect(gaveta).toContain('titulo={editando ? "Editar obra" : "Nova obra"}');
    expect(gaveta).toContain("Nova obra\n");
    const tela = semComentarios("components/projetos/projeto-tela.tsx");
    expect(tela).toContain("Obras</Link>");
    expect(tela).toContain('entidade="obra" feminino');
    const lista = semComentarios("app/(dashboard)/projetos/page.tsx");
    expect(lista).toContain('title: "Obras"');
    expect(lista).toContain("<TopoListaObras");
    expect(semComentarios("components/projetos/projetos-barra.tsx")).toContain('titulo="Obras"');
  });
});

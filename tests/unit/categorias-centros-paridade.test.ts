/**
 * Categorias financeiras e Centros de custo, paridade com o Conta Azul (docs/financeiro/paridade-demais-telas.md,
 * Parte 4): o lápis da categoria abre uma gaveta lateral (não a janela no meio da tela), e os Centros de custo ficam
 * em Financeiro › Cadastros, ao lado das categorias, com a mesma tela (cadastro padronizado) de Configurações.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("Categorias: editar numa gaveta lateral", () => {
  const src = ler("components/financeiro/plano-categorias.tsx");

  it("o formulário abre no Drawer, com Cancelar e Salvar/Cadastrar no rodapé; nada de Modal", () => {
    expect(src).toMatch(/import \{ Drawer \} from "@\/components\/ui\/drawer"/);
    expect(src).not.toMatch(/<Modal\b/);
    expect(src).toMatch(/<Drawer\s+aberto onFechar=\{onFechar\}/);
    expect(src).toMatch(/rodape=\{/);
    expect(src).toMatch(/\{f\.id \? "Salvar" : "Cadastrar"\}/);
  });

  it("guarda o rascunho (pergunta antes de fechar com mudança) e Enter ainda grava", () => {
    expect(src).toMatch(/alteracoesNaoSalvas=\{JSON\.stringify\(f\) !== JSON\.stringify\(inicial\)\}/);
    expect(src).toMatch(/onSubmit=\{\(e\) => \{ e\.preventDefault\(\); void salvar\(\); \}\}/);
    expect(src).toMatch(/<button type="submit" hidden/);
  });
});

describe("Centros de custo em Financeiro › Cadastros", () => {
  it("a página usa a tela do cadastro padronizado e pede o módulo financeiro", () => {
    const pg = ler("app/(dashboard)/financeiro/centros-custo/page.tsx");
    expect(pg).toMatch(/exigirModuloNaPagina\("financeiro"\)/);
    expect(pg).toMatch(/<CentrosCustoTela titulo="Centros de custo"/);
  });

  it("no menu, entre Categorias financeiras e Fornecedores; a rota está entre as páginas do painel", () => {
    const menu = ler("components/layout/sidebar.tsx");
    const i = menu.indexOf('href: "/financeiro/categorias"');
    const j = menu.indexOf('href: "/financeiro/centros-custo"');
    // Tela única (22/12): Fornecedores abre a lista Clientes e fornecedores na aba Fornecedores
    const k = menu.indexOf('href: "/clientes?perfil=fornecedores"', j); // também está no Estoque, com os pedidos de compra
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
    expect(k).toBeGreaterThan(j);
    expect(ler("lib/navegacao/paginas-painel.ts")).toContain('"/financeiro/centros-custo"');
  });

  it("gravar continua com a regra do cadastro (Configurações › gerenciar), em toda tela que o mostra", () => {
    const reg = ler("lib/cadastros/registro.ts");
    expect(reg).toMatch(/"centros-custo": \{[\s\S]*?modulo: "configuracoes", permissoes: PERMISSOES_CONFIG/);
  });
});

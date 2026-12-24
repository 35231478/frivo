/**
 * Varredura 16/12 (operacional 2), decisões do Edione no Estoque: um caminho só para o mesmo lugar.
 *  - ES-10: em Saldos, a linha e o nome abrem o extrato; o botão "Extrato" da linha saiu (a coluna de ações fica só
 *    com o menu Ações, que tem Ver histórico de movimentações);
 *  - ES-12: em A separar e A devolver, o nº da OS é o link; o "Separar"/"Devolver" ao lado saiu.
 * (ES-11, o olho da lista de notas, está em notas-compra-2-ui; ES-08 em compras-pedido-ui; ES-09 em
 * estoque-contagem-acoes-ui e estoque-contagem-pg.)
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

describe("ES-10: Saldos sem o botão Extrato", () => {
  const src = fonte("components/estoque/lista-estoque.tsx");
  it("a linha e o nome continuam abrindo o extrato", () => {
    expect(src).toContain('href: edicao.ativa ? undefined : `/estoque/${p.id}`');
    expect(src).toMatch(/nome: <Link (prefetch=\{false\} )?href=\{`\/estoque\/\$\{p\.id\}`\}/);
  });
  it("não há mais o link 'Extrato' na linha; a coluna de ações é o menu do produto (23/12)", () => {
    expect(src).not.toMatch(/>\s*Extrato\s*</);
    expect(src).not.toContain("ScrollText");
    expect(src).toMatch(/acoes: edicao\.ativa \? null : <AcoesProdutoEstoque comBotao/);
  });
});

describe("ES-12: A separar e A devolver com um link só por OS", () => {
  for (const [arq, tela, rotulo] of [
    ["app/(dashboard)/estoque/separacao/page.tsx", "separacao", "Separar"],
    ["app/(dashboard)/estoque/devolucao/page.tsx", "devolucao", "Devolver"],
  ] as const) {
    it(`${tela}: o nº da OS leva à tela; sem a coluna de ações nem o "${rotulo}"`, () => {
      const src = fonte(arq);
      const links = src.match(new RegExp(`href=\\{\`/estoque/${tela}/\\$\\{o\\.id\\}\`\\}`, "g")) ?? [];
      // um no cartão (celular) e um no nº da OS da tabela
      expect(links).toHaveLength(2);
      expect(src).toMatch(/\{o\.chamadoNumero \?\? o\.numero\}<\/Link>/);
      expect(src).not.toMatch(new RegExp(`/>\\s*${rotulo}\\s*</`));
      expect(src).not.toMatch(/id: "acoes"/);
      expect(src).not.toMatch(/\bacoes: \(/);
    });
  }
});

/**
 * Decisão do Edione (09/12, operacional.md 4.3 item 1): o CUSTO MÉDIO é o custo de referência do sistema.
 * Preço de venda pela margem, kit e composição, margem do orçamento, custo dos materiais da OS e da obra (base da
 * comissão) e a sugestão de produto na nota de compra usam `custosMedios`. O último custo (`ultimosCustos`) fica só
 * para a exportação do estoque e a estimativa de compra da obra; a comissão de produto avulso é da sessão Financeiro.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = join(__dirname, "..", "..");
const PASTAS = ["app", "components", "lib"];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

const QUEM_USA = (nome: string, de = "custo") => PASTAS.flatMap((d) => arquivos(join(RAIZ, d)))
  .filter((f) => new RegExp(`import\\s*\\{[^}]*\\b${nome}\\b[^}]*\\}\\s*from\\s*"@/lib/estoque/${de}"`).test(readFileSync(f, "utf8")))
  .map((f) => relative(RAIZ, f).split("\\").join("/"))
  .sort();

describe("custo de referência = custo médio", () => {
  it("o último custo só fica na exportação, na estimativa de compra da obra e na comissão (sessão Financeiro)", () => {
    expect(QUEM_USA("ultimosCustos")).toEqual(["lib/importacao/servidor.ts"]);
    // Na comissão e na obra, o produto que nunca foi comprado usa o custo médio, que traz o do Saldo inicial (31/12)
    expect(QUEM_USA("ultimosCustosOuMedios")).toEqual(["lib/comissoes/servidor.ts", "lib/projetos/orcado-realizado-server.ts"]);
  });

  it("os pontos da decisão leem o custo médio", () => {
    const usam = QUEM_USA("custosMedios");
    for (const f of [
      "app/(dashboard)/estoque/[produtoId]/page.tsx", // preço de venda pela margem (ficha do produto)
      "app/api/estoque/[produtoId]/preco/route.ts", // salvar o preço pela margem
      "lib/estoque/custo-referencia.ts", // composição do serviço, kit e formação de preço (o médio vale antes da nota e do informado)
      "lib/cadastros/especificos.ts", // kits de material
      "lib/orcamentos/materiais-server.ts", // materiais do orçamento
      "lib/orcamentos/estoque-margem-server.ts", // margem do orçamento
      "lib/os/materiais-server.ts", // materiais da OS (base da comissão do técnico)
      "lib/projetos/materiais-server.ts", // material da obra
      "lib/compras/produtos-da-nota-server.ts", // sugestão de produto na nota de compra
      "app/(dashboard)/estoque/notas/[id]/page.tsx", // aviso "o custo mudou" na nota
      "lib/compras/notas.ts", // aviso ao lançar a nota
    ]) expect(usam).toContain(f);
    expect(QUEM_USA("custosDeReferencia", "custo-referencia")).toEqual([
      "lib/cadastros/especificos.ts", "lib/estoque/composicao-server.ts",
      "lib/ia/orcar-sugerido-server.ts", // preço sugerido no orçamento pela conversa: a mesma conta da tela do serviço
    ]);
  });
});

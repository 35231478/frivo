/**
 * Jornada do cliente (QA, 20/12, OS com 18 equipamentos): o que estava errado na página do aceite.
 *  - "O que foi pedido" aparecia no cartão de cima e, logo abaixo, de novo em "Descrição do serviço" (o mesmo texto);
 *  - o número da OS quebrava no hífen no iPhone (teste em os-aceite-ui);
 *  - o aceite colhido no local mostrava ao cliente o IP do celular do técnico (teste em os-aceite).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("Jornada 20/12: página do aceite", () => {
  it("o pedido aparece uma vez só (em Descrição do serviço, no relatório), não repetido no cartão de cima", () => {
    const pagina = readFileSync("app/(publico)/relatorio/aceite/[token]/page.tsx", "utf8");
    expect(pagina).not.toContain("O que foi pedido</p>");
    expect(pagina).not.toContain("{dados.solicitacao}");
  });

  it("o documento do cliente pede a prova sem o IP do aceite no local; a versão interna continua com ele", () => {
    const doc = readFileSync("components/relatorio/relatorio-os-documento.tsx", "utf8");
    expect(doc).toContain('provaDoAceite(d.aceite, { paraCliente: versao === "cliente" })');
  });
});

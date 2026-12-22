// @vitest-environment node
/** SAI-37 e SAI-38: os links públicos da ART e da documentação da equipe. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DocumentacaoPublicaLista } from "@/components/documentacao/documentacao-publica";

vi.mock("@/lib/arts/renovacao-server", () => ({ abrirLinkRenovacao: async () => ({ logo: "data:image/png;base64,TE9HTw==",
  dados: { empresaNome: "Polar", artNumero: "ART-77", artTermino: "01/01/2027", validadeLink: "11/01/2027", sistemas: [], contratante: { nome: "Vitta" } } }) }));

it("ART: o topo leva o logo da empresa e o número sem repetir ART", async () => {
  const { default: Pagina } = await import("@/app/(publico)/art/[token]/page");
  const html = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token: "t" }) }));
  expect(html).toContain("data:image/png;base64,TE9HTw==");
  expect(html).toContain("Renovação da ART 77<");
});

it("documentação: nome igual à categoria aparece uma vez; o comprido quebra a linha no celular", () => {
  const item = { colaboradorNome: "José", categoriaRotulo: "ASO", caminho: "x", tamanho: null, dataVencimento: null, vencido: false };
  const props = { token: "t", dados: { organizacao: "POR_COLABORADOR", itens: [{ ...item, id: "a", nome: "ASO" }, { ...item, id: "b", nome: "ASO periódico" }] } };
  const html = renderToStaticMarkup(createElement(DocumentacaoPublicaLista as any, props));
  const nomes = [...html.matchAll(/<a[^>]*class="([^"]*)"[^>]*data-ver-item[^>]*>([^<]*)</g)];
  expect(nomes.map((m) => m[2])).toEqual(["ASO", "ASO · ASO periódico"]);
  expect(nomes[0][1]).toContain("break-words");
});

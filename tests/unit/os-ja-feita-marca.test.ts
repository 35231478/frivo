/** A OS do que já foi feito diz no topo quem registrou depois e quando; a OS comum não diz nada */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MarcaRegistroDepois } from "@/components/os/ficha/dados-ficha";

const texto = (marca: Parameters<typeof MarcaRegistroDepois>[0]["marca"]) => renderToStaticMarkup(createElement(MarcaRegistroDepois, { marca })).replace(/<[^>]+>/g, "");

it("quem registrou e quando, na hora de Brasília", () => {
  expect(texto({ quem: "Marina Duarte", em: "2026-12-31T13:20:00Z" })).toBe("Registrada depois do serviço, por Marina Duarte, em 31/12/2026 às 10:20");
  expect(texto({ quem: null, em: "2026-12-31T13:20:00Z" })).toBe("Registrada depois do serviço, em 31/12/2026 às 10:20");
  expect(texto(null)).toBe("");
});

it("fica no topo da OS, fora do bloco que abre e fecha", () => {
  expect(readFileSync("components/os/ficha/cabecalho-ficha.tsx", "utf8")).toContain("<MarcaRegistroDepois marca={os.registroDepois} />");
});

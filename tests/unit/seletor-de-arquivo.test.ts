/**
 * O seletor de arquivo do navegador ("Choose File", no idioma do aparelho) não aparece em nenhuma tela: todo campo de
 * arquivo fica escondido atrás de um botão do sistema. Num formulário, use components/ui/escolher-arquivo.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const telas = (pasta: string): string[] => readdirSync(pasta, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? telas(join(pasta, e.name)) : e.name.endsWith(".tsx") ? [join(pasta, e.name)] : []);

/** As tags <input type="file"> do texto, inteiras: o > de dentro das chaves não fecha a tag */
function camposDeArquivo(texto: string): { tag: string; linha: number }[] {
  return [...texto.matchAll(/<[Ii]nput\b/g)].flatMap(({ index: inicio }) => {
    let fim = inicio, chaves = 0;
    while (fim < texto.length && (texto[fim] !== ">" || chaves)) { if (texto[fim] === "{") chaves++; if (texto[fim] === "}") chaves--; fim++; }
    const tag = texto.slice(inicio, fim + 1);
    return /type="file"/.test(tag) ? [{ tag, linha: texto.slice(0, inicio).split("\n").length }] : [];
  });
}
const cru = (tag: string) => !/\bhidden\b|\bsr-only\b/.test(tag);

describe("campo de arquivo", () => {
  it("nenhuma tela mostra o seletor cru do navegador", () => {
    const campos = ["app", "components"].flatMap(telas).flatMap((f) => camposDeArquivo(readFileSync(f, "utf8")).map((c) => ({ onde: `${f}:${c.linha}`, tag: c.tag })));
    expect(campos.length).toBeGreaterThan(50);
    expect(campos.filter((c) => cru(c.tag)).map((c) => c.onde)).toEqual([]);
  });
  it("a conferência acha o cru e deixa o escondido", () => {
    const [a, b] = camposDeArquivo('<input type="file" onChange={(e) => x(e)} className="text-sm" />\n<input type="file" onChange={(e) => x(e)} className="sr-only" />');
    expect([cru(a.tag), cru(b.tag), b.linha]).toEqual([true, false, 2]);
  });
});

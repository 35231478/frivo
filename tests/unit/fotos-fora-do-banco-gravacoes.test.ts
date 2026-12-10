/**
 * Fotos fora do banco (b), PR 7: gravações em linhas com foto não devolvem a foto. Sem `select`, o Prisma devolve a
 * linha inteira no update/delete (com a foto em base64), mesmo quando ninguém usa o retorno. Confere no código que
 * cada uma dessas gravações pede só o id.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

/** As chamadas `<modelo>.(update|delete)(` do arquivo, cada uma até o fim do objeto de argumentos */
function chamadas(fonte: string, modelo: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`${modelo}\\.(update|delete)\\(`, "g");
  for (let m = re.exec(fonte); m; m = re.exec(fonte)) {
    let i = m.index + m[0].length, nivel = 1;
    while (i < fonte.length && nivel > 0) { if (fonte[i] === "(") nivel++; if (fonte[i] === ")") nivel--; i++; }
    out.push(fonte.slice(m.index, i));
  }
  return out;
}

const CASOS: [arquivo: string, modelo: string, quantas: number][] = [
  ["lib/execucao/antes-depois.ts", "fotoAtendimento", 1],
  ["lib/os/legenda-foto-server.ts", "fotoAtendimento", 1],
  ["lib/os/legenda-foto-server.ts", "servicoAdicionalFoto", 1],
  ["lib/os/legenda-foto-server.ts", "osAnexo", 1],
  ["lib/execucao/acoes.ts", "osAnexo", 1],
  ["app/api/ordens/[id]/anexos/[anexoId]/route.ts", "osAnexo", 1],
  ["lib/execucao/comentarios.ts", "osComentarioFoto", 2],
];

describe("fotos fora do banco: gravações não devolvem a foto", () => {
  it.each(CASOS)("%s › %s: update/delete com select só do id", (arquivo, modelo, quantas) => {
    const cs = chamadas(ler(arquivo), modelo);
    expect(cs.length, arquivo).toBe(quantas);
    for (const c of cs) expect(c, arquivo).toContain("select: { id: true }");
  });
});

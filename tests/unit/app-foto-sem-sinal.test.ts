import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Varredura do app (22/12), Android sem sinal: o botão da câmera não fazia nada. O caminho da foto (reduzir, marca
 * d'água, coordenadas, data da galeria) era importado só na hora do clique; sem sinal o pedaço do app não chegava e a
 * foto se perdia ("Fotografar" três vezes, 0 fotos). Com sinal funcionava, e depois de uma foto com sinal também.
 * O caminho da foto vem junto do app: nenhum import tardio dele nas telas que tiram foto.
 */
const ARQUIVOS = [
  "components/tecnico/captura.tsx",
  "components/tecnico/camera-sequencia.tsx",
  "components/tecnico/fotos-os.tsx",
  "components/tecnico/cadastro-equipamento.tsx",
  "lib/tecnico/foto-app.ts",
];
const DO_CAMINHO_DA_FOTO = /await import\(\s*["']@\/lib\/(tecnico\/foto-app|imagem-cliente|tecnico\/geo)["']\s*\)/;

describe("foto sem sinal: o caminho da foto não depende de baixar código na hora", () => {
  it.each(ARQUIVOS)("%s não importa o caminho da foto na hora do clique", (arquivo) => {
    expect(readFileSync(arquivo, "utf8")).not.toMatch(DO_CAMINHO_DA_FOTO);
  });
});

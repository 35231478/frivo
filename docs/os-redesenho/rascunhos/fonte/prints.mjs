// Prints dos rascunhos (docs/os-redesenho/prints). Rodar: node docs/os-redesenho/rascunhos/fonte/prints.mjs [filtro]
// Para cada página: <nome>-1366.png (a primeira tela, 1366 × 768, o que se vê sem rolar), <nome>-1366-inteira.png
// (a página toda) e <nome>-390.png (celular, a página toda). A barra escura do rascunho fica fora dos prints.
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const AQUI = dirname(fileURLToPath(import.meta.url));
const RASCUNHOS = join(AQUI, "..");
const PRINTS = join(AQUI, "..", "..", "prints");
const filtro = process.argv[2] ?? "";

const paginas = readdirSync(RASCUNHOS).filter((f) => f.endsWith(".html") && f !== "index.html" && f.includes(filtro)).sort();
const navegador = await chromium.launch();
// A primeira tela e o celular em escala 2 (para ler); a página inteira do desktop em escala 1 (só para ver a ordem dos blocos)
for (const [largura, altura, sufixo, escala] of [[1366, 768, "-1366", 2], [1366, 768, "-1366-inteira", 1], [390, 844, "-390", 2]]) {
  const ctx = await navegador.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: escala });
  const p = await ctx.newPage();
  for (const arq of paginas) {
    await p.goto(pathToFileURL(join(RASCUNHOS, arq)).href);
    await p.addStyleTag({ content: "[data-rascunho]{display:none!important} .cel-nav{position:static!important}" });
    await p.evaluate(() => document.fonts.ready);
    const nome = arq.replace(".html", "");
    await p.screenshot({ path: join(PRINTS, `${nome}${sufixo}.png`), fullPage: sufixo !== "-1366" });
  }
  await ctx.close();
}
await navegador.close();
console.log(`${paginas.length} páginas, prints em ${PRINTS}`);

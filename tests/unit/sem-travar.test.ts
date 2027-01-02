/** O comando lento dos testes não trava o processo (tests/unit/helpers/sem-travar.ts) */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { semTravar } from "./helpers/sem-travar";

describe("comando sem travar o processo do teste", () => {
  it("o processo segue respondendo enquanto o comando roda, e a saída chega inteira", async () => {
    let batidas = 0;
    const relogio = setInterval(() => { batidas++; }, 20);
    const saida = await semTravar(process.execPath, ["-e", "setTimeout(() => console.log('fim'), 400)"]);
    clearInterval(relogio);
    expect(saida).toBe("fim\n");
    expect(batidas).toBeGreaterThan(3);
  });

  it("comando que falha reprova o teste, com o que ele escreveu no erro", async () => {
    await expect(semTravar(process.execPath, ["-e", "console.error('motivo'); process.exit(3)"])).rejects.toThrow("motivo");
  });

  it("toda comparação do banco com o Prisma usa a chamada sem travar", () => {
    const presos = readdirSync(__dirname).filter((f) => f.endsWith(".test.ts") && f !== path.basename(__filename)).filter((f) => {
      const linhas = readFileSync(path.join(__dirname, f), "utf8").split("\n");
      return linhas.some((l, i) => l.includes('"--from-url"') && !/await semTravar\(/.test(linhas.slice(Math.max(0, i - 2), i + 1).join("\n")));
    });
    expect(presos).toEqual([]);
  });
});

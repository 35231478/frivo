/**
 * As sementes (demonstração e robô) rodam com vite-node, fora do Next: se um módulo da cadeia importar a sessão
 * (next-auth) no topo do arquivo, elas quebram antes de começar e o robô de varredura inteiro cai junto.
 * Aconteceu quando o push passou a usar lib/escopo/proprios-server. Aqui a cadeia de imports é seguida no código.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^;"']*?from\s+)?["']([^"']+)["']/gm;

function resolver(de: string, alvo: string): string | null {
  const base = alvo.startsWith("@/") ? path.join(RAIZ, alvo.slice(2)) : path.resolve(path.dirname(de), alvo);
  return ["", ".ts", ".tsx", ".mjs", "/index.ts"].map((e) => base + e).find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) ?? null;
}

/** O caminho de imports até o next-auth, ou null; `vistos` = quantos arquivos a cadeia tem */
function caminhoAteSessao(entrada: string): { caminho: string[] | null; vistos: number } {
  const veioDe = new Map<string, string | null>([[path.join(RAIZ, entrada), null]]);
  const fila = [...veioDe.keys()];
  for (let f = fila.shift(); f; f = fila.shift()) {
    for (const [, alvo] of fs.readFileSync(f, "utf8").matchAll(IMPORT)) {
      if (/^next-auth(\/|$)/.test(alvo)) {
        const caminho = [alvo];
        for (let x: string | null | undefined = f; x; x = veioDe.get(x)) caminho.unshift(path.relative(RAIZ, x));
        return { caminho, vistos: veioDe.size };
      }
      if (!/^(@\/|\.)/.test(alvo)) continue;
      const arquivo = resolver(f, alvo);
      if (arquivo && !veioDe.has(arquivo) && /\.(tsx?|mjs)$/.test(arquivo)) { veioDe.set(arquivo, f); fila.push(arquivo); }
    }
  }
  return { caminho: null, vistos: veioDe.size };
}

describe("sementes rodam fora do Next, sem a sessão", () => {
  it.each([
    "scripts/vendas/seed-demo.ts", "tests/robo/seed-robo.ts", "tests/robo/seed-permissoes.ts", "tests/robo/seed-tecnico.ts",
    "tests/robo/seed-isolamento.ts",
  ])("%s não chega ao next-auth", (entrada) => {
    expect(caminhoAteSessao(entrada).caminho).toBeNull();
  });

  it("a busca funciona: acha a sessão quando ela está na cadeia, e a semente passa pelo push", () => {
    expect(caminhoAteSessao("lib/auth.ts").caminho).toContain("next-auth");
    expect(caminhoAteSessao("scripts/vendas/seed-demo.ts").vistos).toBeGreaterThan(50);
  });

  it("escopoBarra carrega a sessão fora do try: falha no carregamento não vira \"sem sessão\"", () => {
    const f = fs.readFileSync(path.join(RAIZ, "lib/escopo/proprios-server.ts"), "utf8");
    expect(f).toMatch(/const \{ auth \} = await import\("@\/lib\/auth"\);\s+let session[^\n]*\n\s+if \(op\.sessao\)[^\n]*\n\s+else try \{ session = \(await auth\(\)\)/);
  });
});

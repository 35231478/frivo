/**
 * Os scripts que preparam o banco do robô rodam fora do Next (vite-node). Se algo que eles importam puxar o next-auth,
 * o script para antes de começar ("Cannot find module next/server") e o robô inteiro falha sem testar nada.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = process.cwd();
const achar = (base: string) => [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]
  .find((f) => fs.existsSync(path.join(RAIZ, f)) && fs.statSync(path.join(RAIZ, f)).isFile());

/** O caminho de imports (os de tipo não contam) do arquivo até o next-auth, ou null */
function caminhoAteOLogin(inicio: string): string[] | null {
  const pai = new Map<string, string | null>([[inicio, null]]);
  const fila = [inicio];
  for (let f = fila.shift(); f; f = fila.shift()) {
    if (!/\.tsx?$/.test(f)) continue;
    const fonte = fs.readFileSync(path.join(RAIZ, f), "utf8");
    for (const m of fonte.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?from\s*)?["']([^"']+)["']/gm)) {
      if (m[1] === "next-auth") {
        const caminho = ["next-auth"];
        for (let x: string | null | undefined = f; x; x = pai.get(x)) caminho.unshift(x);
        return caminho;
      }
      const alvo = m[1].startsWith("@/") ? achar(m[1].slice(2)) : m[1].startsWith(".") ? achar(path.posix.join(path.posix.dirname(f), m[1])) : undefined;
      if (alvo && !pai.has(alvo)) { pai.set(alvo, f); fila.push(alvo); }
    }
  }
  return null;
}

describe("scripts do banco do robô não dependem do login", () => {
  it.each(["scripts/vendas/seed-demo.ts", "tests/robo/seed-robo.ts", "tests/robo/seed-permissoes.ts", "tests/robo/seed-tecnico.ts"])("%s", (script) => {
    expect(fs.existsSync(path.join(RAIZ, script))).toBe(true);
    expect(caminhoAteOLogin(script)).toBeNull();
  });
  it("a conferência acha o caminho quando ele existe", () => {
    // Um guarda de rota com o login no topo (o escopo/proprios-server.ts busca a sessão só dentro da função, desde o Pacote F)
    expect(caminhoAteOLogin("lib/cadastros/rotas.ts")?.at(-1)).toBe("next-auth");
    expect(caminhoAteOLogin("lib/permissoes-server.ts")?.at(-1)).toBe("next-auth");
    expect(caminhoAteOLogin("lib/escopo/proprios-server.ts")).toBeNull();
  });
});

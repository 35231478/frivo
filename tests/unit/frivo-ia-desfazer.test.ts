/**
 * Frivo IA, a ação em que se pode confiar, na parte pura:
 *  - o que muda sai em campo, antes e depois, da mesma linha que o modelo lê;
 *  - o "feito" que entra na tela só tem os campos conhecidos;
 *  - nenhuma ferramenta do chat grava: quem grava é o Confirmar, pela rota da tela.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { mudancaDaLinha, SEM_DESFAZER } from "@/lib/ia/desfazer";
import { feitoValido } from "@/lib/ia/proposta";

const RAIZ = path.resolve(__dirname, "../..");

describe("o que muda, antes e depois", () => {
  it.each([
    ["Vencimento: 22/12/2026 (antes: 15/12/2026)", { campo: "Vencimento", de: "15/12/2026", para: "22/12/2026" }],
    ["Quando: 18/12 às 14:00 (antes: 16/12 às 08:00)", { campo: "Quando", de: "16/12 às 08:00", para: "18/12 às 14:00" }],
    ["CP-p2, Enel (matriz): 22/12/2026 (antes: 15/12/2026)", { campo: "CP-p2, Enel (matriz)", de: "15/12/2026", para: "22/12/2026" }],
    ["Quem executa: Ana (antes: Bruno (Equipe 2))", { campo: "Quem executa", de: "Bruno (Equipe 2)", para: "Ana" }],
  ])("%s", (linha, esperado) => expect(mudancaDaLinha(linha)).toEqual(esperado));

  it.each(["Cliente: Padaria São João", "Motivo: remarcar (antes do feriado)", "Limpeza do self (antes: duas)", ""])("%s: linha comum, sem mudança", (l) => expect(mudancaDaLinha(l)).toBeNull());
});

describe("o feito que entra na tela", () => {
  it("guarda só o que conhece, e nunca um endereço de fora", () => {
    expect(feitoValido({ texto: "Feito.", href: "https://fora.exemplo", outro: 1, desfazer: { token: "t", texto: "Volta.", ate: 10, extra: 1 } }))
      .toEqual({ texto: "Feito.", desfazer: { token: "t", texto: "Volta.", ate: 10 } });
    expect(feitoValido({ texto: "Feito.", href: "/ordens/1", desfeito: "Voltou.", desfazer: { token: "t" } })).toEqual({ texto: "Feito.", href: "/ordens/1", desfeito: "Voltou." });
    expect(feitoValido({ href: "/x" })).toBeNull();
    expect(feitoValido(null)).toBeNull();
  });
});

describe("nada grava sem o Confirmar", () => {
  const GRAVA = /\b(?:prisma|tx|db)\.(\w+)\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\b|\$executeRaw|\$transaction/;
  const ferramentas = readdirSync(path.join(RAIZ, "lib/ia")).filter((f) => /^(ferramentas|achar-).*\.ts$/.test(f));

  it("as ferramentas do chat só leem", () => {
    expect(ferramentas.length).toBeGreaterThan(10);
    const gravam = ferramentas.filter((f) => GRAVA.test(readFileSync(path.join(RAIZ, "lib/ia", f), "utf8")));
    expect(gravam).toEqual([]);
  });

  it("nenhuma ferramenta chama uma rota de gravação da tela", () => {
    for (const f of ferramentas) expect(readFileSync(path.join(RAIZ, "lib/ia", f), "utf8"), f).not.toMatch(/from "@\/app\/api\//);
  });

  it("a frase de quem não tem Desfazer é curta e diz onde se resolve ou por quê", () => {
    for (const frase of Object.values(SEM_DESFAZER)) {
      expect(frase).toMatch(/^Sem Desfazer: .+\.$/);
      expect(frase.length).toBeLessThan(80);
    }
  });
});

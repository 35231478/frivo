/**
 * Prévia dos modelos de e-mail (prova de 22/12, linha 35): cada variável que os modelos padrão usam, e cada uma oferecida
 * nos chips do editor, tem o seu exemplo. Sem ele, a prévia saía com um buraco ("vence  (10/07/2026)") e não mostrava o
 * e-mail que o cliente recebe; e o assunto aparece resolvido acima da prévia.
 */
import { describe, expect, it } from "vitest";
import { TEMPLATES_PADRAO, VARIAVEIS_DISPONIVEIS, substituirVariaveis } from "@/lib/email-templates";
import { EXEMPLO_VARIAVEIS_EMAIL } from "@/lib/email-templates-exemplo";

const variaveis = (t: string) => [...t.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map((m) => m[1]);

describe("exemplos da prévia dos modelos de e-mail", () => {
  it("toda variável dos modelos padrão tem exemplo", () => {
    const faltam = new Set<string>();
    for (const t of TEMPLATES_PADRAO) for (const v of [...variaveis(t.assunto), ...variaveis(t.corpo)]) if (!(v in EXEMPLO_VARIAVEIS_EMAIL)) faltam.add(`${t.tipo}: ${v}`);
    expect([...faltam]).toEqual([]);
  });

  it("toda variável oferecida no editor tem exemplo", () => {
    expect(VARIAVEIS_DISPONIVEIS.filter((v) => !(v in EXEMPLO_VARIAVEIS_EMAIL))).toEqual([]);
  });

  it("o lembrete de vencimento sai inteiro na prévia, assunto e corpo", () => {
    const t = TEMPLATES_PADRAO.find((x) => x.tipo === "LEMBRETE_VENCIMENTO")!;
    expect(substituirVariaveis(t.assunto, EXEMPLO_VARIAVEIS_EMAIL)).toBe("Lembrete: cobrança vence em 3 dias — Sua Empresa");
    expect(substituirVariaveis(t.corpo, EXEMPLO_VARIAVEIS_EMAIL)).toContain("vence <strong>em 3 dias</strong> (10/07/2026)");
  });
});

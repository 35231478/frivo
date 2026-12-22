/**
 * Varredura (verificação em duas etapas): a chave para digitar no aplicativo vem em grupos de 4 ("ABCD EFGH ...").
 * Com break-all, no celular (390) ela quebrava no meio de um grupo ("2LFK ED" / "FE"); a quebra fica entre os grupos.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { segredoEmGrupos } from "@/lib/acesso/totp";

describe("chave da verificação em duas etapas", () => {
  it("vem em grupos de 4 separados por espaço", () => {
    expect(segredoEmGrupos("6AREUUEK5CEKRXPAO72VJSQB2LFKEDFE")).toBe("6ARE UUEK 5CEK RXPA O72V JSQB 2LFK EDFE");
  });
  it("a tela quebra entre os grupos, não no meio de um", () => {
    const fonte = readFileSync("components/perfil/dois-fatores.tsx", "utf8");
    const linha = fonte.split("\n").find((l) => l.includes("data-chave-2fa"))!;
    expect(linha).not.toContain("break-all");
    expect(linha).toContain("break-normal");
  });
});

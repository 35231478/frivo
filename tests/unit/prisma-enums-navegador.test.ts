/**
 * Abertura no celular: lib/prisma/enums.ts tem os enums do schema com os MESMOS valores do Prisma, sem o cliente gerado
 * inteiro (que ia para o navegador junto com o primeiro enum importado de "@prisma/client", já na tela de login).
 * Mudou um enum no schema: `node scripts/gerar-enums-navegador.mjs` refaz o arquivo.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { $Enums } from "@prisma/client";
import * as enums from "@/lib/prisma/enums";

const RAIZ = path.resolve(__dirname, "../..");

describe("lib/prisma/enums: os enums do Prisma, sem o Prisma", () => {
  it("cada enum do schema está lá, com os mesmos valores e na mesma ordem (refaça com scripts/gerar-enums-navegador.mjs)", () => {
    expect(Object.keys(enums).sort()).toEqual(Object.keys($Enums).sort());
    for (const nome of Object.keys($Enums)) {
      expect(Object.entries((enums as Record<string, object>)[nome]), nome).toEqual(Object.entries(($Enums as Record<string, object>)[nome]));
    }
  });

  it("não importa nada (nem o Prisma): é o que deixa o navegador sem o cliente gerado", () => {
    const src = readFileSync(path.join(RAIZ, "lib/prisma/enums.ts"), "utf8");
    expect(src).not.toMatch(/\bimport\b|\brequire\(/);
  });

  it("lib/validations.ts (usado nos formulários do navegador, inclusive no login) pega os enums daqui, não do @prisma/client", () => {
    const src = readFileSync(path.join(RAIZ, "lib/validations.ts"), "utf8");
    expect(src).not.toMatch(/^\s*import\s+\{[^}]*\}\s+from\s+["']@prisma\/client["']/m);
    expect(src).toMatch(/from "@\/lib\/prisma\/enums"/);
  });
});

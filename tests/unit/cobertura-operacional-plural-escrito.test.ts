/**
 * Cobertura do operacional, VO-23: plural abreviado na tela ("1 usuário(s) · 0 colaborador(es)" em Perfis de acesso,
 * "2 item(ns)" nas ARTs, "3 dia(s)" nos lembretes de e-mail...). As levas de padronização já trocaram o "(s)" pelo
 * plural escrito (lib/texto/plural); estas telas tinham ficado de fora. Aqui, nenhuma delas volta a usar o "(s)".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { plural } from "@/lib/texto/plural";

const TELAS = [
  "components/arts/arts-tela.tsx",
  "components/arts/gaveta-art.tsx",
  "components/cadastros/telas/categorias-produto.tsx",
  "components/cadastros/telas/kits-material.tsx",
  "components/cadastros/telas/modelos-prazo.tsx",
  "components/cadastros/telas/perfis-acesso.tsx",
  "components/cadastros/telas/tabelas-preco.tsx",
  "components/cadastros/telas/tipos-problema.tsx",
  "components/config/email-config-client.tsx",
  "components/orcamento/anexos-proposta.tsx",
  "components/veiculos/crlv-por-foto.tsx",
];

// Tira os comentários (o "(s)" num comentário não aparece na tela)
const semComentarios = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
// "palavra(s)", "item(ns)", "colaborador(es)": uma palavra de 3 letras ou mais colada ao parêntese do plural
const ABREVIADO = /[A-Za-zÀ-ú]{3,}\((s|es|ns)\)(?=[\s.,·`"<:)]|$)/;

describe("VO-23: o plural é escrito nas telas do operacional", () => {
  for (const arq of TELAS) {
    it(arq, () => {
      const src = semComentarios(readFileSync(join(process.cwd(), arq), "utf8"));
      const achado = src.split("\n").find((l) => ABREVIADO.test(l) && !/\b(new Set|filter|map|includes|set\w*)\(s\)/.test(l));
      expect(achado ?? null, arq).toBeNull();
      expect(src, arq).toContain('from "@/lib/texto/plural"');
    });
  }

  it("Perfis de acesso: o Em uso mostra só o que não é zero", () => {
    const src = readFileSync(join(process.cwd(), "components/cadastros/telas/perfis-acesso.tsx"), "utf8");
    expect(src).toContain('u ? plural(u, "usuário", "usuários") : null');
    expect(src).toContain('c ? plural(c, "colaborador", "colaboradores") : null');
    expect(plural(1, "usuário", "usuários")).toBe("1 usuário");
    expect(plural(2, "colaborador", "colaboradores")).toBe("2 colaboradores");
  });
});

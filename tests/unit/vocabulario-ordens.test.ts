import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { UNIDADE } from "@/components/cadastro-rapido/definicoes";

/**
 * Vocabulário único (docs/vocabulario.md, aprovado em 07/12/2026), grupo Ordens de serviço:
 * Local (não Endereço/Unidade), Agenda (não Calendário), Cancelar para OS, Remover para desvincular.
 * Lê só o texto que a pessoa vê: comentários ficam de fora.
 */
const ARQUIVOS = [
  "app/(dashboard)/ordens/nova/page.tsx",
  "components/ordens/ordens-lista-client.tsx",
  "components/os/ficha/ficha-os.tsx",
  "components/os/ficha/prazos-os.tsx",
  "components/os/ficha/valores-os.tsx",
  "components/os/ficha/secoes-os.tsx",
  "lib/os/abas.ts",
  "lib/os/ficha/secoes.ts",
  "components/os/ficha/cabecalho-ficha.tsx",
  "components/os/central/editar-os.tsx",
  "components/os/os-inativar.tsx",
  "components/os/gaveta-equipamentos.tsx",
  "components/os/atividade-equipamentos.tsx",
  "components/os/atividade-execucao.tsx",
  "components/os/desvincular-equipamento.tsx",
  "components/os/os-orcamentos-vinculados.tsx",
  "components/os/material-campo-conferir.tsx",
  "components/os/seletor-tecnicos.tsx",
];

/** O arquivo sem comentários de bloco e de linha (o vocabulário vale para o texto da tela) */
function semComentarios(caminho: string) {
  return readFileSync(join(process.cwd(), caminho), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "").replace(/\s\/\/\s.*$/, "")).join("\n");
}

const PROIBIDOS: [RegExp, string][] = [
  [/Endereço do cliente/, "Local"],
  [/\b(neste|deste|dos) endereços?\b/, "local"],
  [/\bda unidade\b/, "do local"],
  [/\b(no|do|ao) calendário\b/i, "agenda"],
  [/\bOS inativadas?\b/, "OS cancelada"],
  [/"Inativar"/, "Cancelar"],
  [/["'`>][^"'`<>]*\bDesvincular/, "Remover"],
  [/Excluir da cobrança/, "Remover da cobrança"],
];

describe("vocabulário único nas telas de Ordens", () => {
  for (const arquivo of ARQUIVOS) {
    it(`${arquivo} usa os termos de docs/vocabulario.md`, () => {
      const texto = semComentarios(arquivo);
      for (const [antigo, novo] of PROIBIDOS) {
        expect(texto, `"${antigo.source}" deve ser "${novo}"`).not.toMatch(antigo);
      }
    });
  }

  it("o cadastro rápido do lugar do cliente se chama Local (a tabela continua unidades)", () => {
    expect(UNIDADE.entidade.singular).toBe("local");
    expect(UNIDADE.entidade.plural).toBe("locais");
    expect("feminino" in UNIDADE.entidade).toBe(false);
  });

  it("o documento registra os termos aprovados e o que não muda", () => {
    const doc = readFileSync(join(process.cwd(), "docs/vocabulario.md"), "utf8");
    for (const termo of ["| Local |", "| Obra |", "| Agenda |", "| Painel |", "| Fluido refrigerante |", "| Excluir |", "| Inativar |", "| Remover |", "| Cancelar |"]) {
      expect(doc).toContain(termo);
    }
    expect(doc).toContain("Unidade externa e unidade interna");
    expect(doc).toContain("Unidade de medida");
  });
});

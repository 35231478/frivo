/** QA-16 (escritório): "Bloco novo › Bloco novo" quando o cadastro repete o local no setor e na sala */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { setorESala } from "@/lib/equipamento/rotulo-sala";
import { localDoc } from "@/lib/pmoc-documento";

describe("QA-16 setor e sala", () => {
  it("o mesmo local nos dois campos vai uma vez", () => {
    expect(setorESala({ setor: "Bloco novo", localizacao: "Bloco novo" }, " › ")).toBe("Bloco novo");
    expect(setorESala({ setor: "bloco novo ", localizacao: "Bloco  Novo" })).toBe("bloco novo");
  });

  it("locais diferentes, um só ou nenhum", () => {
    expect(setorESala({ setor: "Bloco A", localizacao: "Sala 3" }, " › ")).toBe("Bloco A › Sala 3");
    expect(setorESala({ setor: "Bloco A", localizacao: "Sala 3" })).toBe("Bloco A · Sala 3");
    expect(setorESala({ setor: null, localizacao: "Sala 3" })).toBe("Sala 3");
    expect(setorESala({ setor: "Bloco A", localizacao: "" })).toBe("Bloco A");
    expect(setorESala({ setor: null, localizacao: null })).toBeNull();
  });

  it("o documento do PMOC usa a mesma regra", () => {
    expect(localDoc({ unidadeNome: "Matriz", setor: "Bloco novo", localizacao: "Bloco novo" })).toBe("Matriz · Bloco novo");
    expect(localDoc({ unidadeNome: null, setor: null, localizacao: null })).toBe("—");
  });

  it("as telas que juntam setor e sala passam pela regra", () => {
    const arquivos = [
      "components/pmoc/pmoc-editor.tsx", "lib/os/visitas-server.ts", "lib/os/vincular-equipamentos.ts",
      "components/equipamentos/equipamento-perfil.tsx", "app/(dashboard)/contratos/[id]/page.tsx", "lib/projetos/entrega-server.ts",
    ];
    for (const a of arquivos) {
      const fonte = readFileSync(join(process.cwd(), a), "utf8");
      expect(fonte, a).toMatch(/setorESala\(/);
      expect(fonte, a).not.toMatch(/\[\w+\.setor, \w+\.localizacao\]/);
    }
  });
});

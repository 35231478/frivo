/**
 * Cobertura do operacional, VO-23 (parte 2): os avisos que vêm do servidor também escrevem o plural. Antes, ao inativar
 * um técnico: "É responsável pelo(s) contrato(s) CT-1"; uma equipe: "1 membro continua ativo(s) como colaborador(es)";
 * um equipamento do PMOC: "Saiu de 1 OS futura(s) ... 1 ficou(aram) sem equipamento". Os avisos do técnico também
 * diziam "até você trocar". Aqui, nenhum desses arquivos volta ao "(s)" nem ao "você" nos textos.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const ARQUIVOS = [
  "lib/inativacao-server.ts",
  "app/api/equipamentos/[id]/impacto/route.ts",
  "app/api/pmocs/[id]/impacto/route.ts",
  "app/api/pmocs/[id]/equipamentos/route.ts",
  "app/api/ordens/[id]/orcamento/route.ts",
  "lib/pmoc-futuras-server.ts",
  "lib/pmoc-vigente-server.ts",
  "lib/pmoc-cronograma-server.ts",
  "lib/arts/renovacao-server.ts",
];

const semComentarios = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
// "contrato(s)", "colaborador(es)", "ficou(aram)", "à(s)", "O(s)": o parêntese do plural colado à palavra
const ABREVIADO = /[A-Za-zÀ-ú]\((s|es|ns|aram)\)/;

describe("VO-23: o plural é escrito nos avisos do servidor", () => {
  for (const arq of ARQUIVOS) {
    it(arq, () => {
      const linhas = semComentarios(readFileSync(join(process.cwd(), arq), "utf8")).split("\n");
      // Uma chamada de função com "(s)" (ex.: "filter((s) =>") não é texto: só conta a palavra colada ao parêntese
      expect(linhas.find((l) => ABREVIADO.test(l) && !/\w+\(s\)\s*[,;)=?.]/.test(l.replace(ABREVIADO, ""))) ?? null, arq).toBeNull();
      expect(linhas.filter((l) => /`[^`]*\bvocê\b/.test(l)), arq).toEqual([]);
    });
  }

  it("o aviso de quem sai das OS futuras do PMOC, no singular e no plural", async () => {
    const { textoRetirada } = await import("@/lib/pmoc-futuras-server");
    expect(textoRetirada([{ nome: "PMOC 2027 — Clínica", retiradas: 1, canceladas: 0, mantidas: 0 } as any])).toBe("Saiu de 1 OS futura do PMOC 2027 — Clínica.");
    expect(textoRetirada([{ nome: "PMOC 2027 — Clínica", retiradas: 1, canceladas: 1, mantidas: 1 } as any]))
      .toBe("Saiu de 2 OS futuras do PMOC 2027 — Clínica (1 cancelada por ficar sem equipamento); 1 ficou sem equipamento: cancele pela OS.");
    expect(textoRetirada([{ nome: "PMOC 2027 — Clínica", retiradas: 0, canceladas: 2, mantidas: 2 } as any]))
      .toBe("Saiu de 2 OS futuras do PMOC 2027 — Clínica (2 canceladas por ficar sem equipamento); 2 ficaram sem equipamento: cancele pela OS.");
  });
});

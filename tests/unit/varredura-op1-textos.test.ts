/**
 * Varredura do Operacional (16/12): textos de tela que mandavam o usuário para um caminho de menu que não existe mais.
 * O App do colaborador saiu de Equipes e fica em Configurações; os modelos de checklist de veículo ficam em Frota › Checklists.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(p, "utf8");
// Só o texto que o usuário vê: comentários não contam
const semComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const TELAS = [
  "components/mapa/mapa-client.tsx",
  "app/(dashboard)/colaboradores/[id]/editar/page.tsx",
  "components/tecnico/indicador-localizacao.tsx",
  "lib/equipes/presentes.ts",
  "components/cadastros/telas/usuarios.tsx",
  "components/veiculos/checklist-diario.tsx",
];

describe("textos com o caminho do menu atual", () => {
  it.each(TELAS)("%s não cita caminho antigo", (p) => {
    const s = semComentarios(ler(p));
    expect(s).not.toContain("Equipes › App do colaborador");
    expect(s).not.toContain("Equipes › Técnicos");
    expect(s).not.toContain("Configurações › Checklists de veículo");
  });
  it("o checklist diário manda para Frota › Checklists", () => {
    expect(ler("components/veiculos/checklist-diario.tsx").match(/Frota › Checklists/g)).toHaveLength(2);
  });
});

/**
 * Observações menores da cobertura do operacional (docs/varredura/cobertura-operacional.md):
 *  - Equipes › Inativar repetia a palavra: "Inativar equipe Equipe Preventiva?";
 *  - o botão de inativar de cada linha se chamava só "Inativar perfil de acesso": o leitor de tela não
 *    dizia de qual linha era (o Editar já levava o nome);
 *  - Pendências técnicas sem equipamento repetiam "Reclamação do cliente" no selo e no título;
 *  - Frota › Checklists preenchidos › Inativar usava "Cancelar / Inativar"; os outros cadastros usam
 *    "Voltar / Sim, inativar".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { entidadeENome, textoInativar, textoReativar } from "@/lib/cadastros/regras-arquivar";
import { tituloDaOcorrencia } from "@/lib/ocorrencias/regras";

const fonte = (p: string) => readFileSync(p, "utf8");

describe("inativar: a entidade não se repete no título", () => {
  it("quando o nome já começa pela entidade, ela sai", () => {
    expect(entidadeENome("equipe", "Equipe Preventiva")).toBe("Equipe Preventiva");
    expect(entidadeENome("equipe", "Equipe")).toBe("Equipe");
    expect(textoInativar("equipe", "Equipe Preventiva", "f").titulo).toBe("Inativar Equipe Preventiva?");
    expect(textoReativar("equipe", "Equipe Preventiva", "f").titulo).toBe("Reativar Equipe Preventiva?");
  });

  it("nos outros casos, segue igual", () => {
    expect(entidadeENome("equipe", "Preventiva")).toBe("equipe Preventiva");
    expect(entidadeENome("tipo de OS", "Manutenção preventiva")).toBe("tipo de OS Manutenção preventiva");
    expect(entidadeENome("equipe", "Equipes externas")).toBe("equipe Equipes externas");
    expect(entidadeENome("cargo", "")).toBe("cargo");
    expect(entidadeENome("cargo", null)).toBe("cargo");
    expect(textoInativar("cargo", "Técnico").titulo).toBe("Inativar cargo Técnico?");
  });

  it("o botão de ícone leva o nome da linha no nome acessível", () => {
    const src = fonte("components/ui/inativar-registro.tsx");
    expect(src).toContain("aria-label={`${rotulo} ${entidadeENome(entidade, nome)}`}");
  });
});

describe("pendência técnica sem equipamento", () => {
  it("o título é o começo da descrição, não o tipo que já está no selo", () => {
    expect(tituloDaOcorrencia({ tipo: "RECLAMACAO", descricao: "Ar da sala 3 pinga  na mesa", equipamento: null })).toBe("Ar da sala 3 pinga na mesa");
    expect(tituloDaOcorrencia({ tipo: "RECLAMACAO", descricao: "x".repeat(100) })).toBe(`${"x".repeat(69)}…`);
    expect(tituloDaOcorrencia({ tipo: "RECLAMACAO", descricao: "  " })).toBe("Reclamação do cliente");
  });

  it("com equipamento, o título segue o equipamento", () => {
    expect(tituloDaOcorrencia({ tipo: "PARADO", descricao: "Não liga", equipamento: { nome: "Split LG 12k" } })).toBe("Split LG 12k");
  });

  it("a lista não repete a descrição embaixo quando ela já é o título", () => {
    const src = fonte("components/ocorrencias/painel-ocorrencias.tsx");
    expect(src).toContain("{l.equipamento && <p className=\"text-xs text-ink-muted line-clamp-1\">{l.descricao}</p>}");
  });
});

describe("checklist de veículo preenchido: inativar com os botões dos outros cadastros", () => {
  it("Voltar / Sim, inativar", () => {
    const src = fonte("components/veiculos/checklists-preenchidos.tsx");
    expect(src).toContain('confirmarTexto: "Sim, inativar", cancelarTexto: "Voltar"');
  });
});

/**
 * Formulários, modelo único: a regra pura de leitura para o relatório (lib/formularios/relatorio.ts).
 * Só o respondido, na ordem das perguntas, com o texto da pergunta na hora; Interno e Privado fora.
 */
import { describe, expect, it } from "vitest";
import { chaveDoCard, lerPreenchimentos, urlDoArquivo, type PreenchimentoParaLer } from "@/lib/formularios/relatorio";

const resp = (id: string, ordem: number, valor: string | null, extra: Partial<PreenchimentoParaLer["respostas"][number]> = {}) =>
  ({ id, valor, arquivos: null, textoPergunta: null, campo: { label: `Pergunta ${ordem}`, tipo: "TEXTO_CURTO", ordem }, ...extra });
const p = (extra: Partial<PreenchimentoParaLer> = {}): PreenchimentoParaLer => ({
  atividadeId: "a1", equipamentoId: "eq1", formularioId: "f1",
  formulario: { nome: "Laudo", visibilidade: "PUBLICO", origemLegado: null },
  respostas: [resp("r2", 2, "Dois"), resp("r1", 1, "Um", { textoPergunta: "Pergunta 1 (como era)" }), resp("r3", 3, "  ")],
  ...extra,
});

describe("lerPreenchimentos", () => {
  it("ordem das perguntas, texto da hora da resposta, resposta em branco fora, ref fr:", () => {
    const [f] = lerPreenchimentos([p()], new Set());
    expect(f).toMatchObject({ nome: "Laudo", atividadeId: "a1", equipamentoId: "eq1" });
    expect(f.campos.map((c) => [c.rotulo, c.valor, c.ref])).toEqual([["Pergunta 1 (como era)", "Um", "fr:r1"], ["Pergunta 2", "Dois", "fr:r2"]]);
  });
  it("foto sem texto entra pelo arquivo; formulário sem nada respondido não entra", () => {
    const [f] = lerPreenchimentos([p({ respostas: [resp("r1", 1, null, { arquivos: [{ url: "data:image/png;base64,AA" }], campo: { label: "Foto", tipo: "FOTO", ordem: 1 } })] })], new Set());
    expect(f.campos[0]).toMatchObject({ tipo: "FOTO", arquivoUrl: "data:image/png;base64,AA", valor: null });
    expect(lerPreenchimentos([p({ respostas: [resp("r1", 1, "")] })], new Set())).toEqual([]);
  });
  it("Interno, Privado e preenchimento sem atividade (veículo) ficam fora", () => {
    expect(lerPreenchimentos([p({ formulario: { nome: "X", visibilidade: "INTERNO" } })], new Set())).toEqual([]);
    expect(lerPreenchimentos([p()], new Set(["feq:a1:eq1:f1"]))).toEqual([]);
    expect(lerPreenchimentos([p({ atividadeId: null })], new Set())).toEqual([]);
  });
  it("chave do card: da atividade, do equipamento e do checklist copiado", () => {
    expect(chaveDoCard(p({ equipamentoId: null }))).toBe("fat:a1:f1");
    expect(chaveDoCard(p())).toBe("feq:a1:eq1:f1");
    expect(chaveDoCard(p({ formulario: { nome: "C", visibilidade: "PUBLICO", origemLegado: "checklist_geral:te1" } }))).toBe("chk:a1:eq1");
  });
  it("urlDoArquivo: a primeira url; foto do checklist copiado (fotoAtendimentoId) não tem url", () => {
    expect(urlDoArquivo([{ fotoAtendimentoId: "x" }, { url: "/a.jpg" }])).toBe("/a.jpg");
    expect(urlDoArquivo([{ fotoAtendimentoId: "x" }])).toBeNull();
    expect(urlDoArquivo(null)).toBeNull();
  });
});

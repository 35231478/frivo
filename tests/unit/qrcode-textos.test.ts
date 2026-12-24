/** Os textos da etiqueta do equipamento e a volta da impressão (lib/qrcode-textos). Dados fictícios. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { rotuloDaVolta, textosDaEtiqueta } from "@/lib/qrcode-textos";

describe("a etiqueta diz qual é o aparelho", () => {
  const vazio = { marca: "Marca", modelo: "FX-71", patrimonio: null, setor: null, localizacao: null, unidade: { nome: "Edifício (fictício)" } };
  it("24 evaporadoras iguais no mesmo prédio: cada uma com a TAG, o andar e a sala", () => {
    expect(textosDaEtiqueta({ ...vazio, patrimonio: "EV-101", setor: "1º andar", localizacao: "Sala 101" })).toEqual({ equipamento: "EV-101 · Marca FX-71", local: "1º andar · Sala 101 · Edifício (fictício)" });
  });
  it("sem TAG, setor nem ambiente fica como era; texto repetido ou em branco não sobra", () => {
    expect(textosDaEtiqueta(vazio)).toEqual({ equipamento: "Marca FX-71", local: "Edifício (fictício)" });
    expect(textosDaEtiqueta({ ...vazio, patrimonio: " ", setor: "Recepção", localizacao: "Recepção", unidade: null })).toEqual({ equipamento: "Marca FX-71", local: "Recepção" });
    expect(textosDaEtiqueta(null)).toEqual({ equipamento: null, local: null });
  });
  it("a seta volta para a tela de onde a impressão foi aberta", () => {
    expect(["/equipamentos/e1", "/localizacoes", "/projetos/p1?aba=entrega", "/qrcodes"].map(rotuloDaVolta))
      .toEqual(["Voltar ao equipamento", "Voltar às localizações", "Voltar à obra", "Voltar para QR Codes"]);
  });
  it("a impressão pela obra lê só os equipamentos ativos dela, na empresa da sessão", () => {
    const p = readFileSync("app/(dashboard)/qrcodes/imprimir/page.tsx", "utf8");
    expect(p).toContain("where: { empresaId, ...WHERE_QR_NAO_CANCELADO, equipamento: { ativo: true, ...(obra ? { projetoId: obra } : { unidadeId: { in: unidades } }) } }");
  });
});

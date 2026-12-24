import { describe, expect, it } from "vitest";
import { avisoFormularioObrigatorio } from "@/lib/os/formulario-obrigatorio";

const tipo = { formTypeMappings: [
  { tipoEquipamentoId: "split", formularioTemplate: { nome: "Vistoria" } }, { tipoEquipamentoId: "vrf", formularioTemplate: { nome: "Vistoria" } },
  { tipoEquipamentoId: "chiller", formularioTemplate: { nome: "Leitura do chiller" } },
] };

describe("Nova OS: formulário obrigatório do tipo de OS", () => {
  it("sem formulário, nada; sem equipamento, os nomes uma vez só e onde se preenche", () => {
    expect(avisoFormularioObrigatorio(null, [])).toBeNull();
    expect(avisoFormularioObrigatorio({ formTypeMappings: [] }, [])).toBeNull();
    expect(avisoFormularioObrigatorio(tipo, [])).toBe("Formulário obrigatório deste tipo de OS: Vistoria, Leitura do chiller. Preenchido em cada equipamento vinculado.");
  });
  it("com equipamento, só o que vale para ele", () => {
    expect(avisoFormularioObrigatorio(tipo, [{ tipoEquipamento: { id: "chiller" } }])).toBe("Formulário obrigatório para concluir: Leitura do chiller.");
    expect(avisoFormularioObrigatorio(tipo, [{ tipoEquipamento: { id: "fancoil" } }, { tipoEquipamento: null }])).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { tituloPadraoAtividade } from "@/components/os/os-atividades";
import { textosRelatorio } from "@/lib/relatorio-os/idioma";

/** Auditoria de padrão Field, lote 4 (docs/os-field/auditoria/lote4.md): o Frivo não pode pedir mais cliques que o Field. */
const ler = (a: string) => readFileSync(a, "utf8");

describe("auditoria Field, lote 4", () => {
  it("Nova atividade: o título não é obrigatório (o Field não pede); em branco, vale o tipo ou \"Atendimento\", como na abertura da OS", () => {
    expect(tituloPadraoAtividade(null)).toBe("Atendimento");
    expect(tituloPadraoAtividade("  ")).toBe("Atendimento");
    expect(tituloPadraoAtividade("Manutenção corretiva")).toBe("Manutenção corretiva");
    const f = ler("components/os/os-atividades.tsx");
    expect(f).not.toContain('setErroForm("O título é obrigatório.")');
    expect(f).toContain("titulo: form.titulo.trim() || tituloPadraoAtividade(nomeDoTipoNova)");
    expect(f).toContain('<FormField label="Título">');
    expect(f).not.toContain('<FormField label="Título" required>\n        <Input value={form.titulo}');
    expect(f).toContain("placeholder={tituloPadraoAtividade(nomeDoTipoNova)} data-titulo-nova-atividade");
    // a mesma regra da abertura da OS
    expect(ler("lib/os/abertura.ts")).toContain('parsed.data.titulo?.trim() || tipoOs?.nome || "Atendimento"');
  });

  it("relatório do cliente: telefone e e-mail do cliente em Dados do cliente, como no Field", () => {
    const d = ler("components/relatorio/relatorio-os-documento.tsx");
    expect(d).toContain("data-telefone-cliente>{t.telefone} {d.cliente.telefone || d.cliente.celular}");
    expect(d).toContain("data-email-cliente>{t.email} {d.cliente.email}");
    expect([textosRelatorio("pt").telefone, textosRelatorio("en").telefone, textosRelatorio("es").telefone]).toEqual(["Telefone", "Phone", "Teléfono"]);
  });
});

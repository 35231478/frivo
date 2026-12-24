/**
 * Ensaio da virada, 2ª rodada: a mudança de sistema por cima do que já entrou em novembro (lib/importacao/comparar).
 * O que a linha muda num cadastro que já existe, o aviso do cadastro mexido no Frivo depois da importação e o contrato
 * que já existe comparado com a planilha.
 */
import { rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import {
  MARGEM_DA_IMPORTACAO_MS, avisoMexidoNoFrivo, diferencas, diferencasDoContrato, msgContratoIgual, msgContratoMudou, normalizar, textoDasDiferencas,
} from "@/lib/importacao/comparar";

describe("o que a linha muda num cadastro que já existe", () => {
  it("compara pelo valor: data pelo dia, Decimal e número pelo número, texto sem espaço nas pontas, vazio é vazio", () => {
    expect(normalizar(new Date("2026-11-20T15:00:00Z"))).toBe("2026-11-20");
    expect(normalizar(new Prisma.Decimal("18.50"))).toBe("18.5");
    expect(normalizar(18.5)).toBe("18.5");
    expect(normalizar("  a@x.com ")).toBe("a@x.com");
    expect(normalizar("")).toBeNull();
    expect(normalizar(null)).toBeNull();
  });

  it("só o que veio preenchido e o cadastro tem; vazio não muda; o nome que é a chave fica de fora", () => {
    const atual = { nome: "Clínica A", email: "a@x.com", telefone: null, valorPadrao: new Prisma.Decimal("18.50"), atualizadoEm: new Date() };
    expect(diferencas(atual, { nome: "Clínica A", email: "a@x.com", valorPadrao: 18.5 })).toEqual([]);
    expect(diferencas(atual, { email: undefined, telefone: "(47) 3333-0000", inexistente: "x" })).toEqual([{ campo: "telefone", antes: null, depois: "(47) 3333-0000" }]);
    expect(diferencas(atual, { nome: "CLÍNICA A" }, ["nome"])).toEqual([]);
    expect(diferencas(atual, { especialidades: ["a"] } as Record<string, unknown>)).toEqual([]);
  });

  it("o texto: até 4 campos, o valor em reais com vírgula, o texto longo cortado", () => {
    const ds = diferencas({ email: "a@x.com", valorPadrao: 18.5, telefone: null, celular: "1", cidade: "Joinville" },
      { email: "contas@x.com", valorPadrao: 20, telefone: "(47) 3333-0000", celular: "2", cidade: "Blumenau" });
    expect(textoDasDiferencas(ds)).toBe("Muda: e-mail (a@x.com → contas@x.com), preço (18,50 → 20,00), telefone (vazio → (47) 3333-0000), celular (1 → 2) e mais 1.");
    expect(textoDasDiferencas([{ campo: "observacoes", antes: null, depois: "x".repeat(60) }])).toBe(`Muda: observações (vazio → ${"x".repeat(39)}…).`);
  });

  it("mexido no Frivo depois da importação: avisa; na própria gravação (as idas de uma planilha grande), não", () => {
    const importado = new Date("2026-11-20T15:00:00Z");
    expect(avisoMexidoNoFrivo(new Date(importado.getTime() + MARGEM_DA_IMPORTACAO_MS - 1000), importado)).toBeNull();
    expect(avisoMexidoNoFrivo(new Date("2026-12-03T13:00:00Z"), importado)).toBe(
      "Alterado no Frivo em 03/12/2026, depois da importação de 20/11/2026: a planilha desfaz essa correção. Se a do Frivo é a certa, deixe a célula vazia.",
    );
  });
});

describe("o contrato que já existe, comparado com a planilha", () => {
  const rotulo = { tipo: (v: string) => ({ PREVENTIVA: "Manutenção Preventiva", INSTALACAO: "Instalação" }[v] ?? v), periodicidade: rotuloPeriodicidade, situacao: (v: string) => ({ ATIVO: "Ativo", ENCERRADO: "Encerrado", SUSPENSO: "Suspenso" }[v] ?? v) };
  const noFrivo = { clienteId: "c1", tipo: "PREVENTIVA", status: "SUSPENSO", periodicidade: "MENSAL", valorMensal: 760, dataInicio: "2025-01-01", dataFim: null, diaVencimento: 10 };

  it("Ativo na planilha é o Suspenso que a importação deixou; vazio não compara: igual", () => {
    expect(diferencasDoContrato(noFrivo, { clienteId: "c1", tipo: "PREVENTIVA", situacao: "ATIVO", repeticao: { periodicidade: "MENSAL" }, valorMensal: 760, dataInicio: "2025-01-01", diaVencimento: 10 }, rotulo)).toEqual([]);
    expect(diferencasDoContrato(noFrivo, { clienteId: "c1" }, rotulo)).toEqual([]);
    expect(msgContratoIgual("CT-104")).toBe("Já está no Frivo, igual (CT-104): nada a fazer.");
  });

  it("reajuste, encerramento e outro cliente: diz o que mudou e onde ajustar", () => {
    const ds = diferencasDoContrato(noFrivo, { clienteId: "c2", situacao: "ENCERRADO", valorMensal: 794.2, dataFim: "2027-01-31", repeticao: { periodicidade: "TRIMESTRAL" }, diaVencimento: 5 }, rotulo);
    expect(ds).toEqual([
      "cliente: é outro CNPJ/CPF na planilha",
      "situação: Suspenso no Frivo, Encerrado na planilha",
      "valor mensal: 760,00 no Frivo, 794,20 na planilha",
      "periodicidade: Mensal no Frivo, Trimestral na planilha",
      "dia de vencimento: 10 no Frivo, 5 na planilha",
      "fim: vazio no Frivo, 31/01/2027 na planilha",
    ]);
    expect(msgContratoMudou("CT-104", ds.slice(2, 3))).toBe(
      "numero: o CT-104 já está no Frivo e mudou: valor mensal: 760,00 no Frivo, 794,20 na planilha. A planilha não altera contrato: ajuste na tela do contrato antes de ativar.",
    );
  });
});

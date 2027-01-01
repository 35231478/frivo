/**
 * Lote 8: a regra pura da garantia (lib/garantia/regras) e o bloqueio do Faturar (lib/faturamento/fatura).
 */
import { describe, expect, it } from "vitest";
import {
  fimGarantiaPeca, fimGarantiaServico, lerMotivoCortesia, motivoNaoMarcarGarantia, mostrarServicoAnterior, nomesDosTecnicos, situacaoDoFim,
  textoDepoisDaOsOriginal, textoPeca, textoServicoAnterior,
} from "@/lib/garantia/regras";
import { motivoNaoFaturarOs } from "@/lib/faturamento/fatura";

describe("garantia do serviço e da peça", () => {
  it("conta do DIA da conclusão em Brasília (concluída às 23h de Brasília = 02h UTC do dia seguinte)", () => {
    const concluida = new Date("2027-01-11T02:00:00Z"); // 10/01 às 23h em Brasília
    expect(fimGarantiaServico(concluida, 90).toISOString().slice(0, 10)).toBe("2027-04-10");
    expect(fimGarantiaPeca(concluida, 12).toISOString().slice(0, 10)).toBe("2028-01-10");
    // O dia que não existe no mês de chegada fica no último dele, e não passa para o mês seguinte
    expect(fimGarantiaPeca("2027-08-31T15:00:00Z", 6).toISOString().slice(0, 10)).toBe("2028-02-29");
    expect(fimGarantiaPeca("2027-01-31T15:00:00Z", 3).toISOString().slice(0, 10)).toBe("2027-04-30");
  });

  it("o último dia vale inteiro; vencida só no dia seguinte", () => {
    const fim = new Date("2027-04-10T00:00:00Z");
    expect(situacaoDoFim(fim, new Date("2027-04-11T02:59:00Z"))).toBe("vigente"); // 10/04 às 23h59 em Brasília
    expect(situacaoDoFim(fim, new Date("2027-04-11T03:00:00Z"))).toBe("vencida");
  });

  it("textos: dentro do prazo, fora do prazo (cobra), peça e técnicos", () => {
    const fim = "2027-04-10T00:00:00.000Z";
    expect(textoServicoAnterior({ rotulo: "OS-100", fim, situacao: "vigente" })).toBe("Serviço da OS-100 em garantia até 10/04/2027.");
    expect(textoServicoAnterior({ rotulo: "OS-100", fim, situacao: "vencida" })).toBe("Garantia do serviço da OS-100 venceu em 10/04/2027. A OS é cobrada.");
    expect(textoDepoisDaOsOriginal({ fim, situacao: "vigente" })).toBe("serviço em garantia até 10/04/2027.");
    expect(textoPeca({ nome: "Compressor", fim, situacao: "vigente", osId: "o", osRotulo: "OS-1" })).toBe("Compressor em garantia do fabricante até 10/04/2027");
    expect(nomesDosTecnicos([{ nome: "Carlos Souza" }])).toBe("Carlos");
    expect(nomesDosTecnicos([{ nome: "Carlos Souza" }, { nome: "Ana Lima" }, { nome: "Bia" }])).toBe("Carlos, Ana e Bia");
  });

  it("marcar como garantia: só com o serviço em garantia, sem fatura e não cancelada", () => {
    const vigente = { rotulo: "OS-100", fim: "2027-04-10T00:00:00.000Z", situacao: "vigente" as const };
    expect(motivoNaoMarcarGarantia({ servico: vigente, temFatura: false, cancelada: false })).toBeNull();
    expect(motivoNaoMarcarGarantia({ servico: { ...vigente, situacao: "vencida" }, temFatura: false, cancelada: false })).toBe("A garantia do serviço da OS-100 venceu em 10/04/2027. A OS é cobrada.");
    expect(motivoNaoMarcarGarantia({ servico: vigente, temFatura: true, cancelada: false })).toMatch(/já tem fatura/);
    expect(motivoNaoMarcarGarantia({ servico: vigente, temFatura: false, cancelada: true })).toMatch(/cancelada/);
    expect(motivoNaoMarcarGarantia({ servico: null, temFatura: false, cancelada: false })).toMatch(/Nenhum serviço concluído/);
  });

  it("garantia por cortesia: fora do prazo, só com a permissão e o motivo (5 caracteres ou mais)", () => {
    const vencida = { rotulo: "OS-100", fim: "2027-04-10T00:00:00.000Z", situacao: "vencida" as const };
    const base = { servico: vencida, temFatura: false, cancelada: false };
    expect(motivoNaoMarcarGarantia({ ...base, cortesia: { pode: false, motivo: "Cliente antigo" } })).toMatch(/venceu em 10\/04\/2027/);
    expect(motivoNaoMarcarGarantia({ ...base, cortesia: { pode: true, motivo: null } })).toBe("A garantia do serviço da OS-100 venceu em 10/04/2027. Para dar por cortesia, informe o motivo (mínimo de 5 caracteres).");
    expect(motivoNaoMarcarGarantia({ ...base, cortesia: { pode: true, motivo: "Cliente antigo" } })).toBeNull();
    // Com fatura ou cancelada, nem a cortesia passa
    expect(motivoNaoMarcarGarantia({ ...base, temFatura: true, cortesia: { pode: true, motivo: "Cliente antigo" } })).toMatch(/já tem fatura/);
    expect(lerMotivoCortesia("  Cliente   antigo ")).toBe("Cliente antigo");
    expect(lerMotivoCortesia(" ok ")).toBeNull();
    expect(lerMotivoCortesia(42)).toBeNull();
    expect(lerMotivoCortesia("x".repeat(900))).toHaveLength(500);
  });

  it("topo da OS: em garantia sempre aparece; vencida só até 30 dias depois do fim", () => {
    const ref = new Date("2027-05-01T15:00:00Z");
    expect(mostrarServicoAnterior({ fim: "2027-04-10T00:00:00.000Z", situacao: "vencida" }, ref)).toBe(true);
    expect(mostrarServicoAnterior({ fim: "2027-03-01T00:00:00.000Z", situacao: "vencida" }, ref)).toBe(false);
    expect(mostrarServicoAnterior({ fim: "2027-03-01T00:00:00.000Z", situacao: "vigente" }, ref)).toBe(true);
    expect(mostrarServicoAnterior(null, ref)).toBe(false);
  });

  it("Faturar recusa a OS de garantia, também a de contrato", () => {
    expect(motivoNaoFaturarOs({ status: "CONCLUIDA", emGarantia: true })).toBe("OS de garantia não gera cobrança.");
    expect(motivoNaoFaturarOs({ status: "CONCLUIDA", emGarantia: false })).toBeNull();
    // Decisão do Edione: a OS de garantia de contrato também não cobra (fica fora da medição por serviço)
    expect(motivoNaoFaturarOs({ status: "CONCLUIDA", contratoId: "ct1", emGarantia: true })).toBe("OS de garantia não gera cobrança.");
    expect(motivoNaoFaturarOs({ status: "CONCLUIDA", contratoId: "ct1", emGarantia: false })).toMatch(/fature pelo contrato/);
  });
});

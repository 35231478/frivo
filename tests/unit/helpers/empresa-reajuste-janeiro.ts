/**
 * 39 contratos fictícios para o mês de reajuste (janeiro de 2027), um pouco de cada caso. Usado pelo teste e pelos prints
 * do QA. Nada aqui é de cliente real.
 */
type Caso = { id: string; dados: Record<string, unknown>; itens?: [string, number, number][] };
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const JAN = { dataInicio: D("2026-01-05") };
const INDICES = ["IPCA", "IGPM", "INPC", "PERCENTUAL_FIXO"] as const;
const indice = (i: (typeof INDICES)[number]) => ({ reajusteAtivo: true, reajusteIndice: i, reajustePercentual: i === "PERCENTUAL_FIXO" ? 5 : null });
const n2 = (n: number) => String(n).padStart(2, "0");

export const CASOS: Caso[] = [
  // 20 com aniversário em janeiro e índice no cadastro: 8 IPCA, 4 IGP-M, 3 INPC, 5 percentual fixo
  ...Array.from({ length: 20 }, (_, i): Caso => ({
    id: `jan${n2(i + 1)}`, dados: { ...JAN, ...indice(i < 8 ? "IPCA" : i < 12 ? "IGPM" : i < 15 ? "INPC" : "PERCENTUAL_FIXO"), valorMensal: 1000 + i * 137 },
  })),
  // Quantidade maior que 1: o centavo do valor unitário muda a soma
  { id: "itens", dados: { ...JAN, ...indice("PERCENTUAL_FIXO"), reajustePercentual: 4.46, valorMensal: 0 }, itens: [["Preventiva de split", 7, 43.03], ["Limpeza de duto", 3, 118.77]] },
  { id: "desconto", dados: { ...JAN, ...indice("PERCENTUAL_FIXO"), valorMensal: 0, descontoTipo: "VALOR", desconto: 50 }, itens: [["Preventiva", 4, 250], ["Plantão", 1, 300]] },
  { id: "aceite", dados: { ...JAN, ...indice("IPCA"), reajusteExigeAceite: true, valorMensal: 4200 } },
  { id: "semregra", dados: { ...JAN, valorMensal: 1800 } },
  { id: "combinado", dados: { ...JAN, ...indice("PERCENTUAL_FIXO"), valorMensal: 1000 } },
  { id: "anterior", dados: { ...JAN, ...indice("PERCENTUAL_FIXO"), nfseReferencia: "ANTERIOR", valorMensal: 1000 } },
  { id: "trimestral", dados: { ...JAN, ...indice("PERCENTUAL_FIXO"), periodicidade: "TRIMESTRAL", valorMensal: 3000 } },
  { id: "termina", dados: { ...JAN, ...indice("PERCENTUAL_FIXO"), dataFim: D("2026-12-31"), valorMensal: 1000 } },
  { id: "cobrado", dados: { ...JAN, ...indice("PERCENTUAL_FIXO"), valorMensal: 1000 } },
  // 10 com aniversário noutro mês, ou com menos de 12 meses: não entram em janeiro
  ...Array.from({ length: 8 }, (_, i): Caso => ({ id: `outro${i + 1}`, dados: { dataInicio: D(`2026-${n2(i + 3)}-10`), ...indice(INDICES[i % 4]), valorMensal: 900 + i } })),
  { id: "novo", dados: { dataInicio: D("2026-06-01"), reajusteMesAniversario: 1, ...indice("IPCA"), valorMensal: 700 } },
  { id: "semregra-outro", dados: { dataInicio: D("2026-05-01"), valorMensal: 650 } },
];

/** Grava os 39 na empresa (sem gerar previsão: isso é do teste ou da tela). Devolve os ids na ordem */
export async function criarContratosDeJaneiro(prisma: any, o: { empresaId: string; clienteIds: string[]; prefixo?: string; numero?: (i: number) => string }): Promise<string[]> {
  const ids: string[] = [];
  for (const [i, c] of CASOS.entries()) {
    const id = `${o.prefixo ?? ""}${c.id}`;
    const { desconto, descontoTipo, valorMensal, ...dados } = c.dados as Record<string, any>;
    const bruto = (c.itens ?? []).reduce((s, [, q, v]) => s + Math.round(q * v * 100), 0) / 100;
    const valor = c.itens ? Math.round((bruto - (desconto ?? 0)) * 100) / 100 : valorMensal;
    await prisma.contrato.create({
      data: {
        id, empresaId: o.empresaId, clienteId: o.clienteIds[i % o.clienteIds.length], numero: o.numero?.(i) ?? `CT-${n2(i + 1)}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
        periodicidade: "MENSAL", diaFaturamento: 1, dataFim: D("2028-12-31"), ...dados, valorMensal: valor, ...(desconto ? { desconto, descontoTipo } : {}),
        itens: { create: (c.itens ?? [["Manutenção preventiva", 1, valor]]).map(([descricao, quantidade, valorUnitario], ordem) => ({ descricao, quantidade, valorUnitario, ordem })) },
      },
    });
    ids.push(id);
  }
  return ids;
}

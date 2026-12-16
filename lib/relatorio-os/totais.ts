/**
 * A linha de totais do relatório do cliente, como no Field (pergunta 13): serviços + produtos = total. Soma as linhas
 * das abas Serviços e Produtos da OS (os_itens_orcamento, pelo tipo), as mesmas que a OS mostra. Sem nenhuma linha, a
 * seção não aparece (null).
 */
export interface TotaisRelatorio { servicos: number; produtos: number; total: number }

type Numero = number | string | { toNumber(): number } | null | undefined;
export interface LinhaTotal { tipo?: string | null; valorTotal: Numero }

function numero(v: Numero): number {
  if (v === null || v === undefined) return 0;
  const n = typeof v === "object" ? v.toNumber() : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Centavos, para a soma não carregar a sobra do ponto flutuante (0,1 + 0,2) */
const centavos = (n: number) => Math.round(n * 100);

export function totaisDaOs(linhas: LinhaTotal[] | null | undefined): TotaisRelatorio | null {
  if (!linhas?.length) return null;
  let s = 0;
  let p = 0;
  for (const l of linhas) {
    if ((l.tipo ?? "SERVICO") === "PRODUTO") p += centavos(numero(l.valorTotal));
    else s += centavos(numero(l.valorTotal));
  }
  return { servicos: s / 100, produtos: p / 100, total: (s + p) / 100 };
}

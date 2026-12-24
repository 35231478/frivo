/**
 * FX-21: de que contrato é cada linha da fatura que junta vários contratos do mesmo cliente. Puro (sem banco).
 * A linha não guarda o contrato. Antes só era reconhecida pelo texto "Contrato N — ...", do contrato antigo sem itens: no
 * contrato com itens (a descrição é a do item) tudo ia para a conta do primeiro e a dos outros ficava em R$ 0,00.
 * Ordem: o texto antigo; a OS (ou o material dela); o item do contrato com a mesma descrição e o mesmo valor; o item só com
 * a mesma descrição (valor combinado para a parcela, ou contrato reajustado depois). Cada item responde por uma linha só.
 */
import { descricaoDaLinha, itensDaCobranca, subtotalDoItem } from "@/lib/contratos/itens";
import { valorMensalDe } from "@/lib/financeiro/contrato-previsao";

export interface ContratoDaFatura {
  id: string; numero: string; valorMensal: unknown; servicoId?: string | null; periodicidade: string | null; intervaloMeses?: number | null; nfseReferencia?: string | null;
  itens: { servicoId: string | null; descricao: string; quantidade: unknown; valorUnitario: unknown }[];
}
export interface LinhaDaFatura { descricao: string; valorTotal: number; contratoDaOsId: string | null; deOs: boolean; deOrcamento: boolean }

const centavos = (v: number) => Math.round(v * 100);

/** O contrato de cada linha (na mesma ordem); null = de nenhum (orçamento, linha escrita à mão) */
export function contratoDasLinhas(linhas: readonly LinhaDaFatura[], contratos: readonly ContratoDaFatura[], ano: number, mes: number): (string | null)[] {
  const porNumero = new Map(contratos.map((c) => [c.numero, c.id]));
  const vagas = [...contratos].sort((a, b) => a.numero.localeCompare(b.numero)).flatMap((c) =>
    itensDaCobranca({ ...c, valorMensal: valorMensalDe({ valorMensal: c.valorMensal as number }) }).map((it) => ({
      contratoId: c.id, descricao: descricaoDaLinha(c, it.descricao, ano, mes), valor: centavos(subtotalDoItem(it)), usada: false,
    })));
  const donos = linhas.map((l) => porNumero.get(/^Contrato (.+?) — /.exec(l.descricao)?.[1] ?? "") ?? l.contratoDaOsId);
  for (const comValor of [true, false]) {
    linhas.forEach((l, i) => {
      if (donos[i] || l.deOs || l.deOrcamento) return;
      const vaga = vagas.find((v) => !v.usada && v.descricao === l.descricao && (!comValor || v.valor === centavos(l.valorTotal)));
      if (vaga) { vaga.usada = true; donos[i] = vaga.contratoId; }
    });
  }
  return donos;
}

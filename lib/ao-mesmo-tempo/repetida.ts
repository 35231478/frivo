/**
 * O mesmo lançamento chegando duas vezes (clique duplo, duas abas, duas pessoas). A trava do banco põe os pedidos em
 * fila, mas a baixa de uma PARTE, a transferência e a entrada de estoque cabem duas vezes sem furar nenhum saldo. Quem
 * chega depois com o mesmo lançamento recebe a frase com quem fez e a hora (409, `repetida: true`), e a tela pergunta
 * se é para registrar outro igual (`confirmarRepetida`). Quem lança só uma vez não vê pergunta nenhuma.
 * docs/varredura/ao-mesmo-tempo.md
 */
import { chaveDiaBR, horaBR } from "@/lib/fuso";

/** Dinheiro: o mesmo valor, na mesma data e na mesma conta, registrado há menos de um dia */
export const JANELA_DINHEIRO_MS = 24 * 60 * 60 * 1000;
/** Estoque: a mesma quantidade em seguida é comum; só o que chega quase junto é repetição */
export const JANELA_ESTOQUE_MS = 2 * 60 * 1000;

/** "por Ana Souza às 14:32" (de outro dia, com a data; sem o nome, só a hora) */
export function quemEQuando(quem: string | null | undefined, em: Date, agora: Date = new Date()): string {
  const dia = chaveDiaBR(em);
  const data = dia === chaveDiaBR(agora) ? "" : `em ${dia.slice(8, 10)}/${dia.slice(5, 7)} `;
  return `${quem ? `por ${quem} ` : ""}${data}às ${horaBR(em)}`;
}

export interface CorpoRepetida { repetida: true }
export const REPETIDA: CorpoRepetida = { repetida: true };

/** "Recebimento de R$ 300,00 já registrado por Ana Souza às 14:32." */
export const msgRepetida = (oque: string, quem: string | null | undefined, em: Date, agora?: Date) =>
  `${oque} já registrad${/^(Transferência|Entrada|Saída|Fatura|Compra|Cotação)/.test(oque) ? "a" : "o"} ${quemEQuando(quem, em, agora)}.`;

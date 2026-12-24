/**
 * Transferência entre contas (docs/fluxo-extrato/proposta.md, Parte 3): regras puras. O formulário, a rota e os
 * testes usam as MESMAS mensagens e o mesmo esquema.
 *
 * O dinheiro sai da conta de origem e entra na de destino, na mesma data. Não é receita nem despesa: não cria conta
 * a receber nem a pagar. O saldo das duas contas sai dos movimentos (lib/financeiro/movimentos), nada é guardado.
 *  - as duas contas são da empresa e diferentes; a conta nova escolhida precisa estar ativa (ao editar, a conta
 *    que já estava na transferência pode continuar, mesmo inativa);
 *  - a data vai até hoje: a transferência é dinheiro que já se mexeu (ela entra no extrato como "Transferido");
 *  - o valor é maior que zero, com centavos.
 */
import { MSG_VALOR_ALTO, VALOR_MAX } from "@/lib/valor-minimo";
import { z } from "zod";
import { diaIsoExiste } from "@/lib/datas/dia-existe";

/** A descrição que a transferência nova escreve sozinha ao escolher as contas, como no Conta Azul (até 200 caracteres) */
export const descricaoDaTransferencia = (origem?: string | null, destino?: string | null) =>
  [origem && `Origem: ${origem}`, destino && `Destino: ${destino}`].filter(Boolean).join(" / ").slice(0, 200);

export const MSG_ORIGEM = "Escolha a conta de origem.";
export const MSG_DESTINO = "Escolha a conta de destino.";
export const MSG_MESMA_CONTA = "A conta de destino precisa ser outra.";
export const MSG_DESCRICAO = "Informe a descrição.";
export const MSG_DATA = "Informe a data da transferência.";
export const MSG_DATA_FUTURA = "A data vai até hoje.";
export const MSG_VALOR = "Informe um valor maior que zero.";
export const MSG_CONTA_INATIVA = "Esta conta está inativa. Escolha uma conta ativa.";
export const MSG_CONTA_NAO_ENCONTRADA = "Conta não encontrada. Atualize a página.";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** O corpo de criar e editar */
export const transferenciaSchema = z.object({
  contaOrigemId: z.string({ required_error: MSG_ORIGEM, invalid_type_error: MSG_ORIGEM }).trim().min(1, MSG_ORIGEM),
  contaDestinoId: z.string({ required_error: MSG_DESTINO, invalid_type_error: MSG_DESTINO }).trim().min(1, MSG_DESTINO),
  descricao: z.string({ required_error: MSG_DESCRICAO, invalid_type_error: MSG_DESCRICAO }).trim().min(1, MSG_DESCRICAO).max(200, "Até 200 caracteres."),
  data: z.string({ required_error: MSG_DATA, invalid_type_error: MSG_DATA }).trim().regex(DIA, MSG_DATA).refine(diaIsoExiste, MSG_DATA), // caçada FI2-3: 31/11 não vira 01/12
  valor: z.coerce.number({ invalid_type_error: MSG_VALOR }).finite(MSG_VALOR).positive(MSG_VALOR).max(VALOR_MAX, MSG_VALOR_ALTO)
    .transform((v) => Math.round(v * 100) / 100),
}).superRefine((d, ctx) => {
  if (d.contaOrigemId && d.contaOrigemId === d.contaDestinoId) ctx.addIssue({ code: "custom", path: ["contaDestinoId"], message: MSG_MESMA_CONTA });
  if (d.valor < 0.01) ctx.addIssue({ code: "custom", path: ["valor"], message: MSG_VALOR });
});
export type TransferenciaDados = z.infer<typeof transferenciaSchema>;

/** A data passa de hoje? ("AAAA-MM-DD", dia de Brasília) */
export const dataDepoisDeHoje = (data: string, hoje: string) => data > hoje;

/**
 * As contas escolhidas valem? Cada uma tem de ser da empresa; a conta nova, ativa. `antes` são as contas da
 * transferência que está sendo editada (podem continuar, mesmo inativas). Devolve o erro de cada campo.
 */
export function errosDasContas(
  d: Pick<TransferenciaDados, "contaOrigemId" | "contaDestinoId">,
  contas: { id: string; ativo: boolean }[],
  antes: { contaOrigemId: string; contaDestinoId: string } | null = null,
): Record<string, string> {
  const erros: Record<string, string> = {};
  const porId = new Map(contas.map((c) => [c.id, c]));
  const confere = (campo: "contaOrigemId" | "contaDestinoId") => {
    const c = porId.get(d[campo]);
    if (!c) erros[campo] = MSG_CONTA_NAO_ENCONTRADA;
    else if (!c.ativo && !(antes && antes[campo] === c.id)) erros[campo] = MSG_CONTA_INATIVA;
  };
  confere("contaOrigemId");
  confere("contaDestinoId");
  return erros;
}

/** O id da transferência a partir do id da linha do extrato ("ts-" saída, "te-" entrada) */
export const transferenciaDaLinha = (idLinha: string) => (/^t[se]-/.test(idLinha) ? idLinha.slice(3) : null);

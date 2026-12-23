/** Frivo IA: a ferramenta do chat que acha um relatório pela descrição e devolve o link com o período. Não traz valor. */
import { relatoriosDoContexto } from "@/lib/ia/pedido-relatorio-server";
import { corpoPedidoRelatorio, relatoriosDoPedido } from "@/lib/ia/pedido-relatorio";
import { lista, type Ferramenta } from "@/lib/ia/base";
import type { z } from "zod";

export const FERRAMENTAS_RELATORIO: Ferramenta[] = [{
  nome: "abrir_relatorio",
  descricao: "Acha um relatório do sistema pela descrição (DRE, fluxo de caixa, contas por fornecedor, vendas, estoque) e devolve o link com o "
    + "período pedido. Use quando a pessoa pede um relatório ou quer abrir um. Em `pedido`, a frase dela com o período. Não traz os valores.",
  entrada: corpoPedidoRelatorio,
  schema: { type: "object", properties: { pedido: { type: "string", description: "A frase da pessoa, com o período" } }, required: ["pedido"], additionalProperties: false },
  exige: [],
  executar: async (i: z.infer<typeof corpoPedidoRelatorio>, ctx) => {
    const grupos = relatoriosDoContexto(ctx);
    const opcoes = relatoriosDoPedido(i.pedido, grupos, ctx.agora ?? new Date());
    if (!opcoes.length) return { encontrados: 0, relatoriosQueAPessoaAbre: grupos.flatMap((g) => g.relatorios.map((r) => r.nome)) };
    return {
      encontrados: opcoes.length, relatorios: opcoes.map((o) => ({ nome: o.nome, periodo: o.periodo ?? "o padrão do relatório" })),
      listas: [lista("Relatórios", "/financeiro/relatorios", opcoes.length, opcoes.map((o) => ({ rotulo: o.nome, detalhe: o.periodo, href: o.href })), 3, undefined, ["relatório", "relatórios"])],
    };
  },
}];

/**
 * Frivo IA, Fase 6: SUA SEMANA no chat ("como está a minha semana?", "quem está devendo?"). A ferramenta devolve os
 * mesmos cartões da tela (lib/ia/semana-server): o número e a lista de cada um e, no máximo, as duas primeiras ações
 * preparadas (o cartão de proposta da Fase 5, que só grava com o Confirmar). Permissão: a de cada cartão, conferida lá
 * dentro; a ferramenta não pede uma só porque serve vários assuntos.
 */
import { z } from "zod";
import { IDS_CARTAO, plural } from "@/lib/ia/semana";
import { suaSemana } from "@/lib/ia/semana-server";
import { lista, type Ferramenta } from "@/lib/ia/base";

const entrada = z.object({ cartoes: z.array(z.enum(IDS_CARTAO)).max(6).optional() }).strict();

export const FERRAMENTAS_SEMANA: Ferramenta[] = [
  {
    nome: "sua_semana",
    descricao:
      "Sua semana: OS do PMOC a gerar (pmoc), contratos vencendo (contratos), quem está devendo (devendo), faturamento do mês "
      + "para revisar (faturamento), técnicos com agenda vazia (agenda) e equipamento com problema repetido (repetido). Cada "
      + "cartão traz o número real, a lista e, quando a empresa deixa, a ação preparada para a pessoa confirmar na tela. "
      + "Sem `cartoes`, todos os que o perfil vê.",
    entrada,
    schema: {
      type: "object",
      properties: { cartoes: { type: "array", items: { type: "string", enum: [...IDS_CARTAO] } } },
      additionalProperties: false,
    },
    exige: [],
    executar: async (i: z.infer<typeof entrada>, ctx) => {
      const cartoes = await suaSemana(ctx, i.cartoes);
      return {
        cartoes: cartoes.map((c) => ({
          cartao: c.id, titulo: c.titulo, numero: c.erro ? null : c.numero, resumo: c.erro ? "não carregou" : plural(c.numero, c.unidade),
          ...(c.total !== undefined && { total: c.total }), ...(c.legenda && { legenda: c.legenda }),
          acao: c.acao ? c.acao.titulo : c.semAcao ?? null,
        })),
        listas: cartoes.filter((c) => !c.erro && c.numero > 0).slice(0, 4).map((c) => lista(c.titulo, c.href, c.numero, c.itens, 5, c.total, c.unidade)),
        propostas: cartoes.filter((c) => c.acao).slice(0, 2).map((c) => c.acao),
      };
    },
  },
];

import { plural } from "@/lib/texto/plural";

/**
 * O que a atividade já tem registrado e se perderia com a exclusão. Com qualquer um destes ela não é excluída: a saída é
 * cancelar (nada se apaga). Regra única: a rota de excluir, a janela "Excluir atividade" e os testes leem daqui.
 */
export interface RegistroDaAtividade {
  concluida: boolean;
  equipamentosAtendidos: number;
  /** Respostas de checklist e de formulário (do equipamento e da atividade) */
  respostas: number;
  fotos: number;
  /** Lançados no app e ainda valendo: já baixaram o estoque */
  materiais: number;
  servicosAdicionais: number;
  despesas: number;
  relatorios: number;
}

/** "2 fotos", "1 material usado"… na ordem em que a pessoa procura; vazio = pode excluir */
export function textosDoRegistro(r: RegistroDaAtividade): string[] {
  return [
    r.concluida ? "Atividade concluída" : null,
    r.equipamentosAtendidos ? plural(r.equipamentosAtendidos, "equipamento atendido", "equipamentos atendidos") : null,
    r.respostas ? plural(r.respostas, "resposta de checklist ou formulário", "respostas de checklist ou formulário") : null,
    r.fotos ? plural(r.fotos, "foto ou anexo", "fotos ou anexos") : null,
    r.materiais ? plural(r.materiais, "material usado", "materiais usados") : null,
    r.servicosAdicionais ? plural(r.servicosAdicionais, "serviço adicional", "serviços adicionais") : null,
    r.despesas ? plural(r.despesas, "despesa", "despesas") : null,
    r.relatorios ? plural(r.relatorios, "relatório", "relatórios") : null,
  ].filter((t): t is string => !!t);
}

/** A recusa da rota, para quem chama sem passar pela janela */
export const recusaDeExcluir = (textos: string[]) =>
  `A atividade tem registro e não pode ser excluída: ${textos.map((t) => t.charAt(0).toLowerCase() + t.slice(1)).join(", ")}. Cancele a atividade para tirá-la do atendimento.`;

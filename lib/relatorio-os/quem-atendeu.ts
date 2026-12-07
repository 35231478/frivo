/**
 * "QUEM ATENDEU" no relatório da atividade (anotação 07/12): a foto de perfil, o nome e a função de cada técnico
 * presente, no lugar da linha de nomes da "Execução técnica". Regras puras (página e PDF usam as mesmas).
 *
 *  - As pessoas são os executores do relatório (lib/relatorio-os/executado-por): com os presentes informados pelo app,
 *    só eles; sem isso, o responsável e a equipe da atividade.
 *  - O responsável da atividade vem primeiro e, com mais de uma pessoa, leva "responsável" junto da função.
 *  - A foto é a de perfil do cadastro do colaborador. Sem foto, as iniciais; com a seção "Foto de quem atendeu"
 *    desligada (Impressão da OS), nenhuma foto nem iniciais: só nome e função.
 */
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";

export interface PessoaQueAtendeu {
  tecnicoId: string;
  nome: string;
  /** "Técnico de campo", "Técnico de campo · responsável" */
  funcao: string | null;
  responsavel: boolean;
  /** Tem foto de perfil no cadastro (o arquivo vem pela rota de foto do link ou embutido no PDF) */
  foto: boolean;
}

/** O rótulo do bloco: o nome da equipe quando a atividade foi de uma equipe; senão, "Quem atendeu" */
export const ROTULO_QUEM_ATENDEU = "Quem atendeu";

export function quemAtendeu(executores: readonly ExecutorRelatorio[], responsavelId: string | null | undefined): PessoaQueAtendeu[] {
  const ordem = [...executores].sort((a, b) => Number(b.tecnicoId === responsavelId) - Number(a.tecnicoId === responsavelId));
  const varias = ordem.length > 1;
  return ordem.map((e) => {
    const responsavel = varias && e.tecnicoId === responsavelId;
    return {
      tecnicoId: e.tecnicoId, nome: e.nome, responsavel, foto: !!e.foto,
      funcao: [e.funcao, responsavel ? "responsável" : null].filter(Boolean).join(" · ") || null,
    };
  });
}

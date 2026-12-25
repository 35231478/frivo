/**
 * O formulário do TIPO DE OS no app: uma vez por atividade, sem equipamento. Regras puras, no aparelho (sem sinal também:
 * retrato + fila). Obrigatório ao iniciar, a atividade só começa depois das respostas: a chegada fica registrada e o
 * início vai na fila atrás da última resposta que faltava.
 */
import { faltasDosFormularios, type FaltaFormulario, type FormularioDaAtividade } from "@/lib/execucao/pendencias";
import type { ExecucaoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

type ComFormularios = Pick<ExecucaoTela, "atividade" | "formulariosAtividade">;

/** Os formulários que seguram o início (só na atividade ainda agendada) */
export const faltamParaIniciar = (x: ComFormularios): FaltaFormulario[] =>
  x.atividade.status === "AGENDADA" ? faltasDosFormularios(x.formulariosAtividade, "iniciar") : [];

/** Os que seguram o "Encerrar sem concluir" */
export const faltamParaImpedir = (x: ComFormularios): FaltaFormulario[] => faltasDosFormularios(x.formulariosAtividade, "impedir");

/** "Obrigatório ao iniciar e ao concluir"; null = nenhum momento o exige */
export function textoObrigatorio(f: Pick<FormularioDaAtividade, "obrigatorioIniciar" | "obrigatorioConcluir" | "obrigatorioImpedir">): string | null {
  const quando = [f.obrigatorioIniciar && "ao iniciar", f.obrigatorioConcluir && "ao concluir", f.obrigatorioImpedir && "ao encerrar sem concluir"].filter((t): t is string => !!t);
  if (!quando.length) return null;
  return `Obrigatório ${quando.length > 1 ? `${quando.slice(0, -1).join(", ")} e ${quando.at(-1)}` : quando[0]}`;
}

/** "1 resposta obrigatória" / "3 respostas obrigatórias" */
export const textoRespostasQueFaltam = (n: number) => (n === 1 ? "Falta 1 resposta obrigatória" : `Faltam ${n} respostas obrigatórias`);

/** As respostas gravadas neste toque, já na tela, para saber se o início pode ir */
export function comRespostas<T extends ComFormularios>(x: T, ops: readonly NovaOperacao[]): T {
  let formulariosAtividade = x.formulariosAtividade;
  for (const o of ops) {
    if (o.tipo !== "formularioAtividade") continue;
    const { formularioId, campoId, resposta, arquivoUrl } = o.dados;
    formulariosAtividade = formulariosAtividade?.map((f) => {
      if (f.id !== formularioId) return f;
      const atual = f.respostas[campoId] ?? { resposta: null, arquivoUrl: null };
      return { ...f, respostas: { ...f.respostas, [campoId]: { resposta: resposta !== undefined ? resposta : atual.resposta, arquivoUrl: arquivoUrl !== undefined ? arquivoUrl : atual.arquivoUrl } } };
    });
  }
  return formulariosAtividade === x.formulariosAtividade ? x : { ...x, formulariosAtividade };
}

export const TITULO_FORMULARIOS = "Formulários";
export const ROTULO_RESPONDER_FORMULARIO = "Responder formulário";
export const MSG_FORMULARIO_PARA_INICIAR = "Para começar, responda o formulário.";

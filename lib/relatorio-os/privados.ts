/**
 * OS igual ao Field (parte 6): o formulário marcado como PRIVADO na aba Formulários (parte 3, os_formulario_estado)
 * não sai na versão do cliente do relatório. A versão interna mostra tudo, como sempre. Regra pura.
 *  - fat:<atividade>:<formulário>: as respostas do formulário da atividade;
 *  - feq:<atividade>:<equipamento>:<formulário>: as do formulário do equipamento;
 *  - chk:<atividade>:<equipamento>: o checklist do equipamento (e as fotos ligadas a um item dele).
 */
import { chaveChecklist, chaveFormularioAtividade, chaveFormularioEquipamento } from "@/lib/os/ficha/formularios-field";

type ComRespostas = {
  id: string;
  respostas: { formularioId?: string | null }[];
  respostasEquipamento?: { formularioId?: string | null; equipamentoId: string }[];
  checklistRespostas?: { equipamentoId: string }[];
  fotosAtendimento?: { equipamentoId: string; item?: unknown }[];
};

export function semFormulariosPrivados<A extends ComRespostas, O extends { atividades: A[] }>(os: O, privadas: ReadonlySet<string>): O {
  if (!privadas.size) return os;
  return {
    ...os,
    atividades: os.atividades.map((a) => ({
      ...a,
      respostas: a.respostas.filter((r) => !r.formularioId || !privadas.has(chaveFormularioAtividade(a.id, r.formularioId))),
      ...(a.respostasEquipamento && { respostasEquipamento: a.respostasEquipamento.filter((r) => !r.formularioId || !privadas.has(chaveFormularioEquipamento(a.id, r.equipamentoId, r.formularioId))) }),
      ...(a.checklistRespostas && { checklistRespostas: a.checklistRespostas.filter((c) => !privadas.has(chaveChecklist(a.id, c.equipamentoId))) }),
      ...(a.fotosAtendimento && { fotosAtendimento: a.fotosAtendimento.filter((f) => !f.item || !privadas.has(chaveChecklist(a.id, f.equipamentoId))) }),
    })),
  };
}

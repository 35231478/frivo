/**
 * G3 (teste de campo de 18/12, OS-4479): o resumo da OS que sai no relatório. O cliente nunca vê um resumo da IA feito
 * ANTES da conclusão (ele diria "nenhuma atividade foi executada" com a OS concluída logo abaixo).
 *  - escrito à mão no escritório: vale sempre (é a escolha de quem revisou);
 *  - da IA, feito depois da conclusão: vale;
 *  - da IA, feito antes da conclusão (ou sem data): sai o resumo do técnico, o que ele escreveu ao concluir;
 *  - OS ainda não concluída: o resumo como está.
 * A conclusão e a abertura do link pelo cliente tentam refazer antes (lib/ia/resumo-os › atualizarResumoDaOs); esta
 * regra é a rede de segurança quando a IA não respondeu a tempo.
 */
export interface OsComResumo {
  status: string;
  dataConclusao: Date | null;
  resumo: string | null;
  resumoEm: Date | null;
  resumoEditado: boolean;
}

export function resumoParaRelatorio(os: OsComResumo, resumoDoTecnico: string | null): string | null {
  const resumo = os.resumo?.trim() || null;
  if (os.status !== "CONCLUIDA") return resumo;
  if (resumo && os.resumoEditado) return resumo;
  const feitoDepois = !!resumo && !!os.resumoEm && (!os.dataConclusao || os.resumoEm.getTime() >= os.dataConclusao.getTime());
  return feitoDepois ? resumo : resumoDoTecnico;
}

/** O resumo do técnico: o que ele escreveu ao Concluir, de cada atividade concluída, na ordem (vazio = null) */
export function resumoDoTecnico(atividades: { status: string; resumo?: string | null }[]): string | null {
  const textos = atividades.filter((a) => a.status === "CONCLUIDA").map((a) => (a.resumo ?? "").trim()).filter(Boolean);
  return textos.length ? textos.join("\n\n") : null;
}

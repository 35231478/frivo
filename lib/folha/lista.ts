import { chaveNome } from "@/lib/empresa/padroes";

/**
 * A lista "Por colaborador" do Custo de pessoal (anotação do dono, 30/11): a busca e a numeração.
 * A busca é por nome, função ou equipe, sem diferença de acento e maiúscula (a mesma chave de nome da casa).
 * Os totais e os números da linha (1, 2, 3…) são da lista FILTRADA; o total da empresa continua nos indicadores.
 */
export function filtrarFolha<T extends { nome: string; funcao: string; equipe: string | null }>(linhas: T[], q: string | null | undefined): T[] {
  const termo = chaveNome(q ?? "");
  if (!termo) return linhas;
  const partes = termo.split(" ");
  return linhas.filter((l) => {
    const alvo = chaveNome(`${l.nome} ${l.funcao} ${l.equipe ?? ""}`);
    return partes.every((p) => alvo.includes(p));
  });
}

/** "12 colaboradores" ou, com a busca, "3 de 12 colaboradores" */
export function contagemColaboradores(mostrando: number, total: number) {
  const nome = total === 1 ? "colaborador" : "colaboradores";
  return mostrando === total ? `${total} ${nome}` : `${mostrando} de ${total} ${nome}`;
}

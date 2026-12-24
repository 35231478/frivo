/**
 * RELATÓRIOS DO OPERACIONAL: tipos de OS com o mesmo nome aparecem como um só.
 *
 * O cadastro aceita dois tipos com o mesmo nome (um antigo e um novo). No relatório eles seriam duas linhas iguais,
 * cada uma com uma parte da conta. Aqui os dois viram uma chave só, com os ids juntos: a linha soma os dois, a lista e
 * o filtro abrem os dois. Sem acento, caixa nem espaço sobrando, como a busca. A leitura do cadastro fica em
 * ./tipos-mesmo-nome-server.
 */
import { semAcento } from "@/lib/listagem";

const ENTRE_IDS = "~";
/** O endereço corta o filtro em 64 caracteres: só junta no filtro o que cabe inteiro */
const MAX_NO_FILTRO = 64;

/** Os ids da chave (um só, quando o nome não se repete) */
export const idsDoTipo = (chave: string): string[] => chave.split(ENTRE_IDS).filter(Boolean);

const nomeIgual = (nome: string) => semAcento(nome).replace(/\s+/g, " ");

export interface Tipo { id: string; nome: string }

/** Os tipos, um por nome, com a chave no lugar do id. `cabe`: o limite da chave; o que passa fica à parte */
export function juntarMesmoNome(tipos: readonly Tipo[], cabe = Infinity): Tipo[] {
  const juntos: Tipo[] = [];
  const doNome = new Map<string, Tipo>();
  for (const t of [...tipos].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id))) {
    const ja = doNome.get(nomeIgual(t.nome));
    if (ja && ja.id.length + ENTRE_IDS.length + t.id.length <= cabe) { ja.id += ENTRE_IDS + t.id; continue; }
    const novo = { id: t.id, nome: t.nome };
    juntos.push(novo); doNome.set(nomeIgual(t.nome), novo);
  }
  return juntos;
}

export const juntarNoFiltro = (tipos: readonly Tipo[]) => juntarMesmoNome(tipos, MAX_NO_FILTRO);

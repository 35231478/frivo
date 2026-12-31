/**
 * De quem é o contracheque. Primeiro o código já aprendido; na primeira vez, o nome: sem acento, sem "de" e "dos", e com
 * as grafias que o contador troca (SOUSA e SOUZA, LUIZ e LUIS). Nome parecido não basta: a tela pergunta, com o
 * parecido em primeiro na lista.
 */
import { chaveTexto } from "@/lib/folha/contracheque/rubricas";

export interface Candidato { id: string; nome: string }
export interface CodigoAprendido { codigo: string; nome: string; colaboradorId: string }
export type Casamento = { colaboradorId: string; por: "CODIGO" | "NOME" } | { colaboradorId: null; parecidos: string[] };

const LIGACAO = new Set(["de", "da", "do", "das", "dos", "e", "d"]);
/** A palavra pelo som: Souza = Sousa, Luiz = Luis, Thiago = Tiago, Vitor = Victor, Phelipe = Felipe, Matheus = Mateus */
const som = (p: string) => p
  .replace(/ph/g, "f").replace(/ck/g, "k").replace(/ct/g, "t").replace(/([^cnls]|^)h/g, "$1").replace(/z/g, "s").replace(/ç/g, "s").replace(/c(?=[ei])/g, "s").replace(/y/g, "i").replace(/w/g, "v")
  .replace(/k/g, "c").replace(/(.)\1+/g, "$1");
export const palavrasDoNome = (nome: string) => chaveTexto(nome).split(/[^a-z]+/).filter((p) => p && !LIGACAO.has(p)).map(som);
const chave = (nome: string) => palavrasDoNome(nome).join(" ");

/** O primeiro nome igual e outra palavra em comum; ou o nome cortado no fim pela largura do papel */
function parecido(a: string[], b: string[]): number {
  if (!a.length || !b.length || a[0] !== b[0]) return 0;
  const comuns = a.slice(1).filter((p) => b.slice(1).includes(p)).length;
  const cortado = b.join(" ").startsWith(a.join(" "));
  return comuns + (cortado ? 1 : 0);
}

export function casarContracheque(c: { codigo: string; nome: string }, candidatos: readonly Candidato[], codigos: readonly CodigoAprendido[]): Casamento {
  const meu = palavrasDoNome(c.nome), minha = meu.join(" ");
  const parecidos = candidatos.map((p) => ({ id: p.id, n: parecido(meu, palavrasDoNome(p.nome)) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.id);
  const aprendido = codigos.find((x) => x.codigo === c.codigo);
  if (aprendido) {
    const pessoa = candidatos.find((p) => p.id === aprendido.colaboradorId);
    // O mesmo código com outro nome (o contador reaproveitou o número): a tela pergunta
    if (pessoa && (chave(aprendido.nome) === minha || chave(pessoa.nome) === minha)) return { colaboradorId: pessoa.id, por: "CODIGO" };
    if (pessoa) return { colaboradorId: null, parecidos };
  }
  const iguais = candidatos.filter((p) => chave(p.nome) === minha);
  if (minha && iguais.length === 1) return { colaboradorId: iguais[0].id, por: "NOME" };
  return { colaboradorId: null, parecidos: [...new Set([...iguais.map((p) => p.id), ...parecidos])] };
}

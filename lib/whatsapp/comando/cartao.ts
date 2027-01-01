/**
 * COMANDO PELO WHATSAPP: onde cada cartão confirma e o texto que vai para a conversa. Puro.
 *
 * Na conversa só confirma o trabalho: abrir OS, concluir a OS com o material usado e orçamento em rascunho, com todos os
 * preços. Dinheiro, boleto, nota e qualquer coisa que chegue ao cliente confirmam dentro do Frivo, pelo link. A rota de
 * ações confere a mesma regra (./na-conversa-server): nem o botão nem a palavra "Confirmar" passam por cima dela.
 */
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import { faltaNoPasso, montarEdicao, TITULO_PASSO, travadoPor, valorDaFatura, valorDoMaterial, type EdicaoFechar, type FormularioFechar, type PassoDoFechamento, type PassoFechar } from "@/lib/ia/fechar-os";
import { faltasDoCartao, semPreco, type FormularioOrcar } from "@/lib/ia/orcar";
import type { PropostaIA } from "@/lib/ia/proposta";
import { rotuloParcelamento } from "@/lib/financeiro/parcelas";
import { formatarMoeda } from "@/lib/utils";
import { CORPO_MAX, faltasDaOs, resumoDoCartao } from "./regras";

/** Os passos do fechamento que não mexem com dinheiro nem com o cliente */
const PASSOS_NA_CONVERSA: readonly PassoFechar[] = ["materiais", "concluir"];

/**
 * O conteúdo selado pode ser confirmado na conversa? `passos`: os que o Confirmar mandaria. O que não está aqui não pode:
 * ação nova nasce só por link.
 */
export function confirmaNaConversa(c: Pick<ConteudoProposta, "tipo" | "dados" | "volta">, passos: readonly PassoFechar[] = []): boolean {
  if (c.volta) return false;
  if (c.tipo === "criar_os") return true;
  if (c.tipo === "fechar_os") return passos.length > 0 && passos.every((p) => PASSOS_NA_CONVERSA.includes(p)) && !(passos.includes("concluir") && c.dados.relatorioAutomatico !== false);
  return c.tipo === "novo_orcamento" && !!c.dados.edicao;
}

/** botoes: confirma na conversa; link: confirma no Frivo; texto: falta algo, e a pessoa completa com outra mensagem */
export type ComoResponder = "botoes" | "link" | "texto";
export interface CartaoNaConversa { como: ComoResponder; texto: string; /** Fechar a OS: as escolhas que o Confirmar da conversa manda */ fechamento?: EdicaoFechar }

export const FIM_DO_LINK = "Conferir e confirmar no Frivo. O link vale 30 minutos.";

/** O corpo cabe no limite da Meta sem perder o fim, que diz o que fazer */
function corpo(linhas: string[], fim?: string): string {
  const texto = linhas.join("\n"), sobra = CORPO_MAX - (fim ? fim.length + 2 : 0);
  return [texto.length > sobra ? `${texto.slice(0, sobra - 1)}…` : texto, ...(fim ? ["", fim] : [])].join("\n");
}

const dia = (v: string) => v.split("-").reverse().join("/");
const numero = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

function linhasDoPasso(f: FormularioFechar, p: PassoDoFechamento): string[] {
  const titulo = `• ${TITULO_PASSO[p.passo]}`;
  if (p.situacao === "feito") return [`${titulo}: já feito`];
  // O que dá para fazer e ninguém pediu fica para a página
  if (!p.marcado) { const antes = travadoPor(f, p.passo), motivo = p.falta[0] ?? (antes && `depende de "${TITULO_PASSO[antes.passo]}".`); return motivo ? [`${titulo}: ${motivo}`] : []; }
  if (p.passo === "materiais") {
    return [titulo, ...f.materiais.map((m) => `  ${m.nome}: ${m.quantidade === null ? "sem quantidade" : `${numero(m.quantidade)} ${m.unidade}`}${m.valorUnitario && m.quantidade ? `, ${formatarMoeda(valorDoMaterial(m))}` : ""}`)];
  }
  if (p.passo === "faturar") {
    const valor = valorDaFatura(f);
    const condicao = [...(valor === null ? [] : [formatarMoeda(valor)]), rotuloParcelamento(f.parcelas > 1 ? f.parcelas : "AVISTA").toLowerCase(), ...(f.vencimento ? [`vence ${dia(f.vencimento)}`] : [])];
    return [`${titulo}: ${condicao.join(", ")}`, ...(p.avisos ?? []).map((a) => `  ${a}`)];
  }
  if (p.passo === "relatorio") return [`${titulo}: ${f.contatos.filter((c) => c.marcado).map((c) => c.nome).join(", ") || "sem contato marcado"}`];
  return [titulo, ...p.linhas.map((l) => `  ${l}`), ...(p.avisos ?? []).map((a) => `  ${a}`)];
}

function doFechamento(p: PropostaIA, f: FormularioFechar, naConversa: (passos: PassoFechar[]) => boolean, hoje: string): CartaoNaConversa {
  const marcados = f.passos.filter((x) => x.marcado);
  const linhas = [
    `*${p.titulo}*`, ...(f.os.cliente ? [`Cliente: ${f.os.cliente}`] : []), ...(f.os.local ? [`Local: ${f.os.local}`] : []), ...(f.os.descricao ? [`Descrição: ${f.os.descricao}`] : []), "",
    ...f.passos.flatMap((x) => linhasDoPasso(f, x)),
  ];
  if (!marcados.length) return { como: "texto", texto: corpo(linhas, "Nenhum passo pode sair agora. Nada foi gravado.") };
  if (!naConversa(marcados.map((x) => x.passo))) return { como: "link", texto: corpo(linhas, FIM_DO_LINK) };
  const fechamento = montarEdicao(f, hoje);
  return fechamento ? { como: "botoes", texto: corpo(linhas), fechamento } : { como: "texto", texto: corpo(linhas, marcados.flatMap((x) => faltaNoPasso(f, x, hoje)).join(" ")) };
}

function doOrcamento(p: PropostaIA, f: FormularioOrcar, naConversa: boolean): CartaoNaConversa {
  const escolher = f.locais.length > 1 && !f.unidadeId;
  const faltas = [
    ...f.itens.filter(semPreco).map((i) => `Falta o preço de ${i.nome}.`), ...(escolher ? ["Falta escolher o local."] : []),
  ];
  const linhas = [`*${p.titulo}*`, ...p.linhas, "", ...p.avisos.filter((a) => !a.startsWith("Sem local:"))];
  if (naConversa && !faltas.length && !faltasDoCartao(f)) return { como: "botoes", texto: corpo(linhas) };
  return { como: "link", texto: corpo(linhas, [...faltas.slice(0, 3), FIM_DO_LINK].join(" ")) };
}

/** O cartão do chat como vai para a conversa (null: por aqui não se pede esta ação) */
export function cartaoNaConversa(p: PropostaIA, naConversa: (passos?: PassoFechar[]) => boolean, hoje: string): CartaoNaConversa | null {
  if (p.tipo === "criar_os" && p.formulario) {
    const faltas = faltasDaOs(p.formulario);
    return { como: faltas.length ? "texto" : "botoes", texto: resumoDoCartao(p, faltas) };
  }
  if (p.tipo === "fechar_os" && p.fechamento) return doFechamento(p, p.fechamento, naConversa, hoje);
  if (p.tipo === "novo_orcamento" && p.orcar) return doOrcamento(p, p.orcar, naConversa());
  return null;
}

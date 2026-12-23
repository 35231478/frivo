/**
 * Regras puras da lista de clientes (sem banco; servem à página e aos testes).
 */
import { formatarTelefone } from "@/lib/utils";
import { celularValido } from "@/lib/admissao/admissao";
import { linkTelefone, linkWhatsapp } from "@/lib/tecnico/topo-os";

export interface ContatoParaLista { nome?: string | null; telefone?: string | null; whatsapp?: string | null }
export interface TelefoneDaLista { texto: string; href: string; whatsapp: boolean; contato: string | null }

/**
 * O telefone que a lista mostra e o que o toque abre. Vem do contato principal (o WhatsApp dele antes do
 * telefone); sem contato com número, do telefone gravado no próprio cliente (cadastros antigos e importados).
 * Abre o WhatsApp quando o número é o WhatsApp do contato ou um celular; senão, a ligação. Sem número: nada.
 */
export function telefoneDaLista(
  contato: ContatoParaLista | null | undefined,
  cliente: { telefone?: string | null; celular?: string | null },
): TelefoneDaLista | null {
  const doContato = (contato?.whatsapp ?? "").trim() || (contato?.telefone ?? "").trim();
  const numero = doContato || (cliente.celular ?? "").trim() || (cliente.telefone ?? "").trim();
  if (!numero) return null;
  const ehWhatsapp = (!!doContato && numero === (contato?.whatsapp ?? "").trim()) || celularValido(numero);
  const href = ehWhatsapp ? linkWhatsapp(numero) : linkTelefone(numero);
  if (!href) return null;
  const digitos = numero.replace(/\D/g, "");
  const texto = digitos.length === 10 || digitos.length === 11 ? formatarTelefone(digitos) : numero;
  return { texto, href, whatsapp: ehWhatsapp, contato: doContato ? (contato?.nome ?? "").trim() || null : null };
}

/** As colunas em que clientes e fornecedores entram na MESMA ordem, pelo valor que aparece na linha */
const COLUNAS_DA_ORDEM_UNICA = ["documento", "email", "telefone", "situacao"] as const;
export type ColunaDaOrdemUnica = (typeof COLUNAS_DA_ORDEM_UNICA)[number];
export const ehColunaDaOrdemUnica = (c: string | null | undefined): c is ColunaDaOrdemUnica => (COLUNAS_DA_ORDEM_UNICA as readonly string[]).includes(c ?? "");

export interface CadastroParaOrdem { documento?: string | null; email?: string | null; telefone?: string | null; ativo: boolean }

/**
 * A ordem por CPF/CNPJ, E-mail, Telefone ou Situação (Ativo antes de Inativo, como o texto). Sem o valor, a linha fica no
 * fim nos dois sentidos. A lista chega na ordem do nome, que vale no empate.
 */
export function ordenarPorColuna<T extends CadastroParaOrdem>(linhas: readonly T[], coluna: ColunaDaOrdemUnica, dir: "asc" | "desc"): T[] {
  const valor = (l: T) => (coluna === "situacao" ? (l.ativo ? "Ativo" : "Inativo")
    : coluna === "email" ? (l.email ?? "").trim().toLowerCase() : (l[coluna] ?? "").replace(/\D/g, "") || (l[coluna] ?? "").trim());
  const sinal = dir === "desc" ? -1 : 1;
  return linhas.map((l) => ({ l, v: valor(l) })).sort((a, b) => {
    if (!a.v || !b.v) return a.v ? -1 : b.v ? 1 : 0;
    return a.v === b.v ? 0 : a.v < b.v ? -sinal : sinal;
  }).map((x) => x.l);
}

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

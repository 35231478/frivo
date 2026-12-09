/**
 * COL-13 (proposta 5.7, aprovada em 07/12): o colaborador tem um telefone só e a chave "É WhatsApp". Pura.
 *
 * As colunas `celular` e `whatsapp` continuam no banco, sem UPDATE:
 *  - a chave ligada grava o WhatsApp igual ao telefone; desligada, tira só o WhatsApp que era o próprio telefone;
 *  - um número antigo diferente do telefone (celular ou WhatsApp de antes) não é apagado: fica guardado e a ficha o mostra;
 *  - o formulário nunca manda o `celular` (a rota mantém o que está no banco).
 */
import { formatarTelefone } from "@/lib/utils";
import { soDigitos, telefoneParaWhatsapp } from "@/lib/whatsapp/telefone";

/** O mesmo número, com ou sem máscara e com ou sem o 55 do Brasil */
export function mesmoNumero(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = telefoneParaWhatsapp(a) ?? soDigitos(a);
  const nb = telefoneParaWhatsapp(b) ?? soDigitos(b);
  return !!na && na === nb;
}

export interface TelefonesGuardados { telefone?: string | null; celular?: string | null; whatsapp?: string | null }

/** A chave ao abrir: colaborador novo começa ligada (o telefone de campo costuma ser o WhatsApp); o salvo, se o WhatsApp é o telefone */
export function ehWhatsappInicial(t: TelefonesGuardados | null | undefined): boolean {
  if (!t) return true;
  return mesmoNumero(t.whatsapp, t.telefone);
}

/** Os números antigos que ficam guardados e não são o telefone (para a ficha mostrar, não para editar) */
export function numerosAntigos(telefone: string | null | undefined, guardados: TelefonesGuardados | null | undefined, ehWhatsapp: boolean): { rotulo: string; valor: string }[] {
  if (!guardados) return [];
  const lista: { rotulo: string; valor: string }[] = [];
  const cel = (guardados.celular ?? "").trim();
  if (cel && !mesmoNumero(cel, telefone)) lista.push({ rotulo: "Celular", valor: formatarTelefone(cel) });
  const wa = (guardados.whatsapp ?? "").trim();
  // Com a chave ligada, o WhatsApp passa a ser o telefone: o antigo deixa de valer
  if (!ehWhatsapp && wa && !mesmoNumero(wa, guardados.telefone) && !mesmoNumero(wa, telefone)) lista.push({ rotulo: "WhatsApp", valor: formatarTelefone(wa) });
  return lista;
}

/**
 * O que vai para a rota no lugar de `celular` e `whatsapp`: nunca o celular; o WhatsApp igual ao telefone (chave ligada),
 * vazio quando o guardado era o próprio telefone (chave desligada), ou nada (fica o número antigo diferente).
 */
export function telefonesParaGravar(telefone: string, ehWhatsapp: boolean, guardados: TelefonesGuardados | null | undefined): { whatsapp?: string } {
  if (ehWhatsapp) return { whatsapp: telefone };
  const wa = (guardados?.whatsapp ?? "").trim();
  if (!wa) return {};
  if (mesmoNumero(wa, guardados?.telefone) || mesmoNumero(wa, telefone)) return { whatsapp: "" };
  return {};
}

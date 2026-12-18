/**
 * SEG-12, parte 2: o link público (orçamento, medição, relatório da OS, pedido de compra, aceite) vale 180 DIAS desde
 * o ÚLTIMO ENVIO, e cada novo envio renova. Antes, o link valia para sempre: meses depois ainda abria com CPF ou CNPJ,
 * endereço e valores. Sem imports: a regra pura (o servidor, em validade-server, acha o último envio de cada tipo).
 *
 * Quem está LOGADO não depende do link: a pessoa do sistema (da empresa do documento) e o contato do portal (do cliente
 * do documento) sempre abrem — o portal e as telas internas usam os mesmos links.
 */
export const VALIDADE_LINK_DIAS = 180;
const DIA_MS = 24 * 60 * 60 * 1000;

export const MSG_LINK_VENCIDO = "Este link venceu. Peça um novo envio à empresa.";

/** O último envio passou de 180 dias? Sem data nenhuma (não deveria acontecer: há sempre a criação) = não vence. */
export function linkVencido(datas: readonly (Date | null | undefined)[], agora: Date = new Date()): boolean {
  const ultimo = ultimaData(datas);
  return !!ultimo && agora.getTime() - ultimo.getTime() > VALIDADE_LINK_DIAS * DIA_MS;
}

/** A mais recente das datas (as vazias não contam) */
export function ultimaData(datas: readonly (Date | null | undefined)[]): Date | null {
  let maior: Date | null = null;
  for (const d of datas) if (d instanceof Date && !Number.isNaN(d.getTime()) && (!maior || d > maior)) maior = d;
  return maior;
}

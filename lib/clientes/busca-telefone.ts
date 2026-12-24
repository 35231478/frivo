/**
 * ACHAR O CLIENTE PELO TELEFONE (24/12): quem atende a ligação tem o número na tela antes do nome. Regra pura do que a
 * pessoa digita; a consulta está em busca-telefone-server.
 *  - com ou sem máscara, com o DDD, o 0 ou o +55 na frente, com ou sem o 9 do celular;
 *  - 4 ou 5 dígitos valem como o FINAL do número ("1044"); a partir de 6, qualquer trecho;
 *  - com o DDD digitado, o cadastro que ficou sem DDD continua valendo; o mesmo número de outro DDD não entra;
 *  - texto com letra, ponto ou barra não é telefone (nome, CNPJ com máscara).
 */
import { soDigitos } from "@/lib/whatsapp/telefone";

export interface TelefoneBuscado {
  /** As formas do número, só com dígitos */
  formas: string[];
  /** O número sem o DDD digitado: só combina com o cadastro que não tem DDD */
  semDdd: string[];
  /** Poucos dígitos: só o final do número */
  final: boolean;
}

export function telefoneBuscado(texto: string | null | undefined): TelefoneBuscado | null {
  const t = (texto ?? "").trim();
  if (!t || /[^\d\s()+-]/.test(t)) return null;
  let d = soDigitos(t);
  // O 0 de discagem só vem antes do DDD, no número completo
  if (d.length >= 11) d = d.replace(/^0+/, "");
  if ((t.startsWith("+") || d.length >= 12) && d.startsWith("55")) d = d.slice(2);
  if (d.length < 4 || d.length > 11) return null;
  const formas = new Set([d]);
  // O 9 da frente do celular: cadastro antigo sem ele, ou a pessoa que o esqueceu
  if (d.length === 11 && d[2] === "9") formas.add(d.slice(0, 2) + d.slice(3));
  if (d.length === 10) formas.add(`${d.slice(0, 2)}9${d.slice(2)}`);
  if (d.length === 9 && d[0] === "9") formas.add(d.slice(1));
  return { formas: [...formas], semDdd: d.length >= 10 ? [...formas].map((f) => f.slice(2)) : [], final: d.length < 6 };
}

/** O número gravado combina com o que foi digitado? A mesma conta da consulta */
export const combinaTelefone = (gravado: string | null | undefined, b: TelefoneBuscado) => {
  const g = soDigitos(gravado);
  return b.semDdd.includes(g) || b.formas.some((f) => (b.final ? g.endsWith(f) : g.includes(f)));
};

interface ComTelefones {
  telefone?: string | null; celular?: string | null; whatsappFaturamento?: string | null;
  contatosCliente?: { nome: string; telefone?: string | null; whatsapp?: string | null }[];
  unidades?: { nome: string; telefone?: string | null }[];
}
/** "Sandra · (62) 90000-1044": o número que combinou e de quem ele é, para a pessoa reconhecer o cliente na sugestão */
export function telefoneAchado(c: ComTelefones, b: TelefoneBuscado): string | null {
  const proprio = [c.celular, c.telefone, c.whatsappFaturamento].find((n) => combinaTelefone(n, b));
  if (proprio) return proprio;
  const donos = [...(c.contatosCliente ?? []).flatMap((k) => [[k.nome, k.whatsapp], [k.nome, k.telefone]]), ...(c.unidades ?? []).map((u) => [u.nome, u.telefone])];
  const achado = donos.find(([, n]) => combinaTelefone(n, b));
  return achado ? `${achado[0]} · ${achado[1]}` : null;
}

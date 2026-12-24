/** Frivo IA: a obra pelo que a pessoa disse (o número, o título ou o cliente), sem acento e na empresa da sessão. */
import { prisma } from "@/lib/prisma";
import { semAcento } from "@/lib/ia/entender";
import { nomeCli } from "@/lib/ia/base";
import { chaveDiaBR } from "@/lib/fuso";

const MAX_OBRAS = 2000;
const VAZIAS = new Set(["a", "o", "as", "os", "da", "do", "das", "dos", "de", "em", "no", "na", "obra", "projeto"]);
const palavras = (s: string) => semAcento(s.toLowerCase()).split(/[^a-z0-9]+/).filter((p) => p && !VAZIAS.has(p));

export interface ObraAchada { id: string; numero: string; titulo: string; cliente: string; valorFechado: number | null; planoRecebimento: string | null; /** O dia do cadastro (AAAA-MM-DD) */ desde: string }

export async function acharObrasIA(termo: string, empresaId: string): Promise<ObraAchada[]> {
  const pedidas = palavras(termo);
  if (!pedidas.length) return [];
  const obras = (await prisma.projeto.findMany({
    where: { empresaId, ativo: true }, orderBy: { criadoEm: "desc" }, take: MAX_OBRAS,
    select: { id: true, numero: true, titulo: true, valorFechado: true, planoRecebimento: true, dataInicio: true, criadoEm: true, cliente: { select: { nome: true, nomeFantasia: true } } },
  })).map((o) => {
    const cadastro = chaveDiaBR(o.criadoEm), inicio = o.dataInicio?.toISOString().slice(0, 10);
    return {
      id: o.id, numero: o.numero, titulo: o.titulo, cliente: nomeCli(o.cliente)!, valorFechado: o.valorFechado === null ? null : Number(o.valorFechado),
      planoRecebimento: o.planoRecebimento, desde: inicio && inicio < cadastro ? inicio : cadastro, nomes: `${o.titulo} ${o.cliente.nome} ${o.cliente.nomeFantasia ?? ""}`,
    };
  });
  const semNomes = ({ nomes: _n, ...o }: (typeof obras)[number]): ObraAchada => o;
  // O número escrito de qualquer jeito: "OBR-12", "obr 12" ou "12"
  const numero = palavras(termo).join("");
  const peloNumero = obras.filter((o) => { const n = palavras(o.numero).join(""); return n === numero || (/^\d+$/.test(numero) && n.replace(/\D/g, "").replace(/^0+/, "") === numero.replace(/^0+/, "")); });
  if (peloNumero.length) return peloNumero.map(semNomes);
  return obras.filter((o) => { const tem = new Set(palavras(o.nomes)); return pedidas.every((p) => [...tem].some((x) => x === p || (p.length >= 4 && x.startsWith(p)))); }).map(semNomes);
}

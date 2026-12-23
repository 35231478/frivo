/**
 * Frivo IA: achar o equipamento pelo jeito que a pessoa fala ("split da UTI do hospital", "o casete do salão do Sabor
 * da Terra"), pelo número de série ou pelo patrimônio. Cada palavra dita tem de estar no nome, no lugar ou no cliente,
 * com erro de digitação ou de som. Sempre na empresa da sessão; entre parecidos, devolve todos.
 */
import { prisma } from "@/lib/prisma";
import { falaNoNome } from "@/lib/ia/achar-conta-server";
import { nomeCli } from "@/lib/ia/base";
import { normalizarFala, palavrasDaFala } from "@/lib/ia/entender";

/** Quantos equipamentos a busca tolerante olha (os mexidos por último) */
const MAX_EQUIPAMENTOS = 5000;

const SELECT = {
  id: true, numeroSerie: true, patrimonio: true, marca: true, modelo: true, nome: true, setor: true, localizacao: true,
  unidade: { select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
} as const;

export async function acharEquipamentosIA(termo: string, empresaId: string) {
  const c = { contains: termo.trim(), mode: "insensitive" as const };
  const diretos = await prisma.equipamento.findMany({
    where: { empresaId, OR: [{ numeroSerie: c }, { patrimonio: c }, { marca: c }, { modelo: c }, { nome: c }] },
    orderBy: { atualizadoEm: "desc" }, take: 200, select: SELECT,
  });
  if (diretos.length) return diretos;
  const todos = await prisma.equipamento.findMany({ where: { empresaId }, take: MAX_EQUIPAMENTOS, orderBy: { atualizadoEm: "desc" }, select: SELECT });
  const textoDe = (e: (typeof todos)[number]) =>
    [e.numeroSerie, e.patrimonio, e.marca, e.modelo, e.nome, e.setor, e.localizacao, e.unidade?.nome, e.unidade?.cliente?.nome, e.unidade?.cliente?.nomeFantasia].filter(Boolean).join(" ");
  const palavras = palavrasDaFala(normalizarFala(termo)).filter((p) => p.length >= 2);
  const exatos = palavras.length ? todos.filter((e) => { const x = ` ${normalizarFala(textoDe(e))} `; return palavras.every((p) => x.includes(` ${p}`)); }) : [];
  return exatos.length ? exatos : todos.filter((e) => falaNoNome(termo, textoDe(e)));
}
export type EquipamentoAchado = Awaited<ReturnType<typeof acharEquipamentosIA>>[number];

/** "Split UTI (LG Dual Inverter 24000)" */
export const rotuloEquipamento = (e: Pick<EquipamentoAchado, "nome" | "marca" | "modelo">) => {
  const modelo = [e.marca, e.modelo].filter(Boolean).join(" ");
  return e.nome?.trim() ? (modelo ? `${e.nome.trim()} (${modelo})` : e.nome.trim()) : modelo || "Equipamento";
};
export const lugarDoEquipamento = (e: EquipamentoAchado) => [nomeCli(e.unidade?.cliente), e.unidade?.nome, e.setor].filter(Boolean).join(" · ");

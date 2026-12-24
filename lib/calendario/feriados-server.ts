/**
 * O nome do feriado de cada dia para a empresa: os nacionais (lib/dias-uteis) e os de Configurações › Feriados, os
 * mesmos que já param o prazo em horário comercial (lib/atendimento/prazo-server). A Agenda e a Linha do tempo mostram.
 */
import { prisma } from "@/lib/prisma";
import { nomeDoFeriado } from "@/lib/dias-uteis";

/** De um dia "AAAA-MM-DD" para o nome do feriado, ou null. O nacional vence o cadastrado na mesma data */
export async function nomesDeFeriadoDaEmpresa(empresaId: string): Promise<(dia: string) => string | null> {
  const cadastrados = await prisma.feriado.findMany({ where: { empresaId, ativo: true }, select: { nome: true, data: true, todoAno: true }, orderBy: { data: "asc" } });
  const nomes = new Map(cadastrados.map((f) => { const dia = f.data.toISOString().slice(0, 10); return [f.todoAno ? dia.slice(5) : dia, f.nome]; }));
  return (dia) => nomeDoFeriado(dia) ?? nomes.get(dia) ?? nomes.get(dia.slice(5)) ?? null;
}

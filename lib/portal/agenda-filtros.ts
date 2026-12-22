/**
 * Agenda do portal: separar "próximas visitas" de "a reagendar" pela previsão da OS, no dia de Brasília (caçada do
 * portal P-7). A previsão chega de dois jeitos (lib/fuso › ehDiaCivil):
 *  - dia civil, gravado à meia-noite UTC: hoje é a visita de hoje;
 *  - instante (a hora marcada): passou de hoje se for antes da meia-noite de Brasília (03:00 UTC).
 * Antes a tela comparava tudo com a meia-noite UTC: a visita de ontem às 22h (01:00 UTC de hoje) caía em "próximas",
 * com a data de ontem, e o detalhe do mesmo chamado dizia "a reagendar".
 */
import { hojeDiaCivil, inicioHojeBR } from "@/lib/fuso";

export function filtrosDaAgenda(agora: Date = new Date()) {
  const hoje = hojeDiaCivil(agora);
  const inicio = inicioHojeBR(agora);
  return {
    proximas: { OR: [{ previsaoConclusao: hoje }, { previsaoConclusao: { gte: inicio } }] },
    atrasadas: { previsaoConclusao: { lt: inicio }, NOT: { previsaoConclusao: hoje } },
  };
}

/** A mesma regra, para conferir uma data já lida (testes e telas) */
export function visitaEhProxima(previsao: Date, agora: Date = new Date()): boolean {
  return previsao.getTime() === hojeDiaCivil(agora).getTime() || previsao.getTime() >= inicioHojeBR(agora).getTime();
}

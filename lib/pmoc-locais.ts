/**
 * OS LOCAIS DO PLANO (segundo ano, assunto 6): o plano que cobre vários locais, cada um com o seu responsável. Por local: os
 * equipamentos, quem responde por ele (o contato do cadastro do local), o cumprido até hoje, o que está atrasado e a próxima
 * visita. Regra pura; a leitura fica em lib/pmoc-locais-server.
 */
import { z } from "zod";
import type { ExecucaoExistente } from "@/lib/pmoc-cronograma";
import { cumprimentoDoPlano } from "@/lib/pmoc-cumprimento";

export interface ResponsavelDoLocal { id: string; nome: string; whatsapp: string | null; email: string | null }
export interface LocalDoPlano {
  id: string; nome: string; equipamentos: number; responsavel: ResponsavelDoLocal | null;
  devidas: number; realizadas: number; atrasadas: number; naoRealizadas: number; percentual: number | null;
  /** O dia da próxima visita ("AAAA-MM-DD") */
  proxima: string | null;
}
export interface LocaisDoPlano { locais: LocalDoPlano[]; contatos: { id: string; nome: string }[]; /** A empresa envia e-mail pelo sistema */ emailDaEmpresa: boolean }

export const responsavelSchema = z.object({ local: z.string().trim().min(1).max(60), contatoId: z.string().trim().max(60).nullable().transform((v) => v || null) });

/** O cumprido de cada local: as mesmas contas do plano inteiro, só com os equipamentos dele */
export function cumpridoPorLocal(
  locais: { id: string; nome: string }[], equipamentos: { id: string; unidadeId: string; ativo: boolean }[], execucoes: ExecucaoExistente[],
  vigencia: { dataInicio: string; dataExpiracao: string }, hoje: string,
): Omit<LocalDoPlano, "responsavel">[] {
  const localDe = new Map(equipamentos.map((e) => [e.id, e.unidadeId]));
  return locais.map((l) => {
    const c = cumprimentoDoPlano(execucoes.filter((x) => localDe.get(x.equipamentoId) === l.id), vigencia, hoje);
    const { devidas, realizadas, atrasadas, naoRealizadas, percentual } = c.total;
    const proxima = c.execucoes.filter((x) => x.situacao === "PREVISTA" && x.dia >= hoje).map((x) => x.dia).sort()[0] ?? null;
    return { ...l, equipamentos: equipamentos.filter((e) => e.ativo && e.unidadeId === l.id).length, devidas, realizadas, atrasadas, naoRealizadas, percentual: devidas ? percentual : null, proxima };
  });
}

/** O que falta para enviar a cada responsável: os locais que recebem por e-mail e os que ficam de fora */
export function envioPorEmail(locais: LocalDoPlano[]): { recebem: LocalDoPlano[]; semEmail: LocalDoPlano[] } {
  return { recebem: locais.filter((l) => l.responsavel?.email), semEmail: locais.filter((l) => !l.responsavel?.email) };
}

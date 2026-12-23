/**
 * LGPD: a rotina diária do encerramento (/api/cron/encerramentos).
 *  1. manda os avisos de 30, 7 e 1 dia;
 *  2. no fim do prazo, GRAVA a lista do que apagaria (só contagem por tabela) para o dono do Frivo conferir.
 *
 * NÃO APAGA NADA, de propósito: a exclusão só será escrita depois de o Edione conferir as listas e de as dúvidas de prazo
 * legal serem respondidas. O teste reprova qualquer comando de exclusão nesta pasta.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeDiaCivil } from "@/lib/fuso";
import { falhaNaRotina } from "@/lib/rotinas/servidor";
import { avisosDevidos, diasRestantes, EM_ANDAMENTO } from "@/lib/encerramento/regras";
import { ondeVigente } from "@/lib/encerramento/acesso-server";
import { enviarDoEncerramento, type EnviarEmail } from "@/lib/encerramento/email";
import { tabelasDoEncerramento, type Destino } from "@/lib/encerramento/classificacao";

export interface LinhaDaLista { tabela: string; linhas: number; arquivos: number; destino: Destino; motivo: string }

/** Quantas contagens ao mesmo tempo: a lista passa por ~300 tabelas sem tomar as conexões do banco */
const JUNTAS = 4;

/** O que a empresa tem em cada tabela e o destino. Só lê. */
export async function listarOQueApagaria(empresaId: string): Promise<LinhaDaLista[]> {
  const tabelas = tabelasDoEncerramento();
  const saida: LinhaDaLista[] = [];
  for (let i = 0; i < tabelas.length; i += JUNTAS) {
    saida.push(...await Promise.all(tabelas.slice(i, i + JUNTAS).map(async (t) => {
      const arquivos = t.arquivos.map((c) => `count(NULLIF("${c}", ''))`).join(" + ") || "0";
      const [r] = await prisma.$queryRawUnsafe<{ linhas: number; arquivos: number }[]>(`SELECT count(*)::int AS linhas, (${arquivos})::int AS arquivos FROM "${t.tabela}" WHERE ${t.condicao}`, empresaId);
      return { tabela: t.tabela, linhas: r.linhas, arquivos: r.arquivos, destino: t.destino, motivo: t.motivo };
    })));
  }
  return saida.filter((l) => l.linhas > 0);
}

export interface ResumoEncerramentos { avisados: number; semEmail: number; listados: number }

export async function rodarEncerramentos(agora: Date = new Date(), enviar?: EnviarEmail): Promise<ResumoEncerramentos> {
  const resumo: ResumoEncerramentos = { avisados: 0, semEmail: 0, listados: 0 };

  const andando = await prisma.empresaEncerramento.findMany({
    where: { ...ondeVigente(agora), empresa: { ativo: false } },
    select: { id: true, empresaId: true, reativarAte: true, prazoDias: true, avisos: true },
  });
  for (const e of andando) {
    try {
      const devidos = avisosDevidos(e, agora);
      if (!devidos.length) continue;
      // Marca antes de mandar: duas rodadas juntas não mandam dois e-mails
      const marcou = await prisma.empresaEncerramento.updateMany({
        where: { id: e.id, situacao: EM_ANDAMENTO, NOT: { avisos: { hasSome: devidos } } }, data: { avisos: { push: devidos } },
      });
      if (!marcou.count) continue;
      if (await enviarDoEncerramento(e.empresaId, { tipo: "aviso", faltam: diasRestantes(e.reativarAte, agora), reativarAte: e.reativarAte }, enviar)) { resumo.avisados++; continue; }
      // Ninguém recebeu (sem envio configurado, ou falha): desmarca, e a rodada de amanhã tenta de novo
      await prisma.empresaEncerramento.update({ where: { id: e.id }, data: { avisos: e.avisos } });
      resumo.semEmail++;
      await falhaNaRotina(e.empresaId, "Aviso de encerramento sem e-mail enviado.");
    } catch (err) {
      console.error("[encerramentos] aviso", e.id, (err as Error)?.message);
      await falhaNaRotina(e.empresaId, err);
    }
  }

  const vencidos = await prisma.empresaEncerramento.findMany({
    where: { situacao: EM_ANDAMENTO, reativarAte: { lt: hojeDiaCivil(agora) }, listadoEm: null, empresa: { ativo: false } }, select: { id: true, empresaId: true },
  });
  for (const e of vencidos) {
    try {
      const lista = await listarOQueApagaria(e.empresaId);
      await prisma.empresaEncerramento.update({ where: { id: e.id }, data: { listadoEm: agora, lista: lista as unknown as Prisma.InputJsonValue } });
      resumo.listados++;
    } catch (err) {
      console.error("[encerramentos] lista", e.id, (err as Error)?.message);
      await falhaNaRotina(e.empresaId, err);
    }
  }
  return resumo;
}

/* ───────── a tela do dono do Frivo ───────── */

export interface EncerramentoNoPainel {
  id: string; empresa: string; solicitadoEm: string; solicitadoPor: string; prazoDias: number; reativarAte: string; faltam: number;
  avisos: number[]; listadoEm: string | null; lista: LinhaDaLista[];
}

export async function painelDosEncerramentos(agora: Date = new Date()): Promise<EncerramentoNoPainel[]> {
  const l = await prisma.empresaEncerramento.findMany({
    where: { situacao: EM_ANDAMENTO }, orderBy: { reativarAte: "asc" }, include: { empresa: { select: { nome: true, nomeFantasia: true } } },
  });
  return l.map((e) => ({
    id: e.id, empresa: e.empresa.nomeFantasia || e.empresa.nome, solicitadoEm: e.solicitadoEm.toISOString(), solicitadoPor: e.solicitadoPorNome, prazoDias: e.prazoDias,
    reativarAte: e.reativarAte.toISOString(), faltam: diasRestantes(e.reativarAte, agora), avisos: e.avisos, listadoEm: e.listadoEm?.toISOString() ?? null,
    lista: Array.isArray(e.lista) ? (e.lista as unknown as LinhaDaLista[]) : [],
  }));
}

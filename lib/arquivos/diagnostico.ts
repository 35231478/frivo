/**
 * ARQUIVOS FORA DO BANCO — a linha de diagnóstico do super admin: ligado/desligado, quantos arquivos já moram fora e
 * quantos ainda estão no banco (de todas as empresas: é a visão do dono do Frivo). Nunca expõe o token.
 */
import { prisma } from "@/lib/prisma";
import { armazenamentoLigado } from "@/lib/arquivos/armazenamento";

export type DiagnosticoArmazenamento = { ligado: boolean; fora: number; noBanco: number; pendentes: number };

export async function diagnosticoArmazenamento(): Promise<DiagnosticoArmazenamento> {
  const [ligado, foraAnexos, foraFotos, bancoAnexos, bancoFotos, pendAnexos, pendFotos] = await Promise.all([
    armazenamentoLigado(),
    prisma.osAnexo.count({ where: { chaveArquivo: { not: null } } }),
    prisma.osComentarioFoto.count({ where: { chaveArquivo: { not: null } } }),
    prisma.osAnexo.count({ where: { chaveArquivo: null } }),
    prisma.osComentarioFoto.count({ where: { chaveArquivo: null } }),
    prisma.osAnexo.count({ where: { arquivoPendente: true } }),
    prisma.osComentarioFoto.count({ where: { arquivoPendente: true } }),
  ]);
  return { ligado, fora: foraAnexos + foraFotos, noBanco: bancoAnexos + bancoFotos, pendentes: pendAnexos + pendFotos };
}

const fmt = (n: number) => n.toLocaleString("pt-BR");

/** "Armazenamento de arquivos: ligado · 120 arquivos fora · 3.400 ainda no banco" */
export function textoDiagnostico(d: DiagnosticoArmazenamento): string {
  const um = (n: number, s: string, p: string) => `${fmt(n)} ${n === 1 ? s : p}`;
  return `Armazenamento de arquivos: ${d.ligado ? "ligado" : "desligado"} · ${um(d.fora, "arquivo fora", "arquivos fora")} · ${fmt(d.noBanco)} ainda no banco`;
}

/**
 * R14 (aprovado em 07/12) — "Confirmar recebimento" no link do relatório que o cliente recebe.
 *
 * Não é um registro novo: é o MESMO aceite da OS (`os_aceites`, docs/os-aceite-cliente.md), com o mesmo formulário
 * (nome, ressalva, avaliação) e a mesma rota pública de confirmação. Por isso quem confirmou, quando, o IP e o "Pelo
 * link" aparecem no cartão do aceite da OS no escritório, no histórico, no sino e no relatório, como em qualquer aceite.
 *
 * Aparece quando:
 *  - a empresa deixou ligada a opção (`configuracoes.relatorio_confirmar_recebimento`, nasce ligada);
 *  - a OS está concluída (o relatório de uma visita no meio da OS não pede confirmação);
 *  - o aceite da OS existe e está pendente. A página não cria aceite: OS concluída antes do aceite existir não vira
 *    pendência só porque alguém abriu o link.
 */
import { prisma } from "@/lib/prisma";
import { rotuloDaOs } from "@/lib/os/aceite";
import { formatarData } from "@/lib/utils";

export interface ConfirmacaoNoRelatorio {
  /** O token do aceite (o link do relatório já é protegido pelo token dele: quem tem um, pode o outro) */
  token: string;
  /** "OS-123, concluída em 05/11/2026" */
  rotulo: string;
  pedirAvaliacao: boolean;
}

export async function confirmacaoNoRelatorio(osId: string, empresaId: string): Promise<ConfirmacaoNoRelatorio | null> {
  const [cfg, aceite] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { relatorioConfirmarRecebimento: true, aceitePedirAvaliacao: true } }),
    prisma.osAceite.findFirst({
      where: { ordemServicoId: osId, empresaId },
      select: { token: true, situacao: true, ordemServico: { select: { numero: true, status: true, dataConclusao: true } } },
    }),
  ]);
  if (!(cfg?.relatorioConfirmarRecebimento ?? true)) return null;
  if (!aceite || aceite.situacao !== "PENDENTE" || aceite.ordemServico.status !== "CONCLUIDA") return null;
  const os = aceite.ordemServico;
  return {
    token: aceite.token,
    rotulo: `${rotuloDaOs(os.numero)}${os.dataConclusao ? `, concluída em ${formatarData(os.dataConclusao)}` : ""}`,
    pedirAvaliacao: cfg?.aceitePedirAvaliacao ?? true,
  };
}

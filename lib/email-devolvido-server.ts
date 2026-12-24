/**
 * A rotina "E-mails de cobrança devolvidos": pergunta ao provedor o que aconteceu com cada e-mail de cobrança dos últimos
 * dias e, no que voltou, marca o envio (`devolvido_em`) e escreve no histórico da conta. Não manda e-mail nenhum.
 *
 * A chave do Resend "só de envio" não deixa consultar: a empresa fica como hoje, sem erro (a dica da chave, em
 * Configurações › E-mail, diz qual permissão usar).
 */
import { prisma } from "@/lib/prisma";
import { chaveDoCorreio } from "@/lib/email";
import { consultarNoProvedor } from "@/lib/email-provedor";
import { DIAS_CONFERINDO, destinoDoEnvio, detalheDevolvida, EVENTO_DEVOLVIDA, MOTIVO_DEVOLVIDO, REFERENCIAS_COBRANCA } from "@/lib/email-devolvido";
import { acertoNaRotina, falhaNaRotina, soAtivas } from "@/lib/rotinas/servidor";
import { ficouParaDepois, filaDoDia, temTempo } from "@/lib/rotinas/tempo";

/** O limite do provedor é por segundo, por conta */
const PAUSA_MS = process.env.NODE_ENV === "test" ? 0 : 300;
const pausa = () => new Promise((r) => setTimeout(r, PAUSA_MS));

export interface ResumoDevolvidos { conferidos: number; devolvidos: number; semAcesso: number }

export async function conferirEmailsDevolvidos(o: { agora?: Date; empresaId?: string } = {}): Promise<ResumoDevolvidos> {
  const agora = o.agora ?? new Date();
  const pendentes = {
    status: "ENVIADO" as const, provedorId: { not: null }, devolvidoEm: null, referenciaTipo: { in: REFERENCIAS_COBRANCA },
    enviadoEm: { gte: new Date(agora.getTime() - DIAS_CONFERINDO * 86_400_000) },
  };
  const resumo: ResumoDevolvidos = { conferidos: 0, devolvidos: 0, semAcesso: 0 };
  const comEnvio = await prisma.emailLog.findMany({ where: { ...pendentes, ...(o.empresaId && { empresaId: o.empresaId }) }, distinct: ["empresaId"], select: { empresaId: true } });
  for (const empresaId of await filaDoDia(await soAtivas(comEnvio.map((e) => e.empresaId)))) {
    try {
      const chave = await chaveDoCorreio(empresaId);
      if (!chave) continue;
      // O mais antigo primeiro: é o que sai da janela antes. O mesmo envio pode estar em mais de uma conta
      const envios = await prisma.emailLog.findMany({ where: { ...pendentes, empresaId }, orderBy: { enviadoEm: "asc" }, distinct: ["provedorId"], select: { provedorId: true } });
      let semResposta: string | null = null;
      for (const [i, { provedorId }] of envios.entries()) {
        if (!temTempo()) { ficouParaDepois(); break; }
        if (i) await pausa();
        const r = await consultarNoProvedor(chave, provedorId!);
        if (!r.ok && r.semAcesso) { resumo.semAcesso++; break; }
        if (!r.ok) {
          // Um código que o provedor não conhece (a chave mudou de conta) não segura os outros
          if (r.naoExiste) continue;
          semResposta = r.erro; break;
        }
        resumo.conferidos++;
        const destino = destinoDoEnvio(r.evento);
        if (destino === "ENTREGUE") await prisma.emailLog.updateMany({ where: { empresaId, provedorId, status: "ENVIADO" }, data: { status: "ENTREGUE" } });
        if (destino === "DEVOLVIDO" && await marcarDevolvido(empresaId, provedorId!, agora)) resumo.devolvidos++;
      }
      if (semResposta) await falhaNaRotina(empresaId, new Error(semResposta)); else if (temTempo()) await acertoNaRotina(empresaId);
    } catch (e) {
      console.error("[emails-devolvidos] empresa", empresaId, (e as Error)?.message);
      await falhaNaRotina(empresaId, e);
    }
  }
  return resumo;
}

/** Marca o envio e escreve em cada conta dele, uma vez só (a segunda rodada não acha mais o que marcar) */
async function marcarDevolvido(empresaId: string, provedorId: string, agora: Date): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const envios = await tx.emailLog.findMany({ where: { empresaId, provedorId, devolvidoEm: null }, select: { id: true, para: true, referenciaId: true, referenciaTipo: true } });
    const { count } = await tx.emailLog.updateMany({ where: { id: { in: envios.map((e) => e.id) }, devolvidoEm: null }, data: { status: "ERRO", erro: MOTIVO_DEVOLVIDO, devolvidoEm: agora } });
    if (!count) return false;
    const de = (tipo: string) => envios.flatMap((e) => (e.referenciaTipo === tipo && e.referenciaId ? [e.referenciaId] : []));
    // A fatura (medição) pode ter mais de uma conta: as parcelas dela
    const contas = await tx.contaReceber.findMany({ where: { empresaId, excluidaEm: null, OR: [{ id: { in: de("ContaReceber") } }, { medicaoId: { in: de("Medicao") } }, { lancamento: { medicaoId: { in: de("Medicao") } } }] }, select: { id: true } });
    await tx.contaReceberEvento.createMany({ data: contas.map((c) => ({ empresaId, contaReceberId: c.id, tipo: EVENTO_DEVOLVIDA, detalhe: detalheDevolvida(envios[0].para), criadoEm: agora })) });
    return true;
  });
}

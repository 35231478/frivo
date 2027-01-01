/**
 * Revisão do relatório ao cliente (REL-4453). Puro: a página do link, o PDF e os testes.
 *
 * R15: o CONTRATO da OS (e o plano PMOC, a ART e o RT) no relatório da atividade, o mesmo na página e no PDF.
 *
 * R18: o fecho do relatório da atividade é o bloco "RESPONSÁVEL TÉCNICO" com o código de verificação, no lugar do
 * "Executado por" com o nome em letra de rubrica (que parecia uma assinatura e não era):
 *  - quem: o RT do contrato ou do plano PMOC, quando a OS tem (lib/pmoc-rt-relatorio, a regra única); senão, o técnico
 *    responsável pela atividade (o primeiro de quem executou; sem a seção "Executado por", o técnico da atividade);
 *  - embaixo do nome: o registro e a ART (do RT), ou a função e o registro (do técnico), e quando concluiu;
 *  - a ASSINATURA DESENHADA só quando foi capturada de verdade (a do cadastro do técnico, congelada na conclusão:
 *    lib/relatorio-os/executado-por). Sem captura, nada no lugar dela: nem rubrica, nem linha para assinar;
 *  - o código de verificação (o mesmo do PDF e do QR que abre o link).
 * Quem mais executou está na "Execução técnica" (Equipe).
 */
import { numeroArt } from "@/lib/arts/rotulo";
import { rtDoRelatorio, type PmocDaOs } from "@/lib/pmoc-rt-relatorio";
import { textoConclusaoExecutor, textoFuncaoRegistro, type ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { formatarInstante } from "@/lib/utils";
import type { AssinaturaRt } from "@/lib/relatorio-os/revisao-rt";

export type ContratoDaOs = { numero: string; artNumero?: string | null; responsavelTecnico?: { nome: string; crea?: string | null } | null };

/** R15: as linhas do contrato e do RT, na ordem em que saem ("Contrato", "PMOC", "ART", "Resp. técnico") */
export function linhasContrato(os: { contrato?: ContratoDaOs | null; pmoc?: PmocDaOs | null }): { rotulo: string; valor: string }[] {
  const rt = rtDoRelatorio(os);
  return [
    ...(os.contrato?.numero?.trim() ? [{ rotulo: "Contrato", valor: os.contrato.numero.trim() }] : []),
    ...(os.pmoc?.nome?.trim() ? [{ rotulo: "PMOC", valor: os.pmoc.nome.trim() }] : []),
    ...(rt?.art ? [{ rotulo: "ART", valor: rt.art }] : []),
    ...(rt?.nome ? [{ rotulo: "Resp. técnico", valor: `${rt.nome}${rt.registro ? ` (${rt.registro})` : ""}` }] : []),
  ];
}

export interface ResponsavelTecnico {
  nome: string;
  /** "CREA SP-506 · ART 123", "Técnico de campo · CFT 123" (vazio: nada) */
  detalhe: string | null;
  /** "Concluído em 05/12/2026 às 15:31" (a única hora de conclusão do documento); sem conclusão, null */
  conclusao: string | null;
  /** A assinatura capturada (data URL); null = nada no lugar */
  assinatura: string | null;
}

const chave = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * O bloco do fim: quem responde pelo serviço. `executores` vem do "Executado por" (vazio quando a seção está
 * desligada); `tecnico` é o técnico da atividade (o plano B do nome). Sem ninguém: null.
 */
export function responsavelTecnico(x: {
  contrato?: ContratoDaOs | null; pmoc?: PmocDaOs | null; executores: readonly ExecutorRelatorio[];
  tecnico?: { nome: string } | null; concluidaEm?: Date | string | null; revisao?: AssinaturaRt | null;
}): ResponsavelTecnico | null {
  const v = x.revisao;
  if (v) return { nome: v.nome, detalhe: [v.registro, v.art && `ART ${numeroArt(v.art)}`].filter(Boolean).join(" · ") || null, conclusao: `Revisado em ${formatarInstante(v.em, "dd/MM/yyyy 'às' HH:mm")}`, assinatura: v.url };
  const rt = rtDoRelatorio(x);
  const executor = x.executores[0] ?? null;
  const momento = executor?.concluidoEm ?? x.concluidaEm ?? null;
  const conclusao = momento ? textoConclusaoExecutor(momento) : null;
  if (rt?.nome) {
    // A assinatura só se o RT também executou e tem a dele capturada
    const mesmo = x.executores.find((e) => chave(e.nome) === chave(rt.nome));
    return { nome: rt.nome, detalhe: [rt.registro, rt.art && `ART ${numeroArt(rt.art)}`].filter(Boolean).join(" · ") || null, conclusao, assinatura: mesmo?.assinatura ?? null };
  }
  if (executor) return { nome: executor.nome, detalhe: textoFuncaoRegistro(executor) || null, conclusao, assinatura: executor.assinatura };
  const nome = x.tecnico?.nome?.trim();
  return nome ? { nome, detalhe: null, conclusao, assinatura: null } : null;
}

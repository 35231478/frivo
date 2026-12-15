/**
 * ATENDIMENTO WHATSAPP — da conversa para a OS (regras puras; o banco fica em os-server.ts).
 *
 *  - ABRIR OS: cria a Solicitação do cliente como o portal e o QR Code (OS em "Aguardando atendimento"), com origem
 *    WHATSAPP; o "Aceitar" da caixa de Solicitações agenda. As fotos e os documentos escolhidos da conversa viram
 *    anexos da OS.
 *  - VINCULAR A UMA OS: a conversa fica ligada a uma OS do cliente que já existe (e pode anexar a mídia nela).
 *  - CRIAR ORÇAMENTO: o construtor de orçamento abre com o cliente da conversa; ao salvar, o orçamento fica ligado.
 *  - Cada ligação vira uma linha na conversa, e a conversa aparece na OS.
 */
import { TAMANHO_MAX_ANEXO, TIPOS_ANEXO } from "@/lib/anexos";
import { formatarData } from "@/lib/utils";
import { rotuloDaOs } from "@/lib/os/rotulo";
import type { PapelAtendimento } from "./atendimento";

/** O que a pessoa pode com OS e orçamentos (módulos Ordens e Orçamentos) */
export interface PermissoesOs {
  verOs: boolean;
  criarOs: boolean;
  editarOs: boolean;
  verOrcamentos: boolean;
  criarOrcamentos: boolean;
}

/**
 * O que dá para fazer na conversa:
 *  - abrir OS: quem atende e cria OS, com o cliente vinculado;
 *  - vincular a uma OS do cliente: quem atende e vê OS; anexar a mídia numa OS que já existe: + editar OS;
 *  - criar orçamento: quem atende e cria orçamentos (com o módulo Orçamentos ligado), com o cliente vinculado;
 *  - desvincular: quem atende e vê OS (ou orçamentos, para o orçamento);
 *  - ver as OS e os orçamentos ligados: quem vê OS / orçamentos.
 */
export function acoesDeOs(p: Pick<PapelAtendimento, "atender">, perm: PermissoesOs, o: { temCliente: boolean; moduloOrcamentos: boolean }) {
  const atende = p.atender;
  return {
    abrir: atende && perm.criarOs && o.temCliente,
    vincular: atende && perm.verOs && o.temCliente,
    anexar: atende && perm.verOs && perm.editarOs,
    criarOrcamento: atende && perm.criarOrcamentos && o.moduloOrcamentos && o.temCliente,
    desvincularOs: atende && perm.verOs,
    desvincularOrcamento: atende && perm.verOrcamentos,
    verOs: perm.verOs,
    verOrcamentos: perm.verOrcamentos && o.moduloOrcamentos,
  };
}
export type AcoesDeOs = ReturnType<typeof acoesDeOs>;

/** Sem cliente vinculado, a OS não tem dono: a frase para a tela */
export const MSG_SEM_CLIENTE = "Vincule a conversa a um cliente para abrir OS ou orçamento.";

/**
 * QA-54: a data que a OS mostra na conversa é a DATA PREVISTA (a agenda: quando o serviço está marcado), não a de
 * criação. Sem data prevista, diz isso.
 */
export const dataDaOsNaConversa = (prevista: string | Date | null | undefined) =>
  prevista ? `Prevista ${formatarData(prevista, "dd/MM/yyyy")}` : "Sem data prevista";

/** Quantos arquivos da conversa entram numa OS de uma vez */
export const MAX_MIDIAS_NA_OS = 10;

/** A mídia que pode virar anexo da OS: foto ou documento já baixado, de tipo aceito na OS, até 5 MB */
export function midiaParaOs(m: { tipo: string; midiaSituacao: string | null; midiaMime: string | null; midiaTamanho: number | null }): boolean {
  return (m.tipo === "imagem" || m.tipo === "documento")
    && m.midiaSituacao === "OK"
    && TIPOS_ANEXO.includes((m.midiaMime ?? "").split(";")[0].trim())
    && (m.midiaTamanho ?? 0) <= TAMANHO_MAX_ANEXO;
}

/** O nome do anexo: o do documento, ou "whatsapp-foto-2027-04-08-0905.jpg" */
export function nomeDoAnexo(m: { midiaNome: string | null; midiaMime: string | null; enviadaEm: Date }, extensao: string): string {
  if (m.midiaNome?.trim()) return m.midiaNome.trim().slice(0, 200);
  const d = m.enviadaEm.toISOString().slice(0, 16).replace("T", "-").replace(":", "");
  return `whatsapp-foto-${d}.${extensao}`;
}

/**
 * QA-55: a mensagem que abre ou reabre o atendimento traz a hora do celular do cliente (`enviadaEm`, da Meta), que
 * vem ANTES da hora de abertura gravada pelo servidor; e a que reabre é gravada um instante antes da reabertura.
 * Por isso "neste atendimento" conta pela hora em que a mensagem chegou ao sistema (`criadoEm`), com esta folga.
 */
export const FOLGA_ABERTURA_MS = 60_000;

/** O mínimo da descrição ao abrir OS ou registrar reclamação pela conversa (a tela e a API usam o mesmo) */
export const DESCRICAO_MIN = 5;

/**
 * A descrição sugerida da OS: o que o cliente escreveu neste atendimento (as mais recentes, na ordem em que escreveu),
 * até `max` caracteres
 */
export function descricaoSugerida(mensagens: { direcao: string; texto: string | null; enviadaEm: Date; criadoEm: Date }[], desde: Date, max = 1500): string {
  const inicio = desde.getTime() - FOLGA_ABERTURA_MS;
  const textos = mensagens
    .filter((m) => m.direcao === "ENTRADA" && m.criadoEm.getTime() >= inicio && m.texto?.trim())
    .sort((a, b) => a.enviadaEm.getTime() - b.enviadaEm.getTime())
    .map((m) => m.texto!.trim());
  // Do fim para o começo: cabe o mais recente
  const saida: string[] = [];
  let total = 0;
  for (let i = textos.length - 1; i >= 0; i--) {
    const t = textos[i];
    if (total + t.length + 1 > max) break;
    saida.unshift(t);
    total += t.length + 1;
  }
  return saida.join("\n");
}

export type FormularioDaConversa = "abrir" | "reclamacao" | "vincular" | "anexar";

/** QA-55: o que falta para confirmar o formulário da conversa (null = pode confirmar); a frase vai ao lado do botão */
export function faltaNoFormulario(tipo: FormularioDaConversa, v: { descricao: string; osId: string; midias: number }): string | null {
  if (tipo === "abrir" || tipo === "reclamacao") {
    if (v.descricao.trim().length >= DESCRICAO_MIN) return null;
    return tipo === "abrir"
      ? `Falta descrever o pedido (pelo menos ${DESCRICAO_MIN} caracteres).`
      : `Falta contar a reclamação (pelo menos ${DESCRICAO_MIN} caracteres).`;
  }
  if (tipo === "vincular") return v.osId ? null : "Falta escolher a OS.";
  return v.midias > 0 ? null : "Falta escolher pelo menos um arquivo da conversa.";
}

/** As linhas na conversa */
export const textoEvento = {
  abriu: (quem: string, chamado: string, anexos: number) => `${quem} abriu a solicitação ${chamado}${sufixoAnexos(anexos)}`,
  vinculou: (quem: string, os: string, anexos: number) => `${quem} vinculou a conversa à ${rotuloDaOs(os)}${sufixoAnexos(anexos)}`,
  anexou: (quem: string, os: string, anexos: number) => `${quem} anexou ${anexos === 1 ? "1 arquivo" : `${anexos} arquivos`} da conversa à ${rotuloDaOs(os)}`,
  desvinculouOs: (quem: string, os: string) => `${quem} desvinculou a ${rotuloDaOs(os)}`,
  criouOrcamento: (quem: string, codigo: string) => `${quem} criou o orçamento ${codigo}`,
  desvinculouOrcamento: (quem: string, codigo: string) => `${quem} desvinculou o orçamento ${codigo}`,
  /** A34: a reclamação registrada daqui vai para Ocorrências */
  registrouReclamacao: (quem: string) => `${quem} registrou a conversa como reclamação (Pendências técnicas)`,
};
function sufixoAnexos(n: number) {
  return n === 0 ? "" : n === 1 ? " com 1 arquivo da conversa" : ` com ${n} arquivos da conversa`;
}

/**
 * Frente F, item 2: NFS-e EM LOTE. As notas de serviço de um período num zip só (o PDF e o XML de cada uma, mais um
 * resumo em planilha) e o mesmo zip por e-mail ao contador. Regra pura, sem banco (a tela e o servidor usam a mesma);
 * o servidor está em lib/nfse/lote-server.ts.
 *
 * Quais notas: as de PRODUÇÃO (homologação é teste, não vale para o contador), AUTORIZADAS ou CANCELADAS (a cancelada
 * também vai: o contador precisa dela para fechar o mês), com o arquivo no PlugNotas. O período é o da tela (a data da
 * nota: a de autorização). A busca e o filtro de situação da lista não mudam o lote: o contador recebe o mês inteiro.
 *
 * Dentro do zip: PDF/nfse-<número>.pdf, XML/nfse-<número>.xml e resumo.csv (uma linha por nota, com a situação e o que
 * não baixou). Um arquivo que o PlugNotas não devolveu não derruba o lote: a linha dele no resumo diz o que faltou.
 */
import { formatarDocumento } from "@/lib/documento";

/** Situações que entram no lote: a nota autorizada e a cancelada (as duas têm PDF e XML no PlugNotas) */
export const STATUS_DO_LOTE = ["CONCLUIDO", "CANCELADO"] as const;
export const AMBIENTE_DO_LOTE = "PRODUCAO" as const;

/** Teto de notas num lote: dois arquivos por nota mais o resumo cabem no teto do zip da casa (lib/zip.ts, 500) */
export const NOTAS_LOTE_MAX = 240;
/** Teto do zip como anexo de e-mail (o provedor aceita até 40 MB no total; o resto é folga para o corpo e o logo) */
export const ANEXO_LOTE_MAX = 20 * 1024 * 1024;
/** Quantos e-mails num envio */
export const DESTINATARIOS_MAX = 5;
/** Quantos arquivos o servidor baixa do PlugNotas ao mesmo tempo */
export const DOWNLOADS_SIMULTANEOS = 6;

export const MSG_LOTE_VAZIO = "Nenhuma nota autorizada ou cancelada de produção neste período.";
export const MSG_LOTE_GRANDE = `O período tem mais de ${NOTAS_LOTE_MAX} notas. Escolha um mês ou um intervalo menor.`;
export const MSG_ANEXO_GRANDE = "O zip ficou grande demais para ir por e-mail. Baixe o zip e envie por outro meio, ou escolha um intervalo menor.";
export const MSG_SEM_DESTINATARIO = "Informe ao menos um e-mail.";
export const MSG_DESTINATARIOS_MAX = `No máximo ${DESTINATARIOS_MAX} e-mails por envio.`;

/** O e-mail de uma lista digitada: separa por vírgula, ponto e vírgula, espaço ou quebra; minúsculas; sem repetir */
export function limparDestinatarios(texto: string | string[]): string[] {
  const partes = (Array.isArray(texto) ? texto : [texto]).flatMap((t) => String(t ?? "").split(/[\s,;]+/));
  return [...new Set(partes.map((e) => e.trim().toLowerCase()).filter(Boolean))];
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** null = a lista serve; senão, o motivo (o primeiro e-mail inválido ou o limite) */
export function conferirDestinatarios(emails: string[]): string | null {
  if (!emails.length) return MSG_SEM_DESTINATARIO;
  if (emails.length > DESTINATARIOS_MAX) return MSG_DESTINATARIOS_MAX;
  const invalido = emails.find((e) => !EMAIL.test(e) || e.length > 200);
  return invalido ? `E-mail inválido: ${invalido}` : null;
}

/** O nome do zip pelo período: "notas-fiscais-2026-11.zip", "notas-fiscais-2026-11-01_a_2026-11-15.zip" */
export function nomeDoLote(p: { tipo: string; mes: string | null; dias: { de: string | null; ate: string | null } | null }): string {
  if (p.tipo === "mes" && p.mes) return `notas-fiscais-${p.mes}.zip`;
  if (p.dias?.de || p.dias?.ate) return `notas-fiscais-${p.dias.de ?? "inicio"}_a_${p.dias.ate ?? "hoje"}.zip`;
  return "notas-fiscais-todo-o-periodo.zip";
}

/** A chave do período no registro do envio (o "último envio" do diálogo é deste período) */
export function chaveDoPeriodo(p: { tipo: string; mes: string | null; dias: { de: string | null; ate: string | null } | null }): string {
  return nomeDoLote(p).replace(/^notas-fiscais-|\.zip$/g, "");
}

/** O nome do arquivo de uma nota dentro do zip: o número dela (ou o id, enquanto a prefeitura não numerou) */
export const arquivoDaNota = (n: { id: string; numero: string | null }, tipo: "pdf" | "xml") =>
  `${tipo.toUpperCase()}/nfse-${(n.numero ?? n.id).replace(/[^\w.-]+/g, "") || n.id}.${tipo}`;

export interface NotaDoLote {
  id: string;
  numero: string | null;
  status: string;
  autorizadaEm: Date | null;
  criadoEm: Date;
  tomadorNome: string;
  tomadorCpfCnpj: string | null;
  valorServicos: number;
  issRetido: boolean;
  codigoVerificacao: string | null;
}

/** O que faltou de uma nota (o PlugNotas não devolveu o PDF ou o XML) */
export interface FaltaDoLote { notaId: string; tipo: "pdf" | "xml"; motivo: string }

const ROTULO_SITUACAO: Record<string, string> = { CONCLUIDO: "Autorizada", CANCELADO: "Cancelada" };
const celula = (v: string) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const dataBr = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const valorBr = (v: number) => v.toFixed(2).replace(".", ",");

/**
 * O resumo.csv do zip: separado por ponto e vírgula, com BOM (o Excel em português abre com acento e colunas certas).
 * A última coluna diz o que não baixou daquela nota.
 */
export function resumoCsv(notas: NotaDoLote[], faltas: FaltaDoLote[] = []): string {
  const faltou = new Map<string, string[]>();
  for (const f of faltas) faltou.set(f.notaId, [...(faltou.get(f.notaId) ?? []), `${f.tipo.toUpperCase()} não baixou: ${f.motivo}`]);
  const cab = ["Número", "Data", "Situação", "Tomador", "CPF/CNPJ", "Valor dos serviços", "ISS retido", "Código de verificação", "Observação"];
  const linhas = notas.map((n) => [
    n.numero ?? "", dataBr(n.autorizadaEm ?? n.criadoEm), ROTULO_SITUACAO[n.status] ?? n.status, n.tomadorNome,
    n.tomadorCpfCnpj ? formatarDocumento(n.tomadorCpfCnpj) : "", valorBr(n.valorServicos), n.issRetido ? "Sim" : "Não",
    n.codigoVerificacao ?? "", (faltou.get(n.id) ?? []).join("; "),
  ].map((c) => celula(String(c))).join(";"));
  return "\uFEFF" + [cab.join(";"), ...linhas].join("\r\n") + "\r\n";
}

/** Os números do lote para a tela e o e-mail: quantas notas, quantas autorizadas e canceladas, o valor autorizado */
export function totaisDoLote(notas: Pick<NotaDoLote, "status" | "valorServicos">[]) {
  const autorizadas = notas.filter((n) => n.status === "CONCLUIDO");
  const centavos = autorizadas.reduce((s, n) => s + Math.round(n.valorServicos * 100), 0);
  return { notas: notas.length, autorizadas: autorizadas.length, canceladas: notas.length - autorizadas.length, valorAutorizado: centavos / 100 };
}

/** "3 notas (2 autorizadas, 1 cancelada)" */
export function legendaDoLote(t: ReturnType<typeof totaisDoLote>): string {
  const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
  const partes = [t.autorizadas ? n(t.autorizadas, "autorizada", "autorizadas") : null, t.canceladas ? n(t.canceladas, "cancelada", "canceladas") : null].filter(Boolean);
  return `${n(t.notas, "nota", "notas")}${partes.length ? ` (${partes.join(", ")})` : ""}`;
}

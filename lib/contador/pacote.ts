/**
 * Acesso e contador, PR 5 — o pacote mensal do contador (Configurações › Contador › Pacote mensal), a parte pura.
 *
 * O ZIP de um mês leva o XML e o PDF das NFS-e emitidas e das notas recebidas (NFS-e e NF-e), a DRE do mês e a
 * relação de contas a receber e a pagar, em pastas, com um LEIA-ME que diz o que entrou e o que ficou de fora. Sai
 * por e-mail para cada contador com acesso; até o limite do anexo vai anexado, acima dele vai como link com validade.
 */

import { empresaNoArquivo } from "@/lib/exportacao/arquivos";
import { rotuloMes } from "@/lib/financeiro/relacao-contas";
import { formatarDataHora } from "@/lib/utils";

/** Acima disto o ZIP vai como link (muitos servidores de e-mail recusam anexo grande; o Resend aceita até 40 MB) */
export const LIMITE_ANEXO_BYTES = 10 * 1024 * 1024;
/** O link do ZIP grande vale 7 dias */
export const VALIDADE_LINK_DIAS = 7;
/** Quantos meses a tela oferece (o atual e os anteriores) */
export const MESES_OFERECIDOS = 13;
/** Quantos envios o histórico mostra */
export const HISTORICO_MAX = 12;

export const RE_MES_PACOTE = /^\d{4}-(0[1-9]|1[0-2])$/;

export type SituacaoPacote = "ENVIANDO" | "ENVIADO" | "PARCIAL" | "FALHOU";

/** Um envio que passou disso em "Enviando" caiu (a rota desiste em 5 min): não segura mais o mês */
export const JANELA_ENVIANDO_MIN = 10;

export const msgEnvioRepetido = (mes: string, hora: string) =>
  `O pacote de ${rotuloMes(mes)} já está sendo enviado (começou às ${hora}). Espere terminar e confira o histórico antes de enviar de novo.`;
export const ROTULO_SITUACAO_PACOTE: Record<SituacaoPacote, string> = {
  ENVIANDO: "Enviando",
  ENVIADO: "Enviado",
  PARCIAL: "Enviado em parte",
  FALHOU: "Não enviado",
};

export const MSG_SEM_CONTADOR = "Nenhum contador com acesso. Convide o contador acima para enviar o pacote.";
export const MSG_SEM_EMAIL = "O e-mail da empresa não está configurado. Configure em Configurações › E-mail para enviar o pacote.";
export const MSG_MES_INVALIDO = "Escolha um mês válido.";
export const MSG_MES_FUTURO = "O pacote é de um mês que já começou.";
export const MSG_SEM_PERMISSAO = "Para enviar o pacote é preciso ver tudo o que o contador vê (financeiro e fiscal).";
export const MSG_SEM_PERMISSAO_FECHAMENTO = "Para baixar o fechamento é preciso ver o financeiro e o fiscal.";
export const MSG_LINK_INDISPONIVEL = "Este link não está mais disponível. Peça um novo à empresa.";

/** "2026-11" → o mês anterior ao de `hoje` ("AAAA-MM-DD") é o padrão: o mês que acabou de fechar */
export function mesAnterior(hoje: string): string {
  const ano = Number(hoje.slice(0, 4)), mes = Number(hoje.slice(5, 7));
  return mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, "0")}`;
}

/** Os meses da escolha, do atual para trás: [{ valor: "2026-12", rotulo: "Dezembro de 2026" }, …] */
export function mesesDoPacote(hoje: string, n = MESES_OFERECIDOS): { valor: string; rotulo: string }[] {
  const meses: { valor: string; rotulo: string }[] = [];
  let ano = Number(hoje.slice(0, 4)), mes = Number(hoje.slice(5, 7));
  for (let i = 0; i < n; i++) {
    const valor = `${ano}-${String(mes).padStart(2, "0")}`;
    meses.push({ valor, rotulo: rotuloMes(valor) });
    mes -= 1;
    if (mes === 0) { mes = 12; ano -= 1; }
  }
  return meses;
}

/** O mês pedido serve? Formato "AAAA-MM" e não depois do mês de hoje */
export function conferirMes(mes: unknown, hoje: string): string | null {
  if (typeof mes !== "string" || !RE_MES_PACOTE.test(mes)) return MSG_MES_INVALIDO;
  if (mes > hoje.slice(0, 7)) return MSG_MES_FUTURO;
  return null;
}

/** "pacote-contador-vento-norte-2026-11.zip": quem atende várias empresas recebe um arquivo com nome diferente de cada */
export const nomeDoZip = (mes: string, empresa: string) => `pacote-contador-${empresaNoArquivo(empresa)}-${mes}.zip`;

/** A situação do mês no LEIA-ME: o arquivo de um mês reaberto pode não ser o que vale no fim */
export function linhaDaSituacao(s: { mes: string; fechado: boolean; historico: readonly { em: string }[] }, o: { mesDeHoje: string; enviando?: boolean }): string {
  if (s.mes >= o.mesDeHoje) return "Situação: mês em andamento, os números ainda mudam.";
  if (s.fechado) return `Situação: mês fechado em ${formatarDataHora(s.historico[0].em)}.`;
  if (o.enviando) return "Situação: mês fechado por este envio.";
  return `Situação: mês ${s.historico.length ? `reaberto em ${formatarDataHora(s.historico[0].em)}` : "aberto"}, os números ainda podem mudar.`;
}

/** "1,2 MB", "830 KB" */
export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("pt-BR")} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

export const vaiComoLink = (bytes: number) => bytes > LIMITE_ANEXO_BYTES;

export interface ResumoPacote {
  mes: string;
  nfseEmitidas: number;
  /** NF-e de produto emitidas (autorizadas ou canceladas) */
  nfeEmitidas?: number;
  /** Notas de meses anteriores canceladas neste mês */
  canceladasNoMes?: number;
  nfseRecebidas: number;
  nfeRecebidas: number;
  /** Os arquivos dentro do ZIP (com o LEIA-ME) */
  arquivos: number;
  /** O que não entrou: "NFS-e 123 (PDF): o PlugNotas não respondeu" */
  pendencias: string[];
  /** Fechamento: quantas contas financeiras têm extrato no pacote */
  extratos?: number;
  /** Fechamento: comprovantes dos pagamentos e anexos das contas baixadas no mês */
  comprovantes?: number;
  /** Fechamento: o que conferir antes de fechar (lib/contador/fechamento, avisosDoFechamento) */
  avisos?: string[];
}

/** O LEIA-ME.txt do ZIP: o que tem em cada pasta e o que ficou de fora */
export function leiaMe(r: ResumoPacote, o: { empresa: string; geradoEm: string; situacao?: string }): string {
  const linhas = [
    `Pacote do contador - ${o.empresa}`,
    `Mês: ${rotuloMes(r.mes)}`,
    ...(o.situacao ? [o.situacao] : []),
    `Gerado em ${o.geradoEm} pelo Frivo.`,
    "",
    "Pastas:",
    `  notas-emitidas/nfse     XML e PDF das NFS-e emitidas no mês (${r.nfseEmitidas}), canceladas com "-cancelada" no nome`,
    `  notas-emitidas/nfe      XML e DANFE das NF-e de produto emitidas no mês (${r.nfeEmitidas ?? 0}); a cancelada leva o XML do cancelamento`,
    ...(r.canceladasNoMes ? [`  notas-emitidas/canceladas-no-mes   notas de meses anteriores canceladas neste mês (${r.canceladasNoMes})`] : []),
    `  notas-recebidas/nfse    XML e PDF das NFS-e recebidas no mês (${r.nfseRecebidas})`,
    `  notas-recebidas/nfe     XML (e DANFE simplificada, quando importada em Compras) das NF-e recebidas no mês (${r.nfeRecebidas})`,
    "  relatorios              DRE do mês (pela competência), relação de contas a receber e a pagar (pela competência) e das contas",
    "                          pagas e recebidas no mês (pela data da baixa), em PDF e planilha",
    `  extratos                o extrato do mês de cada conta financeira, com o saldo inicial e o final, em PDF e planilha (${r.extratos ?? 0})`,
    `  comprovantes            comprovantes dos pagamentos e anexos das contas pagas e recebidas no mês (${r.comprovantes ?? 0})`,
  ];
  if (r.avisos?.length) {
    linhas.push("", "Confira antes de fechar:", ...r.avisos.map((a) => `  - ${a}`));
  }
  if (r.pendencias.length) {
    linhas.push("", "Ficou de fora (peça à empresa, ou baixe de novo mais tarde):", ...r.pendencias.map((p) => `  - ${p}`));
  }
  return linhas.join("\r\n") + "\r\n";
}

/** O trecho do e-mail (HTML montado pelo sistema): o que tem no pacote e se vai anexo ou pelo link */
export function mensagemDoPacote(r: ResumoPacote, o: { comoLink: boolean; validade?: string; tamanho: string }): string {
  const nfe = r.nfeEmitidas ?? 0;
  const notas = r.nfseEmitidas + nfe + r.nfseRecebidas + r.nfeRecebidas;
  const partes = [
    `<p>${notas === 0 ? "Nenhuma nota no mês." : `${notas} ${notas === 1 ? "nota" : "notas"}: ${r.nfseEmitidas} NFS-e emitidas, ${nfe ? `${nfe} NF-e emitidas, ` : ""}${r.nfseRecebidas} NFS-e recebidas e ${r.nfeRecebidas} NF-e recebidas.`}</p>`,
    o.comoLink
      ? `<p>O arquivo tem ${o.tamanho} e por isso vai pelo botão abaixo, que vale até ${o.validade}.</p>`
      : `<p>O arquivo segue em anexo (${o.tamanho}).</p>`,
  ];
  if (r.canceladasNoMes) {
    partes.push(`<p>${r.canceladasNoMes === 1 ? "Uma nota de mês anterior foi cancelada" : `${r.canceladasNoMes} notas de meses anteriores foram canceladas`} neste mês: pasta canceladas-no-mes.</p>`);
  }
  if (r.avisos?.length) {
    partes.push(`<p>${r.avisos.length === 1 ? "Um ponto" : `${r.avisos.length} pontos`} a conferir antes de fechar; a lista está no LEIA-ME do pacote.</p>`);
  }
  if (r.pendencias.length) {
    partes.push(`<p>${r.pendencias.length === 1 ? "Um arquivo ficou" : `${r.pendencias.length} arquivos ficaram`} de fora; a lista está no LEIA-ME do pacote.</p>`);
  }
  return partes.join("");
}

/** A situação do envio pelos e-mails que saíram */
export function situacaoDosEnvios(ok: number, total: number): SituacaoPacote {
  if (total > 0 && ok === total) return "ENVIADO";
  return ok > 0 ? "PARCIAL" : "FALHOU";
}

export interface EnvioPacoteTela {
  id: string;
  mes: string;
  situacao: SituacaoPacote;
  destinatarios: string[];
  notas: number;
  arquivos: number;
  tamanho: number;
  comoLink: boolean;
  expiraEm: string | null;
  pendencias: number;
  erro: string | null;
  automatico: boolean;
  enviadoPor: string | null;
  criadoEm: string;
}

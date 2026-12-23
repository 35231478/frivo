/**
 * Saída dos dados (22/12): a exportação dos dados da empresa EM SEGUNDO PLANO, a parte pura. O administrador pede; o
 * servidor monta o ZIP sem o navegador esperar; quando fica pronto, o link para baixar vale VALIDADE_DIAS dias e cada
 * download fica registrado (quem, quando, de onde). Uma exportação por vez em cada empresa.
 */

export const VALIDADE_DIAS = 7;

/** LGPD: a exportação completa (lib/exportacao/completa), com salário e documento pessoal */
export const PARTE_COMPLETA = "completa";
export const ROTULO_COMPLETA = "Exportação completa";
/** O link dela vale menos que o da comum */
export const VALIDADE_COMPLETA_HORAS = 24;
/** A ⓘ do cartão da exportação completa */
export const DICA_COMPLETA =
  "Todas as tabelas da empresa em planilha, os anexos, as notas e os documentos dos colaboradores, com salário, folha e dados bancários. " +
  "Ficam de fora senhas, chaves de integração e certificados. Só quem gerou baixa o arquivo. Os outros administradores são avisados.";
/** O ZIP é guardado em partes deste tamanho (cada uma cabe na memória e numa linha do banco, se for o caso) */
export const TAMANHO_PARTE = 8 * 1024 * 1024;
/** Passou disto GERANDO, a função caiu no meio (o limite da Vercel é 300 s): conta como falha */
export const PRAZO_GERANDO_MS = 15 * 60_000;
/** O ZIP sem zip64 tem até 65.535 arquivos: as fotos passam disso só em empresa muito grande */
export const ARQUIVOS_MAX = 65_000;

export type SituacaoExportacao = "NA_FILA" | "GERANDO" | "PRONTA" | "FALHOU";
export type SituacaoNaTela = SituacaoExportacao | "VENCIDA" | "NA_HORA";

export const ROTULO_SITUACAO: Record<SituacaoNaTela, string> = {
  NA_FILA: "Na fila",
  GERANDO: "Gerando",
  PRONTA: "Pronta",
  FALHOU: "Não gerada",
  VENCIDA: "Link vencido",
  NA_HORA: "Baixada na hora",
};

export const MSG_JA_GERANDO = "Já há uma exportação sendo gerada. Espere ela terminar.";
export const MSG_CAIU = "A geração parou no meio (tempo esgotado). Gere de novo, por parte ou sem fotos.";
export const MSG_FOTOS_DEMAIS = "Fotos demais para um arquivo só. Gere sem fotos, ou por parte.";
export const MSG_VENCIDA = "O link desta exportação venceu. Gere outra.";
export const MSG_SO_QUEM_GEROU = "A exportação completa só pode ser baixada por quem a gerou.";
export const MSG_NAO_PRONTA = "Esta exportação ainda não está pronta.";

export interface LinhaExportacao {
  situacao: string | null;
  criadoEm: Date;
  iniciadaEm: Date | null;
  expiraEm: Date | null;
}

/** A situação que a tela mostra: a gravada, com o vencimento e a geração que caiu */
export function situacaoNaTela(e: LinhaExportacao, agora: Date): SituacaoNaTela {
  if (!e.situacao) return "NA_HORA";
  if (e.situacao === "PRONTA") return e.expiraEm && e.expiraEm > agora ? "PRONTA" : "VENCIDA";
  if (e.situacao === "NA_FILA" || e.situacao === "GERANDO") {
    const desde = (e.iniciadaEm ?? e.criadoEm).getTime();
    return agora.getTime() - desde > PRAZO_GERANDO_MS ? "FALHOU" : (e.situacao as SituacaoExportacao);
  }
  return "FALHOU";
}

/** Ainda trabalhando (a tela consulta de novo; não deixa pedir outra) */
export const emAndamento = (s: SituacaoNaTela) => s === "NA_FILA" || s === "GERANDO";

export const venceEm = (agora: Date, horas = VALIDADE_DIAS * 24) => new Date(agora.getTime() + horas * 3600_000);

/** A extensão da foto pela chave ("…/abc.png") ou pela data URL ("data:image/png;…"); sem pista, jpg */
export function extensaoDaFoto(valor: string | null | undefined): string {
  const v = valor ?? "";
  const m = /^data:image\/(jpeg|jpg|png|webp|gif)/i.exec(v) ?? /\.(jpe?g|png|webp|gif)$/i.exec(v);
  const e = (m?.[1] ?? "jpg").toLowerCase();
  return e === "jpeg" ? "jpg" : e;
}

/** Um pedaço seguro de nome de pasta ou arquivo ("OS 123/A" → "OS-123-A"); nunca "." nem ".." (não sai da pasta no ZIP) */
export function trechoDeNome(s: string | null | undefined, padrao: string): string {
  const t = (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 50).replace(/[-.]+$/, "");
  return t || padrao;
}

export interface ExportacaoTela {
  id: string;
  /** Quem pediu: a exportação completa só ele baixa */
  usuarioId: string;
  parte: string;
  comFotos: boolean;
  situacao: SituacaoNaTela;
  usuarioNome: string;
  criadoEm: string;
  concluidaEm: string | null;
  expiraEm: string | null;
  tamanhoBytes: number | null;
  arquivos: number | null;
  linhas: number | null;
  erro: string | null;
  avisos: string[];
  downloads: { usuarioNome: string; criadoEm: string }[];
}

import type { AlertaNota, BlocoNota, LinhaNota } from "@/lib/nfse/cidade";

/**
 * Situação da emissão de NFS-e onde as notas são emitidas (lacunas do Conta Azul, 22/12, linha 127): a central de
 * notas mostra se a emissão está liberada e, se não estiver, o que falta, com o botão que leva ao lugar certo de
 * Dados fiscais. Lê o mesmo bloco NFS-e de Dados fiscais (blocosDasNotas): nada novo é consultado no emissor.
 *  - trava a emissão: emissão desconfigurada ou recusada, certificado ausente ou vencido;
 *  - avisa sem travar: certificado vencendo, aviso automático recusado;
 *  - o aviso automático desligado não aparece aqui (é opcional: a situação atualiza ao abrir cada nota).
 */
export type NivelEmissao = "liberada" | "avisos" | "travada";
export interface PendenciaEmissao { id: string; titulo: string; estado: LinhaNota["estado"]; detalhe: string | null; acao: string; href: string; trava: boolean }
export interface SituacaoEmissao {
  nivel: NivelEmissao;
  titulo: string;
  pendencias: PendenciaEmissao[];
  /** Para a linha curta quando está tudo certo */
  certificadoAte: string | null;
}

export const TITULO_SITUACAO_EMISSAO: Record<NivelEmissao, string> = {
  liberada: "Emissão de NFS-e configurada",
  avisos: "Emissão de NFS-e configurada, com avisos",
  travada: "Emissão de NFS-e não liberada",
};

/** "#certificado-a1" vira o endereço de Dados fiscais com a âncora; links completos ficam como estão */
export const hrefNaConfig = (href: string, base: string) => (href.startsWith("#") ? `${base}${href}` : href);

export function situacaoDaEmissao(entrada: { alertas: AlertaNota[]; blocos: BlocoNota[] }, base: string): SituacaoEmissao {
  const linhas = entrada.blocos.find((b) => b.tipo === "NFSE")?.linhas ?? [];
  const por = (id: string) => linhas.find((l) => l.id === id);
  const pendencias: PendenciaEmissao[] = [];
  const emissao = por("emissao-nfse");
  if (emissao && emissao.estado !== "CONFIGURADO") {
    pendencias.push({ id: emissao.id, titulo: emissao.titulo, estado: emissao.estado, detalhe: emissao.detalhe, acao: emissao.acao ?? "Configurar", href: hrefNaConfig(emissao.href, base), trava: true });
  }
  const cert = por("certificado");
  if (cert && cert.estado !== "CONFIGURADO") {
    pendencias.push({ id: cert.id, titulo: cert.titulo, estado: cert.estado, detalhe: cert.detalhe, acao: cert.acao ?? "Atualizar certificado", href: hrefNaConfig(cert.href, base), trava: cert.estado !== "VENCENDO" });
  }
  const aviso = por("aviso");
  if (aviso && aviso.estado === "RECUSADO") {
    pendencias.push({ id: aviso.id, titulo: aviso.titulo, estado: aviso.estado, detalhe: aviso.detalhe, acao: aviso.acao ?? "Corrigir", href: hrefNaConfig(aviso.href, base), trava: false });
  }
  const nivel: NivelEmissao = pendencias.some((p) => p.trava) ? "travada" : pendencias.length ? "avisos" : "liberada";
  const validade = cert?.estado === "CONFIGURADO" ? cert.detalhe : null;
  return { nivel, titulo: TITULO_SITUACAO_EMISSAO[nivel], pendencias, certificadoAte: validade };
}

/**
 * NF-e de produto (PR7): "Configurações para a emissão da nota fiscal", no topo da aba NF-e da central de notas, em 3
 * passos (1. dados da empresa; 2. inscrição estadual e numeração; 3. certificado digital), cada um com o que falta e
 * o atalho para a tela onde se resolve, mais o aviso do credenciamento na SEFAZ. Só a regra: quem lê o banco é
 * central-nfe-server.ts. As mesmas conferências da emissão (pendenciasEmitenteNfe), resumidas por passo.
 */
import { formatarDocumento } from "@/lib/documento";
import { formatarData } from "@/lib/utils";
import { LINK_DADOS_FISCAIS, LINK_NFE_PRODUTO } from "@/lib/nfe/nota-nfe";
import { formatarSerieNfe } from "@/lib/nfe/serie-nfe";

export const LINK_DADOS_EMPRESA = "/configuracoes";

export const AVISO_SEFAZ = "A empresa precisa estar credenciada na SEFAZ do estado para emitir NF-e.";
export const DICA_SEFAZ = "O credenciamento é pedido no site da SEFAZ do estado, com o certificado digital. Sem ele, a SEFAZ rejeita a nota (emissor não habilitado).";

const REGIMES: Record<string, string> = { SIMPLES_NACIONAL: "Simples Nacional", MEI: "MEI" };

export interface DadosConfigNfe {
  /** status do emitente no PlugNotas (Dados fiscais): ATIVO = cadastrado */
  status: string;
  cnpj: string | null;
  regime: string | null;
  uf: string | null;
  inscricaoEstadual: string | null;
  /** a série que a emissão usa (homologação, ativa), se houver */
  serie: { serie: number; proximoNumero: number } | null;
  certificadoValidoAte: Date | null;
}

export interface PassoConfigNfe {
  id: "empresa" | "ie-numeracao" | "certificado";
  titulo: string;
  ok: boolean;
  /** Pronto: o resumo do que está configurado. Falta: o que falta, curto */
  texto: string;
  link: string;
  rotuloLink: string;
}

const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export function passosConfigNfe(d: DadosConfigNfe, agora: Date = new Date()): PassoConfigNfe[] {
  const uf = (d.uf ?? "").trim().toUpperCase();
  const empresa: PassoConfigNfe = (() => {
    const base = { id: "empresa" as const, titulo: "Dados da empresa", link: LINK_DADOS_FISCAIS, rotuloLink: "Abrir Dados fiscais" };
    if (d.status !== "ATIVO" || !d.cnpj) return { ...base, ok: false, texto: "A empresa ainda não está ativa como emitente." };
    if (!d.regime) return { ...base, ok: false, texto: "Falta o regime tributário." };
    if (!REGIMES[d.regime]) return { ...base, ok: false, texto: "Nesta fase a NF-e sai só para o Simples Nacional." };
    if (!/^[A-Z]{2}$/.test(uf)) return { ...base, ok: false, texto: "Falta a UF do emitente." };
    return { ...base, ok: true, texto: `CNPJ ${formatarDocumento(d.cnpj)} · ${REGIMES[d.regime]} · ${uf}` };
  })();

  const ieNumeracao: PassoConfigNfe = (() => {
    const base = { id: "ie-numeracao" as const, titulo: "Inscrição estadual e numeração" };
    const ie = digitos(d.inscricaoEstadual);
    if (!ie) return { ...base, ok: false, texto: "Falta a inscrição estadual.", link: LINK_DADOS_EMPRESA, rotuloLink: "Abrir Dados da empresa" };
    if (!d.serie) return { ...base, ok: false, texto: "Falta a série da NF-e.", link: LINK_NFE_PRODUTO, rotuloLink: "Abrir NF-e de produto" };
    return {
      ...base, ok: true, link: LINK_NFE_PRODUTO, rotuloLink: "Abrir NF-e de produto",
      texto: `IE ${ie} · Série ${formatarSerieNfe(d.serie.serie)}, próxima nota ${d.serie.proximoNumero}`,
    };
  })();

  const certificado: PassoConfigNfe = (() => {
    const base = { id: "certificado" as const, titulo: "Certificado digital", link: LINK_DADOS_FISCAIS, rotuloLink: "Abrir Dados fiscais" };
    if (!d.certificadoValidoAte) return { ...base, ok: false, texto: "Envie o certificado A1." };
    if (d.certificadoValidoAte.getTime() < agora.getTime()) return { ...base, ok: false, texto: `O certificado venceu em ${formatarData(d.certificadoValidoAte)}.` };
    return { ...base, ok: true, texto: `A1 válido até ${formatarData(d.certificadoValidoAte)}` };
  })();

  return [empresa, ieNumeracao, certificado];
}

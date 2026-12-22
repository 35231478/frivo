/**
 * Os bancos que emitem boleto pelo Frivo (docs/boletos/levantamento.md). Cada banco novo entra aqui e com o seu
 * adaptador; a tela de Integrações bancárias desenha um cartão por item. Regra pura (sem banco de dados).
 */
import type { TomStatus } from "@/components/ui/status-pill";
import { formatarData } from "@/lib/utils";

export type IdBancoCobranca = "INTER" | "ITAU";

export interface BancoCobranca {
  id: IdBancoCobranca;
  nome: string;
  /** Código COMPE: as contas do Frivo deste banco são as que podem receber o dinheiro do boleto */
  compe: string;
  /** false = o cartão aparece como "Em breve" (sem configuração) */
  disponivel: boolean;
  /**
   * O adaptador do banco está liberado: emite, consulta e testa a conexão. false = dá para salvar a configuração, mas
   * nada sai por este banco (um banco novo, enquanto o adaptador não existe)
   */
  emite: boolean;
}

export const BANCOS_COBRANCA: readonly BancoCobranca[] = [
  { id: "INTER", nome: "Banco Inter", compe: "077", disponivel: true, emite: true },
  { id: "ITAU", nome: "Itaú", compe: "341", disponivel: true, emite: true },
];

export const bancoCobranca = (id: string | null | undefined): BancoCobranca | null => BANCOS_COBRANCA.find((b) => b.id === id) ?? null;

export type CodigoSituacaoBanco = "CONECTADO" | "PENDENTE" | "ERRO" | "AGUARDANDO";

export interface SituacaoBanco {
  codigo: CodigoSituacaoBanco;
  texto: "Conectado" | "Pendente" | "Erro" | "Configurado";
  tom: TomStatus;
  /** O porquê de Pendente/Erro (curto, para o cartão); null em Conectado */
  motivo: string | null;
  /** Conectado com algo para olhar (certificado vencendo); null = nada */
  alerta: string | null;
}

export interface EstadoIntegracao {
  /** Existe algo salvo */
  configurada: boolean;
  ativo: boolean;
  /** O que falta para conectar (nomes dos campos) */
  faltas: string[];
  ultimoErro: string | null;
  certificado: { validoAte: Date; dias: number; vencido: boolean; vencendo: boolean } | null;
  /** O adaptador do banco está liberado (BancoCobranca.emite); false = configuração completa fica "Configurado" */
  emite?: boolean;
}

/** Conectado / Pendente / Erro de uma integração, com o motivo */
export function situacaoDoBanco(e: EstadoIntegracao): SituacaoBanco {
  const pendente = (motivo: string): SituacaoBanco => ({ codigo: "PENDENTE", texto: "Pendente", tom: "atencao", motivo, alerta: null });
  const erro = (motivo: string): SituacaoBanco => ({ codigo: "ERRO", texto: "Erro", tom: "atrasado", motivo, alerta: null });
  if (!e.configurada) return pendente("Não configurado");
  if (e.faltas.length) return pendente(`Falta ${juntar(e.faltas)}`);
  if (e.certificado?.vencido) return erro(`Certificado vencido em ${formatarData(e.certificado.validoAte)}`);
  // Tudo salvo, mas o banco ainda não emite pelo Frivo: nada a ligar nem a testar
  if (e.emite === false) return { codigo: "AGUARDANDO", texto: "Configurado", tom: "previsto", motivo: "Emissão por este banco em breve", alerta: null };
  if (!e.ativo) return pendente("Desligado");
  if (e.ultimoErro) return erro(e.ultimoErro);
  const c = e.certificado;
  const alerta = c?.vencendo ? (c.dias === 0 ? "Certificado vence hoje" : `Certificado vence em ${c.dias} ${c.dias === 1 ? "dia" : "dias"}`) : null;
  return { codigo: "CONECTADO", texto: "Conectado", tom: "ok", motivo: null, alerta };
}

/** "a, b e c" */
export function juntar(itens: string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/**
 * O que falta na integração do Inter para conectar: as mesmas peças que carregarConfigInter exige para emitir. A conta
 * corrente é opcional no Inter (vazia vale, como sempre valeu): só não pode ser outra coisa que dígitos.
 */
export function faltasDoInter(i: { clientId?: string | null; temSecret: boolean; temCertificado: boolean; temChave: boolean; contaCorrente?: string | null }): string[] {
  const f: string[] = [];
  if (!i.clientId?.trim()) f.push("Client ID");
  if (!i.temSecret) f.push("Client Secret");
  if (!i.temCertificado) f.push("certificado");
  if (!i.temChave) f.push("chave privada");
  const conta = (i.contaCorrente ?? "").trim();
  if (conta && !/^\d+$/.test(conta)) f.push("conta corrente só com números");
  return f;
}

/**
 * O que falta na integração do Itaú: as credenciais da aplicação (Client ID e Secret), o certificado e a chave (mTLS)
 * e o beneficiário (agência, conta com dígito e carteira). Agência, conta e carteira só com números.
 */
export function faltasDoItau(i: {
  clientId?: string | null; temSecret: boolean; temCertificado: boolean; temChave: boolean;
  agencia?: string | null; conta?: string | null; carteira?: string | null;
}): string[] {
  const f: string[] = [];
  if (!i.clientId?.trim()) f.push("Client ID");
  if (!i.temSecret) f.push("Client Secret");
  if (!i.temCertificado) f.push("certificado");
  if (!i.temChave) f.push("chave privada");
  for (const [nome, v] of [["agência", i.agencia], ["conta", i.conta], ["carteira", i.carteira]] as const) {
    const x = (v ?? "").trim();
    if (!x) f.push(nome);
    else if (!/^\d+$/.test(x)) f.push(`${nome} só com números`);
    // O beneficiário no Itaú: agência de 4 números; conta de 5 e o dígito (docs/boletos/itau/README.md)
    else if (nome === "agência" && x.length > 4) f.push("agência com até 4 números");
    else if (nome === "conta" && (x.length < 2 || x.length > 6)) f.push("conta com até 5 números e o dígito");
  }
  return f;
}

/** O nome do banco do boleto na tela ("ITAU" → Itaú; vazio ou INTER → Banco Inter, como sempre) */
export function rotuloBancoDoBoleto(boletoBanco: string | null | undefined): string {
  return boletoBanco === "ITAU" ? "Itaú" : "Banco Inter";
}

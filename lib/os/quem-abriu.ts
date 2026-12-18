/**
 * QA-24 / QA-31: QUEM ABRIU a OS e POR ONDE, num lugar só.
 *
 * O chamado do QR e o do portal gravam como `criadoPor` um usuário da empresa (o registro exige um), mas quem pediu
 * foi o cliente. A OS guarda o canal (`canalAbertura`) e o nome de quem pediu (`solicitanteNome`); a central da OS
 * mostra "Aberta por Ana (QR Code)" e a etiqueta "Chamado pelo QR", e o histórico põe o solicitante como autor dos
 * registros de abertura. OS aberta pela equipe (manual, recorrente, WhatsApp) continua com o usuário que abriu.
 *
 * Função pura: as rotas gravam com as constantes daqui e as telas só desenham.
 */

import { ACAO_EMERGENCIA } from "@/lib/os/aceite";

export type CanalAbertura = "QR_CODE" | "PORTAL";

/** As ações do histórico gravadas na abertura feita pelo cliente: o autor delas é o solicitante. */
export const ACAO_CHAMADO_QR = "Chamado aberto via QR Code";
export const ACAO_ORCAMENTO_QR = "Orçamento solicitado via QR Code";
export const ACAO_CHAMADO_PORTAL = "Chamado aberto pelo portal";
/** A emergência declarada no portal também é do cliente (lib/os/aceite). */
export const ACOES_ABERTURA_CLIENTE: readonly string[] = [ACAO_CHAMADO_QR, ACAO_ORCAMENTO_QR, ACAO_CHAMADO_PORTAL, ACAO_EMERGENCIA];

const ROTULO_CANAL: Record<CanalAbertura, string> = { QR_CODE: "QR Code", PORTAL: "portal" };

export interface DadosAbertura {
  origem?: string | null;
  canalAbertura?: string | null;
  solicitanteNome?: string | null;
  /** O contato do cliente que abriu (portal logado, ou QR com o e-mail de um contato) */
  contatoOrigem?: { nome?: string | null } | null;
  criadoPor?: { nome?: string | null } | null;
}

/** O canal do cliente, quando a OS veio dele. Chamado do cliente anterior ao campo conta como portal. */
export function canalDoCliente(d: DadosAbertura): CanalAbertura | null {
  if (d.canalAbertura === "QR_CODE" || d.canalAbertura === "PORTAL") return d.canalAbertura;
  return d.origem === "PORTAL_CLIENTE" ? "PORTAL" : null;
}

/** "Ana (QR Code)", "Júlia (portal)"; aberta pela equipe: o nome de quem abriu. */
export function quemAbriu(d: DadosAbertura): string | null {
  const canal = canalDoCliente(d);
  if (!canal) return d.criadoPor?.nome?.trim() || null;
  return `${nomeDoSolicitante(d) ?? "Cliente"} (${ROTULO_CANAL[canal]})`;
}

/** O nome de quem pediu (digitado no QR ou o contato do portal); nulo quando não se sabe. Nunca o gestor. */
export function nomeDoSolicitante(d: DadosAbertura): string | null {
  return d.solicitanteNome?.trim() || d.contatoOrigem?.nome?.trim() || null;
}

/** A etiqueta do cabeçalho: "Chamado pelo QR", "Chamado do portal", "Chamado do WhatsApp"; nula = aberta pela equipe. */
export function rotuloOrigemChamado(d: DadosAbertura): string | null {
  if (d.origem === "WHATSAPP") return "Chamado do WhatsApp";
  const canal = canalDoCliente(d);
  return canal === "QR_CODE" ? "Chamado pelo QR" : canal === "PORTAL" ? "Chamado do portal" : null;
}

/** O histórico do cliente: "Cliente abriu a OS-12 pelo QR Code" ou "… pelo portal"; nulo = não veio do cliente. */
export function tituloAberturaCliente(rotuloOs: string, d: DadosAbertura): string | null {
  const canal = canalDoCliente(d);
  return canal ? `Cliente abriu a ${rotuloOs} pelo ${ROTULO_CANAL[canal]}` : null;
}

/** O autor de um registro do histórico: o solicitante nos registros de abertura feitos pelo cliente. */
export function autorDoRegistro(acao: string, usuario: string | null | undefined, d: DadosAbertura): string | null {
  if (ACOES_ABERTURA_CLIENTE.includes(acao) && canalDoCliente(d)) return quemAbriu(d);
  return usuario?.trim() || null;
}

/**
 * Acessos por local (#607, item h): o contato que a pessoa digitou no QR sem login (telefone e e-mail, nessa ordem),
 * para o campo próprio da OS. Logado no portal: nulo (o contato já é conhecido pela ficha). Nada digitado: nulo.
 */
export function contatoDigitadoNoQr(d: { telefone?: string | null; email?: string | null }, logado: boolean): string | null {
  if (logado) return null;
  const partes = [d.telefone?.trim(), d.email?.trim()].filter(Boolean);
  return partes.length ? partes.join(" · ").slice(0, 200) : null;
}

/** O telefone para ligar, quando o contato digitado começa por ele (só os dígitos; nulo sem telefone) */
export function telefoneDoContato(contato: string | null | undefined): string | null {
  const primeiro = contato?.split(" · ")[0] ?? "";
  if (primeiro.includes("@")) return null;
  const digitos = primeiro.replace(/\D/g, "");
  return digitos.length >= 8 ? digitos : null;
}

/**
 * Ciclo do orçamento — regra pura (tela, lista, link público e servidor usam a mesma):
 *
 *   Rascunho → Enviado → Visualizado → Aprovado / Recusado / Vencido   (+ Cancelado, Convertido)
 *
 * O status GRAVADO continua o de sempre (RASCUNHO, ENVIADO, APROVADO, REPROVADO, CANCELADO,
 * CONVERTIDA). "Visualizado" e "Vencido" (chave EXPIRADO) são DERIVADOS de um orçamento ENVIADO:
 *  - Visualizado: o cliente abriu o link (visualizadoEm);
 *  - Vencido: passou o dia da validade (dia civil, Brasília) sem resposta.
 * Assim nada do que já filtra por ENVIADO (lembretes, aprovação, ações em massa) muda, e "Vencido"
 * é sempre exato (não depende de uma rotina rodar).
 */
import { diaCivilPassou, inicioHojeBR } from "@/lib/fuso";
import { travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";

export type EtapaCiclo =
  | "RASCUNHO" | "ENVIADO" | "VISUALIZADO" | "APROVADO" | "RECUSADO" | "EXPIRADO" | "CANCELADO" | "CONVERTIDO";

export const ETAPAS_CICLO: EtapaCiclo[] = ["RASCUNHO", "ENVIADO", "VISUALIZADO", "APROVADO", "RECUSADO", "EXPIRADO", "CANCELADO", "CONVERTIDO"];

export const LABELS_ETAPA: Record<EtapaCiclo, string> = {
  RASCUNHO: "Rascunho",
  ENVIADO: "Enviado",
  VISUALIZADO: "Visualizado",
  APROVADO: "Aprovado",
  RECUSADO: "Recusado",
  // "Vencido" (e não expirado): o par natural de "Validade"/"Válido até", o termo do comércio para o
  // cliente final e o mesmo do card "Vencidos" e do lembrete ("vence em X dias"). A chave segue EXPIRADO.
  EXPIRADO: "Vencido",
  CANCELADO: "Cancelado",
  CONVERTIDO: "Convertido",
};

/** O nome da etapa na tela: a venda concorda no feminino ("Aprovada") */
export function rotuloEtapa(etapa: EtapaCiclo, venda = false): string {
  return venda ? LABELS_ETAPA[etapa].replace(/o$/, etapa === "RASCUNHO" ? "o" : "a") : LABELS_ETAPA[etapa];
}

/** Pílula de cada etapa (tokens da identidade: neutro, acento, OK, atenção, atrasado) */
export const CLASSE_ETAPA: Record<EtapaCiclo, string> = {
  RASCUNHO: "badge-orc-rascunho",
  ENVIADO: "badge-orc-enviado",
  VISUALIZADO: "badge-base bg-acento-claro text-acento",
  APROVADO: "badge-orc-aprovado",
  RECUSADO: "badge-orc-reprovado",
  EXPIRADO: "badge-base bg-atencao-claro text-atencao-texto",
  CANCELADO: "badge-orc-cancelado",
  CONVERTIDO: "badge-base bg-primary-50 text-primary-700",
};

export interface OrcamentoCiclo {
  status: string;
  validadeEm?: Date | string | null;
  criadoEm?: Date | string | null;
  enviadoEm?: Date | string | null;
  visualizadoEm?: Date | string | null;
  visualizacoes?: number | null;
  assinadoEm?: Date | string | null;
  assinadoPor?: string | null;
  aprovadoIp?: string | null;
  /** Acessos por local (#607, item f): o nome do contato do portal com que o cliente aprovou */
  aprovadoPeloPortal?: string | null;
  recusadoEm?: Date | string | null;
  recusadoPor?: string | null;
  recusaMotivo?: string | null;
}

/** Etapa do ciclo que a tela mostra, a partir do status gravado e das datas. */
export function etapaCiclo(o: OrcamentoCiclo, agora: Date = new Date()): EtapaCiclo {
  switch (o.status) {
    case "RASCUNHO": return "RASCUNHO";
    case "APROVADO": return "APROVADO";
    case "REPROVADO": return "RECUSADO";
    case "CANCELADO": return "CANCELADO";
    case "CONVERTIDA": return "CONVERTIDO";
    case "ENVIADO":
      if (diaCivilPassou(o.validadeEm ?? null, agora)) return "EXPIRADO";
      return o.visualizadoEm ? "VISUALIZADO" : "ENVIADO";
    default: return "RASCUNHO";
  }
}

/** O cliente ainda pode aprovar ou recusar pelo link (enviado e dentro da validade). */
export function podeResponder(o: OrcamentoCiclo, agora: Date = new Date()): boolean {
  return o.status === "ENVIADO" && !diaCivilPassou(o.validadeEm ?? null, agora);
}

/**
 * O ciclo recomeça: o orçamento voltou a Rascunho (Reabrir, editar o enviado, ajuste pedido) ou o recusado saiu de novo. O
 * envio, as visualizações, a resposta já vista e os lembretes eram da versão anterior; a linha do tempo guarda o histórico.
 * Sem limpar a resposta vista, a aprovação da versão nova não chega ao sino; sem zerar os lembretes, ela não é lembrada.
 */
export const CICLO_RECOMECA = { enviadoEm: null, visualizadoEm: null, visualizacoes: 0, respostaVistaEm: null, totalLembretes: 0, lembreteEnviadoEm: null, retornoEm: null, retornoNota: null } as const;

export const MSG_ENVIO_ENCERRADO = "Orçamento já encerrado, não é possível reenviar";
export const MSG_ENVIO_VENCIDO = "A validade deste orçamento já venceu. Volte para rascunho, ajuste a validade e envie de novo.";
/** Já em Rascunho (reaberto, ou nunca enviado): não manda "voltar para rascunho" */
export const MSG_ENVIO_VENCIDO_RASCUNHO = "A validade deste orçamento já venceu. Ajuste a validade e envie de novo.";
export const msgEnvioVencido = (status: string) => (status === "RASCUNHO" ? MSG_ENVIO_VENCIDO_RASCUNHO : MSG_ENVIO_VENCIDO);

/**
 * Por que a proposta não pode ser enviada agora (null = pode): encerrado (aprovado, cancelado,
 * convertido), desconto à espera de aprovação ou validade vencida. A rota de envio e os ícones da lista usam a mesma regra. A venda aprovada
 * (com a data da venda) vai ao cliente como pedido de venda, sem mudar de situação.
 */
export function bloqueioEnvio(o: OrcamentoCiclo & { dataVenda?: Date | null; descontoAprovacao?: string | null }, agora: Date = new Date()): string | null {
  if (o.status === "APROVADO" && o.dataVenda) return null;
  if (o.status === "APROVADO" || o.status === "CANCELADO" || o.status === "CONVERTIDA") return MSG_ENVIO_ENCERRADO;
  const desconto = travaDoDesconto(o);
  if (desconto) return desconto;
  if (diaCivilPassou(o.validadeEm ?? null, agora)) return msgEnvioVencido(o.status);
  return null;
}

/** Dia seguinte ao último dia da validade (quando virou "Vencido"), como dia civil "AAAA-MM-DD". */
function diaSeguinte(d: Date | string): Date {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate() + 1));
}

export interface MarcoCiclo {
  etapa: EtapaCiclo | "CRIADO";
  rotulo: string;
  em: Date;
  /** Quem / de onde / por quê (texto curto) */
  detalhe: string | null;
}

/**
 * Os marcos com data de cada transição, em ordem: criado, enviado, visualizado (com quantas vezes),
 * aprovado (por quem, IP) ou recusado (por quem, motivo) ou expirado (dia em que venceu).
 */
export function marcosCiclo(o: OrcamentoCiclo, agora: Date = new Date()): MarcoCiclo[] {
  const m: MarcoCiclo[] = [];
  const d = (v: Date | string | null | undefined) => (v ? new Date(v) : null);
  const criado = d(o.criadoEm);
  if (criado) m.push({ etapa: "CRIADO", rotulo: "Criado", em: criado, detalhe: null });
  const enviado = d(o.enviadoEm);
  if (enviado) m.push({ etapa: "ENVIADO", rotulo: "Enviado", em: enviado, detalhe: null });
  const visto = d(o.visualizadoEm);
  if (visto) {
    const n = o.visualizacoes ?? 0;
    m.push({ etapa: "VISUALIZADO", rotulo: "Visualizado pelo cliente", em: visto, detalhe: n > 1 ? `aberto ${n} vezes` : null });
  }
  const aprovado = d(o.assinadoEm);
  if (aprovado && (o.status === "APROVADO" || o.status === "CONVERTIDA")) {
    m.push({ etapa: "APROVADO", rotulo: "Aprovado", em: aprovado, detalhe: [o.assinadoPor, o.aprovadoPeloPortal && `pelo portal, acesso de ${o.aprovadoPeloPortal}`, o.aprovadoIp && `IP ${o.aprovadoIp}`].filter(Boolean).join(" · ") || null });
  }
  const recusado = d(o.recusadoEm);
  if (recusado && o.status === "REPROVADO") {
    m.push({ etapa: "RECUSADO", rotulo: "Recusado", em: recusado, detalhe: [o.recusadoPor, o.recusaMotivo && `“${o.recusaMotivo}”`].filter(Boolean).join(" · ") || null });
  }
  if (etapaCiclo(o, agora) === "EXPIRADO" && o.validadeEm) {
    m.push({ etapa: "EXPIRADO", rotulo: "Vencido (passou da validade sem resposta)", em: diaSeguinte(o.validadeEm), detalhe: null });
  }
  return m.sort((a, b) => a.em.getTime() - b.em.getTime());
}

/** Data da etapa atual (para a coluna "desde" da lista). */
export function dataDaEtapa(o: OrcamentoCiclo, agora: Date = new Date()): Date | null {
  const e = etapaCiclo(o, agora);
  const ultimo = [...marcosCiclo(o, agora)].reverse().find((m) => m.etapa === e);
  return ultimo?.em ?? null;
}

/**
 * Filtro da lista pela etapa: o `where` do Prisma para cada uma (Visualizado/Vencido/Enviado
 * dependem das datas). `hoje` = início do dia civil de hoje (gravado como meia-noite UTC).
 */
export function whereEtapa(etapa: string, hoje: Date): Record<string, unknown> | null {
  const naValidade = { OR: [{ validadeEm: null }, { validadeEm: { gte: hoje } }] };
  switch (etapa) {
    case "RASCUNHO": return { status: "RASCUNHO" };
    case "APROVADO": return { status: "APROVADO" };
    case "RECUSADO": return { status: "REPROVADO" };
    case "CANCELADO": return { status: "CANCELADO" };
    case "CONVERTIDO": return { status: "CONVERTIDA" };
    case "EXPIRADO": return { status: "ENVIADO", validadeEm: { lt: hoje } };
    case "VISUALIZADO": return { AND: [{ status: "ENVIADO", visualizadoEm: { not: null } }, naValidade] };
    case "ENVIADO": return { AND: [{ status: "ENVIADO", visualizadoEm: null }, naValidade] };
    default: return null;
  }
}

/** O prazo do aviso "vence em X dias" sem configuração de lembretes na empresa (o padrão de EmailConfig) */
export const DIAS_ORCAMENTO_VENCENDO_PADRAO = 3;

/** O valor do filtro na URL da lista de orçamentos (`?validade=vencendo`) */
export const FILTRO_VENCENDO = "vencendo";

/**
 * `?semResposta=7` na lista (24/12): enviados há 7 ou 15 dias ou mais que o cliente ainda não respondeu, inclusive os que
 * venceram nesse meio-tempo. Conta em dias do calendário de Brasília, desde o último envio.
 */
export const PRAZOS_SEM_RESPOSTA = [7, 15] as const;
export type PrazoSemResposta = (typeof PRAZOS_SEM_RESPOSTA)[number];
export const lerSemResposta = (v: string | null | undefined): PrazoSemResposta | null => PRAZOS_SEM_RESPOSTA.find((d) => String(d) === v) ?? null;
/** O orçamento parado do Início: o primeiro prazo da lista */
export const DIAS_ORCAMENTO_PARADO: PrazoSemResposta = 7;
export const hrefSemResposta = (dias: PrazoSemResposta) => `/orcamentos?semResposta=${dias}&periodo=todos`;
export const whereSemResposta = (dias: PrazoSemResposta, agora: Date) => ({ status: "ENVIADO" as const, enviadoEm: { lt: inicioHojeBR(agora, 1 - dias) } });

/** `?faturar=1` na lista de orçamentos: os aprovados ainda sem fatura (o "A faturar" do Painel financeiro) */
export const FILTRO_A_FATURAR = "1";
/** A lista do "A faturar" do Painel: todo o período, porque o orçamento conta seja qual for o mês em que foi criado */
export const HREF_A_FATURAR = `/orcamentos?faturar=${FILTRO_A_FATURAR}&periodo=todos`;

/**
 * Orçamento VENCENDO (painel de pendências, sino e `?validade=vencendo`): enviado, ainda sem resposta,
 * com a validade de hoje até `dias` à frente (dia civil; o que vence hoje ainda vale hoje). O prazo é o
 * mesmo do lembrete de e-mail "vence em X dias" (EmailConfig.diasLembreteOrcamentoVencendo).
 */
export function whereOrcamentoVencendo(hoje: Date, dias: number) {
  return { status: "ENVIADO" as const, validadeEm: { gte: hoje, lte: new Date(hoje.getTime() + dias * 86_400_000) } };
}

/**
 * Transições que a EQUIPE pode fazer pelo PUT `{ status }` (destino ← origens). Aprovar é só do
 * cliente pelo link (com assinatura); Convertida, só pela conversão; Rascunho volta pelo "Reabrir".
 */
export const TRANSICOES_EQUIPE: Record<string, string[]> = {
  ENVIADO: ["RASCUNHO", "ENVIADO", "REPROVADO"],
  REPROVADO: ["ENVIADO"],
  RASCUNHO: ["ENVIADO", "REPROVADO"],
  CANCELADO: ["RASCUNHO", "ENVIADO", "APROVADO", "REPROVADO"],
};

export function podeMudarStatus(de: string, para: string): boolean {
  return !!TRANSICOES_EQUIPE[para]?.includes(de);
}

// ───────────────────────── Aceite / recusa no link público ─────────────────────────

/** IP de quem respondeu: o 1º do X-Forwarded-For (proxy da Vercel) ou o X-Real-IP; curto e sem lixo. */
export function ipDaRequisicao(h: { get(nome: string): string | null }): string | null {
  const bruto = h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "";
  const ip = bruto.trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : null;
}

/**
 * Robôs que abrem o link sozinhos (prévia do WhatsApp/Telegram/Slack, antivírus do e-mail,
 * buscadores): não contam como "Visualizado" — só uma pessoa abrindo conta.
 */
export function ehRobo(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true;
  return /bot|crawler|spider|preview|whatsapp|facebookexternalhit|slack|telegram|discord|skypeuri|linkedin|google-safety|proofpoint|mimecast|barracuda|curl|wget|python-requests|headless/i.test(userAgent);
}

/**
 * A página do link foi aberta por uma pessoa: nem robô, nem pré-carregamento (prefetch), nem a
 * cópia que o app (service worker) busca sozinho para guardar offline — essas vêm sem
 * `Sec-Fetch-Dest: document`. Navegador antigo sem o cabeçalho conta.
 */
export function ehAberturaDaPagina(h: { get(nome: string): string | null }): boolean {
  if (ehRobo(h.get("user-agent"))) return false;
  const destino = h.get("sec-fetch-dest");
  if (destino && destino !== "document") return false;
  return !/prefetch|prerender/i.test(`${h.get("sec-purpose") ?? ""} ${h.get("purpose") ?? ""}`);
}

export const MOTIVO_RECUSA_MIN = 3;
export const MOTIVO_RECUSA_MAX = 1000;

/** Motivos rápidos da recusa (o cliente pode escrever o seu). */
export const MOTIVOS_RECUSA = [
  "Preço acima do orçado",
  "Prazo não atende",
  "Optamos por outro fornecedor",
  "Serviço adiado ou cancelado",
] as const;

// ───────────────────────── Linha do tempo (eventos) ─────────────────────────

export const ROTULO_EVENTO: Record<string, string> = {
  ENVIADO: "Marcado como enviado",
  ENVIADO_EMAIL: "Enviado por e-mail",
  ENVIADO_WHATSAPP: "Link enviado por WhatsApp",
  LINK_COPIADO: "Link copiado",
  LEMBRETE_EMAIL: "Lembrete enviado por e-mail",
  RETORNO: "Próximo retorno",
  RETORNO_WHATSAPP: "WhatsApp aberto para o retorno",
  VISUALIZADO: "Cliente abriu o link",
  APROVADO: "Aprovado pelo cliente",
  RECUSADO: "Recusado pelo cliente",
  // PC2-13: o cliente pediu ajuste pelo link (o orçamento voltou para rascunho), com quem pediu e o comentário
  AJUSTE_PEDIDO: "Ajuste pedido pelo cliente",
  STATUS: "Situação alterada",
  // Auditoria: o total mudou numa edição, com o antes e o depois no detalhe
  VALOR: "Valor alterado",
  // Uma edição: cada campo que mudou, com o antes e o depois (lib/orcamentos/historico-campos)
  CAMPOS: "Campos alterados",
  EDITADO: "Orçamento editado",
  OS_GERADA: "OS gerada",
  // Parte 18d: o que a aprovação gerou sozinha (OS e cobrança) ou por que não gerou (lib/orcamentos/aprovado-server.ts)
  APROVADO_AUTOMATICO: "Gerado na aprovação",
  FATURADO: "Faturado",
  // Leva G: preço que veio da tabela do cliente alterado por quem tem a permissão, com o motivo no detalhe
  PRECO_TABELA: "Preço de tabela alterado",
  VENDEDOR: "Vendedor trocado",
  // Limite de desconto do perfil (lib/orcamentos/aprovacao-desconto)
  DESCONTO_PEDIDO: "Desconto enviado para aprovação",
  DESCONTO_APROVADO: "Desconto aprovado",
  DESCONTO_RECUSADO: "Desconto recusado",
  DESCONTO_LIBERADO: "Desconto voltou ao limite",
  // Venda aprovada editada (sem nota e sem recebimento) e orçamento aprovado que virou venda
  VENDA_EDITADA: "Venda editada",
  VENDA_CRIADA: "Venda criada",
  // Parte 18e: marcadores e contratante, com o antes e o depois no detalhe
  MARCADORES: "Marcadores alterados",
  CONTRATANTE: "Contratante alterado",
  // Frente F, item 1: clonar orçamento (no novo, de onde veio; no original, para onde foi a cópia)
  COPIA: "Criado como cópia",
  COPIADO: "Copiado",
  // Frivo IA, Fase 3 (item 6): ajuste pedido na conversa e aplicado pela pessoa; desfeito; versão restaurada
  AJUSTE_IA: "Ajuste aplicado",
  AJUSTE_IA_DESFEITO: "Ajuste desfeito",
  VERSAO_RESTAURADA: "Versão restaurada",
};

/**
 * PORTAL – RODADA 2 (B+C): o chamado do cliente com o TIPO DO PROBLEMA configurável e a URGÊNCIA COM CRITÉRIO.
 * Regra pura (servidor e navegador); quem lê e grava no banco é ./chamado-urgencia-server.
 *
 *  - Três urgências, cada uma com a definição à vista (o cliente escolhe sabendo o que quer dizer).
 *  - Urgente e Crítico pedem um MOTIVO de uma lista curta (um toque, configurável por empresa), mas nada trava o envio.
 *  - Cada tipo de problema pode sugerir a urgência (marcada no formulário, o cliente troca) e o tipo de OS (no aceite).
 *  - A prioridade da OS vem da urgência; no escritório, quem aceita pode reclassificar (fica no histórico).
 */

export const URGENCIAS = ["NORMAL", "URGENTE", "CRITICO"] as const;
export type UrgenciaCliente = (typeof URGENCIAS)[number];
export const NIVEIS_MOTIVO = ["URGENTE", "CRITICO"] as const;
export type NivelMotivo = (typeof NIVEIS_MOTIVO)[number];

export const ehUrgencia = (v: unknown): v is UrgenciaCliente => typeof v === "string" && (URGENCIAS as readonly string[]).includes(v);

/** O rótulo e a DEFINIÇÃO de cada urgência (decisão do especialista; o dono ajusta aqui se discordar) */
export const URGENCIA_INFO: Record<UrgenciaCliente, { rotulo: string; definicao: string }> = {
  NORMAL: { rotulo: "Normal", definicao: "Desconforto, o ambiente segue funcionando." },
  URGENTE: { rotulo: "Urgente", definicao: "Ambiente sem condição de uso ou equipamento parado." },
  CRITICO: { rotulo: "Crítico", definicao: "Risco a pessoas, a equipamentos sensíveis ou a produtos (CPD, laboratório, saúde, câmara fria)." },
};

/** A prioridade da OS que nasce da urgência do cliente (a mesma do portal desde sempre) */
export const PRIORIDADE_DA_URGENCIA: Record<UrgenciaCliente, "NORMAL" | "ALTA" | "CRITICO"> = {
  NORMAL: "NORMAL", URGENTE: "ALTA", CRITICO: "CRITICO",
};

/**
 * PC2-07: o caminho de volta, para o portal mostrar a prioridade da OS com as palavras que o cliente escolheu
 * ("Urgente", não "Alta"). Baixa e Normal são Normal; Alta e Urgente são Urgente; Crítico é Crítico.
 */
export function urgenciaDaPrioridade(prioridade: string | null | undefined): UrgenciaCliente {
  if (prioridade === "CRITICO") return "CRITICO";
  if (prioridade === "ALTA" || prioridade === "URGENTE") return "URGENTE";
  return "NORMAL";
}

/** A urgência pede motivo? (Normal não pede) */
export const pedeMotivo = (u: UrgenciaCliente): u is NivelMotivo => u === "URGENTE" || u === "CRITICO";

/**
 * A LISTA PADRÃO DE CLIMATIZAÇÃO, na ordem em que o cliente vê. `tipoOs` é a pista para achar o tipo de OS da empresa
 * pelo nome (cada empresa dá o nome que quer: "Corretiva", "Manutenção corretiva"…); sem achar, fica sem sugestão.
 */
export const TIPOS_PROBLEMA_PADRAO: readonly { nome: string; urgencia: UrgenciaCliente | null; tipoOs: "corretiva" | "limpeza" | "orcamento" | null }[] = [
  { nome: "Não gela / gela pouco", urgencia: "NORMAL", tipoOs: "corretiva" },
  { nome: "Não liga", urgencia: "URGENTE", tipoOs: "corretiva" },
  { nome: "Desliga sozinho", urgencia: "NORMAL", tipoOs: "corretiva" },
  { nome: "Vazando água / pingando", urgencia: "URGENTE", tipoOs: "corretiva" },
  { nome: "Barulho ou vibração", urgencia: "NORMAL", tipoOs: "corretiva" },
  { nome: "Mau cheiro", urgencia: "NORMAL", tipoOs: "limpeza" },
  { nome: "Código de erro no display", urgencia: "NORMAL", tipoOs: "corretiva" },
  { nome: "Controle remoto não funciona", urgencia: "NORMAL", tipoOs: "corretiva" },
  { nome: "Congelando / formando gelo", urgencia: "NORMAL", tipoOs: "corretiva" },
  { nome: "Disjuntor desarmando", urgencia: "URGENTE", tipoOs: "corretiva" },
  { nome: "Solicitar limpeza / higienização", urgencia: "NORMAL", tipoOs: "limpeza" },
  { nome: "Solicitar orçamento ou instalação", urgencia: "NORMAL", tipoOs: "orcamento" },
  { nome: "Outro (descreva)", urgencia: null, tipoOs: null },
];

/** Os motivos padrão de Urgente e de Crítico (curtos: o cliente marca com um toque) */
export const MOTIVOS_URGENCIA_PADRAO: readonly { nome: string; nivel: NivelMotivo }[] = [
  { nome: "Equipamento parado", nivel: "URGENTE" },
  { nome: "Sala sem condição de uso", nivel: "URGENTE" },
  { nome: "Vazamento sobre móveis ou equipamentos", nivel: "URGENTE" },
  { nome: "Atendimento ao público no local", nivel: "URGENTE" },
  { nome: "CPD / sala de servidores", nivel: "CRITICO" },
  { nome: "Laboratório ou área de saúde", nivel: "CRITICO" },
  { nome: "Câmara fria / produtos perecíveis", nivel: "CRITICO" },
  { nome: "Risco elétrico ou a pessoas", nivel: "CRITICO" },
];

export const normalizarNome = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const PISTA_TIPO_OS: Record<"corretiva" | "limpeza" | "orcamento", RegExp[]> = {
  corretiva: [/corretiv/],
  limpeza: [/higieniz/, /limpeza/],
  orcamento: [/orcament/, /visita tecnica/, /instalac/],
};

/** O tipo de OS da empresa que bate com a pista (o 1º, na ordem das pistas); sem nenhum, null */
export function tipoOsPelaPista(pista: keyof typeof PISTA_TIPO_OS | null, tipos: readonly { id: string; nome: string }[]): string | null {
  if (!pista) return null;
  for (const re of PISTA_TIPO_OS[pista]) {
    const t = tipos.find((x) => re.test(normalizarNome(x.nome)));
    if (t) return t.id;
  }
  return null;
}

/**
 * "Completar com a lista padrão": os tipos padrão que a empresa ainda NÃO tem (pelo nome, sem acento nem caixa;
 * inativos contam como "tem": quem inativou não quer de volta). Nunca mexe nos que existem.
 */
export function tiposPadraoQueFaltam(existentes: readonly { nome: string }[]) {
  const tem = new Set(existentes.map((e) => normalizarNome(e.nome)));
  return TIPOS_PROBLEMA_PADRAO.filter((t) => !tem.has(normalizarNome(t.nome)));
}

/** A urgência informada pelo cliente, como o escritório lê: "Urgente — Equipamento parado" */
export function textoUrgenciaCliente(urgencia: string | null | undefined, motivo: string | null | undefined): string | null {
  if (!ehUrgencia(urgencia)) return null;
  return [URGENCIA_INFO[urgencia].rotulo, (motivo ?? "").trim() || null].filter(Boolean).join(" — ");
}

/**
 * O que quem aceita fez com a urgência do cliente: null quando manteve (a prioridade é a que a urgência pede);
 * senão o texto do histórico ("Cliente informou Urgente — motivo; escritório classificou como Normal").
 */
export function reclassificacao(o: { urgenciaCliente: string | null | undefined; motivo?: string | null; prioridadeFinal: string; rotuloPrioridade: (p: string) => string }): string | null {
  if (!ehUrgencia(o.urgenciaCliente)) return null;
  if (PRIORIDADE_DA_URGENCIA[o.urgenciaCliente] === o.prioridadeFinal) return null;
  return `Cliente informou ${textoUrgenciaCliente(o.urgenciaCliente, o.motivo)}; escritório classificou como ${o.rotuloPrioridade(o.prioridadeFinal)}.`;
}

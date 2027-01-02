/**
 * NOTIFICAÇÕES PUSH (com o app fechado) — o catálogo e as regras PURAS (sem banco, sem Node): quem
 * pode receber cada tipo, a preferência de cada pessoa, os textos de cada notificação e o aparelho.
 * O servidor (lib/push/servidor) e as telas usam estas mesmas funções; os testes também.
 *
 * Dois públicos, como o sino (lib/alertas/sino):
 *  - TÉCNICO (modo técnico): só o que é DELE — as atividades em que está (responsável ou na composição);
 *  - ESCRITÓRIO: quem tem a permissão do destino, e nunca no modo técnico (nada da empresa inteira para
 *    o técnico).
 * Cada pessoa liga e desliga cada tipo (Perfil › Notificações). Sem preferência gravada, tudo ligado.
 */
import { contaEncerrada } from "@/lib/financeiro/boleto-problema";
import { pode, podeVerNotasRecebidas, type Permissoes } from "@/lib/permissoes";
import { podeAprovarDespesasCampo } from "@/lib/despesas-campo/acesso";
import { chaveDiaCivil, ehDiaCivil, horaBR } from "@/lib/fuso";
import { ehNotaBaixa } from "@/lib/alertas/sino";
import { ligadoComRegra, regraPara, type RegrasApp } from "@/lib/push/regras-app";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { rotuloDaOs } from "@/lib/os/rotulo";

export type TipoPush =
  | "OS_NOVA" | "OS_REAGENDADA" | "OS_CANCELADA" | "ATIVIDADE_ESQUECIDA" | "OS_COMENTARIO" | "ACEITE"
  | "DESPESA" | "SOLICITACAO_PORTAL" | "ORCAMENTO_RESPOSTA" | "ORCAMENTO_DESCONTO" | "FATURA_APROVADA" | "ESTOQUE_NEGATIVO" | "NOTA_CANCELADA" | "PEDIDO_CLIENTE" | "IMPEDIMENTO" | "VISITA_ASSUMIDA" | "VISITA_RESPOSTA" | "NAO_ENTROU" | "WHATSAPP_ALARME" | "OCORRENCIA" | "PAGAMENTO_RECEBIDO" | "CONTA_VENCE" | "IA_LIMITE" | "ASSINATURA" | "TESTE";

export interface QuemRecebe {
  permissoes: Permissoes | null | undefined;
  role?: string | null;
  /** Modo técnico (lib/tecnico/modo › emModoTecnico): só o que é dele, nada da empresa inteira */
  restrito: boolean;
  /** Ligado a um técnico do cadastro (mesmo e-mail): pode ter atividades "para você" mesmo fora do modo técnico */
  temTecnico?: boolean;
  /** "Exibir dados do cliente no app" desligado, no modo técnico: o aviso sai sem o nome do cliente nem o local */
  semCliente?: boolean;
}
/** O cliente (ou o local) no aviso desta pessoa: a mesma privacidade do app (lib/tecnico/cartao › aplicarPrivacidade) */
export const clienteNoAviso = <T,>(q: Pick<QuemRecebe, "semCliente">, valor: T): T | null => (q.semCliente ? null : valor);

export interface DefTipo {
  id: TipoPush;
  rotulo: string;
  /** O porquê, na ⓘ da preferência */
  dica: string;
  /** Pode receber este tipo? (permissão e escopo; o "é dele" de cada evento o servidor decide) */
  podeReceber: (q: QuemRecebe) => boolean;
}

const p = (q: QuemRecebe, modulo: string, acao: Parameters<typeof pode>[2]) => pode(q.permissoes, modulo, acao, q.role ?? undefined);
/** Tem atividades próprias (modo técnico, ou ligado a um técnico do cadastro) */
const tecnico = (q: QuemRecebe) => q.restrito || !!q.temTecnico;
const escritorio = (q: QuemRecebe) => !q.restrito;
/** As mesmas permissões do Resumo financeiro por e-mail: a pagar e a receber */
export const vePagar = (q: QuemRecebe) => p(q, "financeiro", "visualizar");
export const veReceber = (q: QuemRecebe) => p(q, "financeiro", "contasReceber");
const veOrdens = (q: QuemRecebe) => p(q, "ordens", "visualizar");
/** D1 (varredura do chat): quem atende um setor recebe o push do setor com Conversas, mesmo sem OS › Visualizar */
const veConversas = (q: QuemRecebe) => p(q, "conversas", "visualizar");

/** A ordem é a da tela de preferências. `TESTE` não aparece (é o botão "Enviar teste"). */
export const TIPOS_PUSH: DefTipo[] = [
  { id: "OS_NOVA", rotulo: "Nova OS atribuída", dica: "Atividade nova para o colaborador: cliente, data e hora. Tocar abre a OS no app.", podeReceber: tecnico },
  { id: "OS_REAGENDADA", rotulo: "OS reagendada", dica: "A data ou a hora de uma atividade mudou, ou ela passou para outro técnico.", podeReceber: tecnico },
  { id: "OS_CANCELADA", rotulo: "OS cancelada", dica: "Uma OS com atividade do colaborador foi cancelada.", podeReceber: tecnico },
  { id: "IMPEDIMENTO", rotulo: "Atividade pausada por impedimento", dica: "O técnico pausou a atividade por um impedimento (falta de peça, cliente ausente, acesso negado…). Pausa de almoço não avisa.", podeReceber: (q) => escritorio(q) && veOrdens(q) },
  { id: "VISITA_ASSUMIDA", rotulo: "Visita assumida por um colega", dica: "Pelo app, um técnico assumiu a visita de um colega da mesma equipe, ou a devolveu.", podeReceber: (q) => escritorio(q) && veOrdens(q) },
  { id: "VISITA_RESPOSTA", rotulo: "Resposta à confirmação da visita", dica: "O cliente confirmou a visita ou pediu outro dia pelo link. Para quem edita OS.", podeReceber: (q) => escritorio(q) && p(q, "ordens", "editar") },
  { id: "NAO_ENTROU", rotulo: "Registro do app que não entrou", dica: "O técnico fez o serviço sem sinal, e a OS foi cancelada ou mudou de técnico antes do envio. O motivo fica no histórico da OS.", podeReceber: (q) => escritorio(q) && veOrdens(q) },
  { id: "ATIVIDADE_ESQUECIDA", rotulo: "Atividade esquecida em andamento", dica: "Atividade em andamento além do limite da empresa ou desde outro dia. O técnico recebe a dele; o escritório, todas.", podeReceber: (q) => tecnico(q) || veOrdens(q) },
  { id: "OS_COMENTARIO", rotulo: "Mensagem nova no chat", dica: "Mensagem nova no chat: no app, a escrita para o técnico; no escritório, a de uma conversa ligada a esta pessoa.", podeReceber: (q) => tecnico(q) || veOrdens(q) || veConversas(q) },
  { id: "ACEITE", rotulo: "Aceite com ressalva e relatório aprovado", dica: "O cliente confirmou o serviço com ressalva, comentário ou nota de 1 ou 2 estrelas, ou aprovou o relatório. O técnico recebe só o aceite da OS dele.", podeReceber: (q) => tecnico(q) || veOrdens(q) },
  { id: "DESPESA", rotulo: "Despesas de campo", dica: "Despesa enviada (escritório, para aprovar) e aprovada ou recusada (quem enviou).", podeReceber: (q) => tecnico(q) || podeAprovarDespesasCampo(q.permissoes, q.role ?? undefined) },
  { id: "WHATSAPP_ALARME", rotulo: "Conversa do WhatsApp em alarme", dica: "Cliente sem resposta, ou conversa sem OS, além do tempo da empresa (contado só no horário comercial). Vai para o atendente da conversa; sem atendente, para quem atende o WhatsApp.", podeReceber: (q) => escritorio(q) && p(q, "atendimento", "atender") },
  { id: "SOLICITACAO_PORTAL", rotulo: "Chamado novo do cliente", dica: "O cliente abriu um chamado ou respondeu pelo portal, ou pediu atendimento pelo QR Code do equipamento.", podeReceber: (q) => escritorio(q) && veOrdens(q) },
  { id: "ORCAMENTO_RESPOSTA", rotulo: "Orçamento respondido pelo cliente", dica: "O cliente aprovou, recusou ou pediu ajuste num orçamento pelo link. O vendedor também recebe quando o cliente abre a proposta.", podeReceber: (q) => escritorio(q) && p(q, "orcamentos", "visualizar") },
  { id: "ORCAMENTO_DESCONTO", rotulo: "Desconto para aprovar", dica: "Orçamento acima do limite de desconto (quem aprova) e desconto aprovado ou recusado (quem pediu).", podeReceber: (q) => escritorio(q) && (["aprovarDesconto", "criar", "editar"] as const).some((a) => p(q, "orcamentos", a)) },
  { id: "FATURA_APROVADA", rotulo: "Fatura aprovada pelo cliente", dica: "O cliente aprovou a fatura pelo link ou pelo portal. O próximo passo é a nota ou o pedido de compra.", podeReceber: (q) => escritorio(q) && p(q, "financeiro", "medicoes") },
  { id: "PEDIDO_CLIENTE", rotulo: "Pedido do cliente recebido pelo portal", dica: "O comprador do cliente anexou o pedido de compra no portal. Confira e confirme (ou recuse) para liberar o faturamento.", podeReceber: (q) => escritorio(q) && veOrdens(q) },
  { id: "PAGAMENTO_RECEBIDO", rotulo: "Pagamento recebido", dica: "Boleto pago no banco ou recebimento registrado por outra pessoa. Tocar abre a conta.", podeReceber: (q) => escritorio(q) && veReceber(q) },
  { id: "CONTA_VENCE", rotulo: "Contas que vencem hoje", dica: "Um aviso por dia, de manhã, com as contas a pagar e a receber que vencem no dia.", podeReceber: (q) => escritorio(q) && (vePagar(q) || veReceber(q)) },
  { id: "IA_LIMITE", rotulo: "Limite da Frivo IA", dica: "O uso da Frivo IA no mês passou de 80% ou chegou ao limite da empresa.", podeReceber: (q) => escritorio(q) && p(q, "configuracoes", "gerenciar") },
  // A34: a ocorrência que esta pessoa trata (aberta, escalonada para ela ou parada na etapa além do lembrete)
  { id: "OCORRENCIA", rotulo: "Pendências técnicas a tratar", dica: "Equipamento parado ou em atenção, reclamação do cliente ou impedimento em campo: quando abre, quando escalona e quando fica parada na etapa.", podeReceber: (q) => tiposQuePodeTratar(q.permissoes, q.role).length > 0 },
  { id: "ASSINATURA", rotulo: "Assinatura do colaborador", dica: "O colaborador assinou ou recusou um documento pelo link ou pelo app.", podeReceber: (q) => escritorio(q) && (p(q, "admissao", "gerenciar") || p(q, "documentos", "criar")) },
  { id: "ESTOQUE_NEGATIVO", rotulo: "Saldo negativo por uso em campo", dica: "O material lançado em campo deixou um produto com saldo negativo.", podeReceber: (q) => escritorio(q) && p(q, "estoque", "visualizar") },
  { id: "NOTA_CANCELADA", rotulo: "NF cancelada depois do lançamento", dica: "O emitente cancelou uma NF de compra já lançada. Vai para quem lançou a nota; tocar abre a nota com o que desfazer.", podeReceber: (q) => escritorio(q) && podeVerNotasRecebidas(q.permissoes, q.role ?? undefined) },
];

/** O módulo da empresa de cada aviso do escritório: desligado, o aviso não sai (o toque abriria uma tela desligada) */
export const MODULO_DO_TIPO: Partial<Record<TipoPush, string>> = {
  DESPESA: "financeiro", PAGAMENTO_RECEBIDO: "financeiro", CONTA_VENCE: "financeiro", IA_LIMITE: "frivoIa", ORCAMENTO_RESPOSTA: "orcamentos", ORCAMENTO_DESCONTO: "orcamentos", ESTOQUE_NEGATIVO: "estoque", NOTA_CANCELADA: "estoque", WHATSAPP_ALARME: "whatsapp",
};

const PREVISTOS: TipoPush[] = [];
/** Tipos que já existem na lista, mas cujo evento ainda nasce em outra leva (hoje, nenhum). */
export const ehPrevisto = (t: TipoPush) => PREVISTOS.includes(t);

/** Os tipos que esta pessoa pode receber (a tela de preferências mostra só estes). */
export function tiposDoUsuario(q: QuemRecebe): DefTipo[] {
  return TIPOS_PUSH.filter((t) => t.podeReceber(q));
}

/* ───────── Preferência por tipo (preferencias_usuario, chave "push:tipos") ───────── */

export const CHAVE_PREFERENCIA_PUSH = "push:tipos";
export type PreferenciaPush = Partial<Record<TipoPush, boolean>>;

/** O que veio do banco ou do navegador, sem confiar: só tipos conhecidos, só booleanos. */
export function lerPreferenciaPush(valor: unknown): PreferenciaPush {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
  const conhecidos = new Set<string>(TIPOS_PUSH.map((t) => t.id));
  const out: PreferenciaPush = {};
  for (const [k, v] of Object.entries(valor as Record<string, unknown>)) if (conhecidos.has(k) && typeof v === "boolean") out[k as TipoPush] = v;
  return out;
}

/** Ligado, a não ser que a pessoa tenha desligado. O teste sempre vai (é ela quem pede). */
export function tipoLigado(pref: PreferenciaPush, tipo: TipoPush): boolean {
  if (tipo === "TESTE") return true;
  return pref[tipo] !== false;
}

/** Recebe este tipo? A permissão/escopo E a preferência. */
/**
 * Recebe este aviso? A permissão (podeReceber) e, no app do técnico, a REGRA DA EMPRESA (lib/push/regras-app):
 * obrigatório envia mesmo com uma preferência antiga desligada; desligado nunca envia; opcional, a preferência.
 * Sem regras (escritório, ou quem chama sem elas): só a preferência, como sempre.
 */
export function deveReceber(q: QuemRecebe, pref: PreferenciaPush, tipo: TipoPush, regras?: RegrasApp | null): boolean {
  if (tipo === "TESTE") return true;
  const def = TIPOS_PUSH.find((t) => t.id === tipo);
  if (!def || !def.podeReceber(q)) return false;
  return ligadoComRegra(regraPara(q.restrito, regras, tipo), tipoLigado(pref, tipo));
}

/* ───────── Os textos (curtos: título com o que é, corpo com o contexto) ───────── */

export interface MensagemPush {
  /** Por quanto tempo o serviço de push guarda o aviso para o aparelho sem internet; ausente = o padrão do envio */
  validadeSegundos?: number;
  titulo: string;
  corpo: string;
  /** Para onde o toque leva (caminho interno) */
  url: string;
  /** Agrupa no aparelho: a notificação nova da mesma coisa substitui a anterior */
  tag: string;
  /** Rótulo da ação (botão da notificação, onde o sistema mostra) */
  acao?: string;
  /** CHAT-1.3: o ícone (caminho interno: a imagem da conversa com o escritório); ausente = o do Frivo */
  icone?: string;
  /** O resumo de muitos avisos juntos se atualiza sem tocar de novo (lib/push/resumo) */
  silencioso?: boolean;
}

/**
 * "qui. 12/03 às 14:30" — o dia e a hora de Brasília. Data só de dia (gravada à meia-noite UTC, o dia
 * civil da casa — lib/fuso › chaveDiaCivil) é aquele dia, sem hora: nunca a véspera.
 */
export function quandoBR(d: Date | string | null | undefined, comHora = true): string {
  if (!d) return "sem data marcada";
  const x = new Date(d);
  const chave = chaveDiaCivil(x);
  const [, mes, dia] = chave.split("-");
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${chave}T12:00:00Z`));
  return `${semana} ${dia}/${mes}${comHora && !ehDiaCivil(x) ? ` às ${horaBR(x)}` : ""}`;
}

/** A OS no app do técnico (a atividade dele) e no escritório */
export const urlAppAtividade = (atividadeId: string) => `/tecnico?ver=os&a=${encodeURIComponent(atividadeId)}`;
export const urlOs = (osId: string) => `/ordens/${encodeURIComponent(osId)}`;

const juntar = (...xs: (string | null | undefined)[]) => xs.filter((x) => x && x.trim()).join(" · ");
const curto = (s: string | null | undefined, n = 120) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export interface AtividadeResumo {
  atividadeId: string; osId: string; osNumero: string; cliente?: string | null; titulo?: string | null;
  quando?: Date | string | null; soDia?: boolean;
}

export function msgOsNova(a: AtividadeResumo): MensagemPush {
  return {
    titulo: `Nova OS: ${a.osNumero}`,
    corpo: juntar(a.cliente, quandoBR(a.quando, !a.soDia), a.titulo),
    url: urlAppAtividade(a.atividadeId), tag: `atividade-${a.atividadeId}`, acao: "Abrir OS",
  };
}

export function msgOsReagendada(a: AtividadeResumo & { antes?: Date | string | null }): MensagemPush {
  const de = a.antes ? `de ${quandoBR(a.antes, !a.soDia)} ` : "";
  return {
    titulo: `OS reagendada: ${a.osNumero}`,
    corpo: juntar(a.cliente, `${de}para ${quandoBR(a.quando, !a.soDia)}`),
    url: urlAppAtividade(a.atividadeId), tag: `atividade-${a.atividadeId}`, acao: "Abrir OS",
  };
}

/** O cliente ou o local da OS mudou: o endereço que o técnico tinha não vale mais */
export function msgOsOutroLocal(a: AtividadeResumo & { local?: string | null }): MensagemPush {
  return {
    titulo: `Endereço alterado: ${a.osNumero}`,
    corpo: juntar(a.cliente, a.local ?? null, quandoBR(a.quando, !a.soDia)),
    url: urlAppAtividade(a.atividadeId), tag: `atividade-${a.atividadeId}`, acao: "Abrir OS",
  };
}

export function msgOsCancelada(a: { osNumero: string; cliente?: string | null; atividadeId: string; motivo?: string | null }): MensagemPush {
  return {
    titulo: `OS cancelada: ${a.osNumero}`,
    corpo: juntar(a.cliente, a.motivo ? `Motivo: ${curto(a.motivo, 80)}` : "Não precisa mais ir."),
    url: urlAppAtividade(a.atividadeId), tag: `atividade-${a.atividadeId}`, acao: "Ver",
  };
}

export function msgEsquecida(a: { osNumero: string; cliente?: string | null; desde: Date | string; tecnico?: string | null }, paraTecnico: boolean, url: string): MensagemPush {
  return {
    titulo: paraTecnico ? `Atividade ainda em andamento: ${a.osNumero}` : `Atividade esquecida em andamento: ${a.osNumero}`,
    corpo: juntar(a.cliente, paraTecnico ? null : a.tecnico, `desde ${quandoBR(a.desde)}`, paraTecnico ? "Conclua ou pause no app." : null),
    url, tag: `esquecida-${a.osNumero}`, acao: "Abrir OS",
  };
}

export interface AceiteResumo {
  osNumero: string; cliente?: string | null; avaliacao?: number | null; ressalva?: string | null; comentario?: string | null;
}

/** O aceite merece aviso? Ressalva, comentário ou nota baixa (o aceite limpo não incomoda ninguém). */
export function aceiteMereceAviso(a: AceiteResumo): boolean {
  return !!(a.ressalva ?? "").trim() || !!(a.comentario ?? "").trim() || ehNotaBaixa(a.avaliacao);
}

export function msgAceite(a: AceiteResumo, url: string): MensagemPush {
  const nota = ehNotaBaixa(a.avaliacao) ? `Nota ${a.avaliacao} de 5` : null;
  const o_que = (a.ressalva ?? "").trim() ? "com ressalva" : nota ? "com nota baixa" : "com comentário";
  return {
    titulo: `Aceite ${o_que}: ${a.osNumero}`,
    corpo: juntar(a.cliente, nota, curto(a.ressalva || a.comentario, 100)),
    url, tag: `aceite-${a.osNumero}`, acao: "Abrir OS",
  };
}

/**
 * A mensagem do chat. Título: "Mensagem nova · OS-4442 · Mercado Exemplo" (o número da OS já traz "OS"; o cliente,
 * curto) ou, sem OS, "Mensagem nova · Fulano". Corpo: "Fulano: texto" (foto: "Fulano: Foto"). `conversa`: a mesma
 * conversa SUBSTITUI o aviso anterior (tag) e toca de novo (renotify, no service worker) — cinco mensagens seguidas do
 * mesmo técnico são um aviso só, atualizado, em vez de cinco empilhados.
 */
export function msgComentario(
  a: { osNumero: string | null; cliente?: string | null; autor?: string | null; texto?: string | null }, url: string, conversa: string,
  /** CHAT-1.3: a mensagem do ESCRITÓRIO para o técnico: o nome da conversa (se personalizado) no título e a imagem no ícone */
  identidade?: { nome: string; personalizado: boolean; imagem: string | null } | null,
): MensagemPush {
  const rotulo = identidade?.personalizado ? identidade.nome : "Mensagem nova";
  const titulo = a.osNumero
    ? [rotulo, a.osNumero, curto(a.cliente, CLIENTE_CURTO)].filter(Boolean).join(" · ")
    : identidade?.personalizado ? identidade.nome : `Mensagem nova${a.autor ? ` · ${a.autor}` : ""}`;
  const texto = curto(a.texto, 110) || "Foto";
  return {
    titulo, corpo: a.autor ? `${a.autor}: ${texto}` : texto, url, tag: `conversa-${conversa}`, acao: "Abrir conversa",
    ...(identidade?.imagem && { icone: identidade.imagem }),
  };
}
/** Quanto do nome do cliente cabe no título do aviso do chat */
export const CLIENTE_CURTO = 24;

/**
 * A26: a mensagem da conversa da OS. Título: "Pergunta da Equipe 3 sobre a OS-4475" (lib/os/continuidade ›
 * tituloAvisoConversaOs); corpo: "Fulano: texto". A mesma conversa substitui o aviso anterior (tag).
 */
export function msgConversaOs(a: { titulo: string; autor: string | null; texto?: string | null; osId: string }, url: string): MensagemPush {
  const texto = curto(a.texto, 110) || "Foto";
  return { titulo: a.titulo, corpo: a.autor ? `${a.autor}: ${texto}` : texto, url, tag: `conversa-os-${a.osId}`, acao: "Abrir conversa" };
}

export type SituacaoDespesa = "ENVIADA" | "APROVADA" | "RECUSADA";
export function msgDespesa(a: { situacao: SituacaoDespesa; descricao?: string | null; valor?: number | null; autor?: string | null; motivo?: string | null }, url: string): MensagemPush {
  const valor = a.valor != null ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(a.valor) : null;
  const titulo = a.situacao === "ENVIADA" ? "Despesa para aprovar" : a.situacao === "APROVADA" ? "Despesa aprovada" : "Despesa recusada";
  return {
    titulo,
    corpo: juntar(a.situacao === "ENVIADA" ? a.autor : null, curto(a.descricao, 60), valor, a.situacao === "RECUSADA" && a.motivo ? `Motivo: ${curto(a.motivo, 60)}` : null),
    url, tag: `despesa-${url}`, acao: "Ver",
  };
}

export function msgSolicitacaoPortal(a: { osId: string; osNumero: string; cliente?: string | null; descricao?: string | null; peloQr?: boolean }): MensagemPush {
  return { titulo: `Chamado novo ${a.peloQr ? "pelo QR Code" : "do portal"}: ${a.osNumero}`, corpo: juntar(a.cliente, curto(a.descricao, 100)), url: urlOs(a.osId), tag: `os-${a.osId}`, acao: "Abrir" };
}

/** O cliente aprovou a fatura (link ou portal): a empresa segue para a nota ou para o pedido de compra */
export function msgFaturaAprovada(a: { id: string; rotulo: string; cliente?: string | null; quem?: string | null; valor: number }): MensagemPush {
  const valor = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(a.valor);
  return { titulo: `${a.rotulo} aprovada`, corpo: juntar(a.cliente, valor, a.quem ? `por ${curto(a.quem, 60)}` : null), url: `/financeiro/faturas/${encodeURIComponent(a.id)}`, tag: `fatura-${a.id}`, acao: "Abrir fatura" };
}

/** O colaborador assinou ou recusou à distância */
export function msgAssinatura(a: { titulo: string; nome: string; detalhe: string | null; url: string; tag: string }): MensagemPush {
  return { titulo: curto(a.titulo, 100), corpo: juntar(curto(a.nome, 60), a.detalhe), url: a.url, tag: a.tag, acao: "Abrir" };
}

/** O cliente aprovou o relatório pelo link */
export function msgRelatorioAprovado(a: { osId: string; osNumero: string; cliente?: string | null; quem?: string | null }): MensagemPush {
  return { titulo: `Relatório aprovado: ${a.osNumero}`, corpo: juntar(a.cliente, a.quem ? `por ${curto(a.quem, 60)}` : null), url: urlOs(a.osId), tag: `relatorio-${a.osId}`, acao: "Abrir OS" };
}

/** O modelo do relatório exige responsável técnico: a OS concluiu, e ele revisa e assina */
export const msgRelatorioParaAssinar = (a: { osId: string; osNumero: string; cliente?: string | null }): MensagemPush =>
  ({ titulo: `Relatório para assinar: ${a.osNumero}`, corpo: juntar(a.cliente), url: `/ordens/${a.osId}/relatorio`, tag: `relatorio-rt-${a.osId}`, acao: "Revisar" });

/** O escritório corrigiu o valor ou a categoria antes de pagar: o colaborador vê o valor novo e o motivo */
export function msgDespesaCorrigida(a: { despesaId: string; descricao?: string | null; valor: number; motivo: string }, url: string): MensagemPush {
  return { titulo: "Despesa corrigida pelo escritório", corpo: juntar(curto(a.descricao, 60), new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(a.valor), `Motivo: ${curto(a.motivo, 60)}`), url, tag: `despesa-corrigida-${a.despesaId}`, acao: "Ver" };
}

/** Parte 16: o cliente respondeu no portal, na comunicação externa da OS (mesmo público do chamado novo do portal) */
export function msgRespostaPortal(a: { osId: string; osNumero: string; cliente?: string | null; texto?: string | null }): MensagemPush {
  return { titulo: `Resposta do cliente no portal: ${a.osNumero}`, corpo: juntar(a.cliente, curto(a.texto, 100)), url: `${urlOs(a.osId)}?aba=comentarios`, tag: `os-${a.osId}-portal`, acao: "Abrir" };
}

/** O cliente desfez no portal o que ele mesmo fez (lib/portal/voltas): o mesmo público do chamado novo */
export function msgCancelamentoPortal(a: { osId: string; osNumero: string; cliente?: string | null; motivo?: string | null }): MensagemPush {
  return { titulo: `Chamado cancelado pelo cliente: ${a.osNumero}`, corpo: juntar(a.cliente, curto(a.motivo, 100)), url: urlOs(a.osId), tag: `os-${a.osId}`, acao: "Abrir" };
}
export function msgComentarioCorrigido(a: { osId: string; osNumero: string; cliente?: string | null; texto?: string | null }): MensagemPush {
  return { titulo: `Resposta corrigida pelo cliente: ${a.osNumero}`, corpo: juntar(a.cliente, curto(a.texto, 100)), url: `${urlOs(a.osId)}?aba=comentarios`, tag: `os-${a.osId}-portal`, acao: "Abrir" };
}

/** ATENDIMENTO WHATSAPP (PR 5): a conversa passou do tempo da empresa sem resposta, ou sem virar OS */
export function msgAlarmeWhatsapp(a: { conversaId: string; tipo: "SEM_RESPOSTA" | "SEM_OS"; titulo: string; minutos: number }): MensagemPush {
  const tempo = a.minutos < 60 ? `${a.minutos} min` : a.minutos % 60 ? `${Math.floor(a.minutos / 60)} h ${a.minutos % 60} min` : `${a.minutos / 60} h`;
  return {
    titulo: a.tipo === "SEM_RESPOSTA" ? `WhatsApp sem resposta: ${a.titulo}` : `WhatsApp sem OS: ${a.titulo}`,
    corpo: a.tipo === "SEM_RESPOSTA" ? `O cliente espera resposta há mais de ${tempo} do horário comercial.` : `A conversa está aberta há mais de ${tempo} do horário comercial sem OS nem orçamento.`,
    url: `/atendimento?c=${encodeURIComponent(a.conversaId)}`, tag: `whatsapp-${a.conversaId}`, acao: "Abrir",
  };
}

export function msgRespostaOrcamento(a: { id: string; codigo: string; cliente?: string | null; aprovado: boolean; dias?: string | null }): MensagemPush {
  return {
    titulo: `Orçamento ${a.aprovado ? "aprovado" : "recusado"}: ${a.codigo}`,
    corpo: juntar(a.cliente, a.aprovado ? "O cliente aprovou pelo link." : "O cliente recusou pelo link.", a.aprovado && a.dias ? `Dias indicados: ${a.dias}.` : null),
    url: `/orcamentos/${encodeURIComponent(a.id)}`, tag: `orcamento-${a.id}`, acao: "Abrir",
  };
}

/** A OS do orçamento aprovado, com os dias que o cliente indicou: para quem agenda e não vê Orçamentos */
export function msgDiasDoCliente(a: { osId: string; numero: string; cliente?: string | null; dias: string }): MensagemPush {
  return { titulo: `OS a agendar: ${a.numero}`, corpo: juntar(a.cliente, `Dias indicados: ${a.dias}.`), url: `/ordens/${encodeURIComponent(a.osId)}`, tag: `os-${a.osId}`, acao: "Agendar" };
}

/** O cliente respondeu ao pedido de confirmação da visita. Pediu outro dia: a agenda não mudou, e o escritório remarca */
export function msgRespostaDaVisita(a: { osId: string; numero: string; cliente?: string | null; confirmou: boolean; quando: string; dias?: string | null }): MensagemPush {
  return {
    titulo: `${a.confirmou ? "Visita confirmada" : "Cliente pediu outro dia"}: ${a.numero}`,
    corpo: juntar(a.cliente, `Visita em ${a.quando}.`, !a.confirmou && a.dias ? `Dias indicados: ${a.dias}.` : null),
    url: `/ordens/${encodeURIComponent(a.osId)}`, tag: `os-${a.osId}`, acao: a.confirmou ? "Abrir" : "Remarcar",
  };
}

/** O cliente abriu a proposta pela primeira vez depois do envio: a hora de ligar */
export function msgOrcamentoAberto(a: { id: string; codigo: string; nome: string; cliente?: string | null }): MensagemPush {
  return {
    titulo: `Proposta aberta: ${a.codigo}`,
    corpo: juntar(a.cliente, `O cliente abriu a proposta ${a.nome}.`),
    url: `/orcamentos/${encodeURIComponent(a.id)}`, tag: `orcamento-${a.id}`, acao: "Abrir",
  };
}
/** O orçamento passou do limite de desconto do perfil: para quem aprova */
export function msgDescontoPedido(a: { id: string; codigo: string; cliente?: string | null; quem?: string | null; desconto: string }): MensagemPush {
  return {
    titulo: `Desconto para aprovar: ${a.codigo}`,
    corpo: juntar(a.cliente, a.quem ? `${a.quem} pediu ${a.desconto}.` : `Pedido de ${a.desconto}.`),
    url: `/orcamentos/${encodeURIComponent(a.id)}`, tag: `orcamento-${a.id}`, acao: "Abrir",
  };
}
/** A decisão, para quem pediu */
export function msgDescontoDecidido(a: { id: string; codigo: string; cliente?: string | null; quem?: string | null; aprovado: boolean; motivo?: string | null }): MensagemPush {
  return {
    titulo: `Desconto ${a.aprovado ? "aprovado" : "recusado"}: ${a.codigo}`,
    corpo: juntar(a.cliente, a.quem ? `por ${a.quem}` : null, a.aprovado ? null : curto(a.motivo, 100)),
    url: `/orcamentos/${encodeURIComponent(a.id)}`, tag: `orcamento-${a.id}`, acao: "Abrir",
  };
}

/** PC2-13: o cliente pediu ajuste pelo link (o orçamento voltou para rascunho) */
export function msgAjusteOrcamento(a: { id: string; codigo: string; cliente?: string | null; quem?: string | null }): MensagemPush {
  return {
    titulo: `Ajuste pedido: ${a.codigo}`,
    corpo: juntar(a.cliente, a.quem ? `${a.quem} pediu ajuste pelo link.` : "O cliente pediu ajuste pelo link."),
    url: `/orcamentos/${encodeURIComponent(a.id)}`, tag: `orcamento-${a.id}`, acao: "Abrir",
  };
}

export function msgImpedimento(a: { osNumero: string; tecnico?: string | null; motivo: string; observacao?: string | null; osId: string }): MensagemPush {
  return { titulo: `Atividade pausada: ${curto(a.motivo, 60)}`, corpo: juntar(rotuloDaOs(a.osNumero), a.tecnico, a.observacao ? curto(a.observacao, 80) : null), url: urlOs(a.osId), tag: `impedimento-${a.osId}`, acao: "Ver a OS" };
}

/** O serviço feito sem sinal que voltou recusado: o escritório decide o que fazer com ele */
/** D-80: a OS foi cancelada, e o técnico já tinha feito a visita, ou parte dela, sem sinal */
export function msgFeitoAntesDoCancelamento(a: { osNumero: string; osId: string; quem?: string | null; desde?: string | null }): MensagemPush {
  return {
    titulo: `${rotuloDaOs(a.osNumero)} cancelada já tinha serviço feito`, corpo: juntar(curto(a.quem, 40), a.desde ? `iniciado ${a.desde}` : null, "reabrir ou manter cancelada"),
    url: urlOs(a.osId), tag: `antes-do-cancelamento-${a.osId}`, acao: "Ver a OS",
  };
}
export function msgNaoEntrou(a: { osNumero: string; osId: string; quem?: string | null; motivo: string }): MensagemPush {
  return { titulo: `Registro do app não entrou: ${rotuloDaOs(a.osNumero)}`, corpo: juntar(curto(a.quem, 40), curto(a.motivo, 120)), url: urlOs(a.osId), tag: `nao-entrou-${a.osId}`, acao: "Ver a OS" };
}

/** Assumir visita: para o escritório (de quem para quem) e para o colega (com quem ficou, ou que voltou para ele) */
export function msgVisitaAssumida(a: { osNumero: string; osId: string; cliente?: string | null; quando?: string | null; de: string; para: string; devolvida: boolean }): MensagemPush {
  return { titulo: `Visita ${a.devolvida ? "devolvida" : "assumida"}: ${rotuloDaOs(a.osNumero)}`, corpo: juntar(`De ${curto(a.de, 40)} para ${curto(a.para, 40)}`, curto(a.cliente, 60), a.quando), url: urlOs(a.osId), tag: `assumida-${a.osId}`, acao: "Ver a OS" };
}
export function msgVisitaDoColega(a: { osNumero: string; cliente?: string | null; quando?: string | null; colega: string; devolvida: boolean; agora: number }): MensagemPush {
  return {
    titulo: a.devolvida ? `Visita de volta: ${rotuloDaOs(a.osNumero)}` : `${curto(a.colega, 40)} assumiu a ${rotuloDaOs(a.osNumero)}`,
    corpo: juntar(curto(a.cliente, 60), a.quando, a.devolvida ? `${curto(a.colega, 40)} devolveu a visita.` : "Não precisa mais ir."),
    url: `/tecnico?ver=dia&aviso=${a.agora}`, tag: `assumida-${a.osNumero}`, acao: "Ver o dia",
  };
}

/** D-79: a visita passou para ele, mas quem estava antes já a tinha feito sem sinal */
export function msgVisitaJaFeita(a: { osNumero: string; cliente?: string | null; quando?: string | null; fez: string; agora: number }): MensagemPush {
  return {
    titulo: `${rotuloDaOs(a.osNumero)} já foi feita`, corpo: juntar(curto(a.cliente, 60), a.quando, `Feita por ${curto(a.fez, 40)}. Não precisa mais ir.`),
    url: `/tecnico?ver=dia&aviso=${a.agora}`, tag: `ja-feita-${a.osNumero}`, acao: "Ver o dia",
  };
}

/** A34: a ocorrência aberta, escalonada ou parada na etapa (o porquê vem em `motivo`) */
export function msgOcorrencia(a: { id: string; motivo: string; tipo: string; titulo: string; cliente?: string | null }): MensagemPush {
  return { titulo: `${curto(a.motivo, 50)}: ${curto(a.tipo, 40)}`, corpo: juntar(a.titulo, a.cliente), url: `/ocorrencias?id=${encodeURIComponent(a.id)}`, tag: `ocorrencia-${a.id}`, acao: "Ver a pendência" };
}

const reais = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

/** O pagamento entrou: pelo banco (boleto pago) ou registrado por outra pessoa */
export function msgPagamentoRecebido(a: { contaId: string; numero: string; cliente?: string | null; valor: number; boleto: boolean; pessoa?: string | null; parcial?: boolean }): MensagemPush {
  return {
    titulo: `${a.parcial ? "Recebimento parcial" : "Pagamento recebido"}: ${reais(a.valor)}`,
    corpo: juntar(curto(a.cliente, 60), a.numero, a.boleto ? "boleto pago" : a.pessoa ? `registrado por ${curto(a.pessoa, 40)}` : null),
    url: `/financeiro/contas-receber?conta=${encodeURIComponent(a.contaId)}`, tag: `recebimento-${a.contaId}`, acao: "Ver a conta",
  };
}

/** O boleto pago de uma conta encerrada (cancelada, renegociada, perda) ou já recebida à mão: o dinheiro está no banco, sem baixa */
export function msgBoletoSemBaixa(a: { contaId: string; numero: string; status: string; cliente?: string | null; valor: number }): MensagemPush {
  const [titulo, acao] = a.status === "RECEBIDO" ? ["Boleto pago de conta já recebida", "veja se o cliente pagou duas vezes"]
    : contaEncerrada(a.status) ? ["Boleto pago de conta encerrada", "reabra a conta ou devolva o valor"]
    : ["Boleto pago sem baixa na conta", "confira o boleto no banco"];
  return {
    titulo: `${titulo}: ${reais(a.valor)}`,
    corpo: juntar(curto(a.cliente, 60), a.numero, acao),
    url: `/financeiro/contas-receber?conta=${encodeURIComponent(a.contaId)}`, tag: `boleto-encerrada-${a.contaId}`, acao: "Ver a conta",
  };
}

/** As contas do dia, só com o lado que a pessoa vê; null = nada vence hoje */
export function msgContasDoDia(a: { pagar: { q: number; v: number } | null; receber: { q: number; v: number } | null; urls: { pagar: string; receber: string } }): MensagemPush | null {
  const pagar = a.pagar?.q ? a.pagar : null, receber = a.receber?.q ? a.receber : null;
  const total = (pagar?.q ?? 0) + (receber?.q ?? 0);
  if (!total) return null;
  return {
    titulo: total === 1 ? "1 conta vence hoje" : `${total} contas vencem hoje`,
    corpo: juntar(pagar && `A pagar: ${reais(pagar.v)} (${pagar.q})`, receber && `A receber: ${reais(receber.v)} (${receber.q})`),
    url: pagar && receber ? "/financeiro" : pagar ? a.urls.pagar : a.urls.receber, tag: "contas-do-dia", acao: "Ver",
  };
}

export function msgEstoqueNegativo(a: { produto: string; saldo: number; unidade?: string | null; osNumero?: string | null }): MensagemPush {
  const saldo = `${a.saldo.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}${a.unidade ? ` ${a.unidade}` : ""}`;
  return { titulo: "Saldo negativo por uso em campo", corpo: juntar(a.produto, `saldo ${saldo}`, a.osNumero ? rotuloDaOs(a.osNumero) : null), url: "/estoque?situacao=negativo", tag: "estoque-negativo", acao: "Ver estoque" };
}

/** A NF cancelada pelo emitente depois de lançada: o aviso diz o que ela deixou; a nota lista item por item */
export function msgNotaCancelada(a: { notaId: string; numero: string; fornecedor: string; produtos: number; contas: number; compra?: string | null }): MensagemPush {
  const resta = [a.produtos ? `${a.produtos} ${a.produtos === 1 ? "produto" : "produtos"} no estoque` : null, a.contas ? `${a.contas} ${a.contas === 1 ? "conta" : "contas"} a pagar` : null].filter(Boolean).join(" e ");
  return {
    titulo: `NF ${curto(a.numero, 20)} cancelada pelo emitente`,
    corpo: juntar(curto(a.fornecedor, 60), a.compra ? `compra ${a.compra} já lançada` : `a desfazer: ${resta}`),
    url: `/estoque/notas/${a.notaId}`, tag: `nota-cancelada-${a.notaId}`, acao: "Ver nota",
  };
}

export function msgPedidoRecebido(a: { pedidoId: string; numero: string; cliente?: string | null; itens: number; url: string }): MensagemPush {
  return {
    titulo: `Pedido do cliente recebido: nº ${curto(a.numero, 40)}`,
    corpo: juntar(a.cliente, `${a.itens} ${a.itens === 1 ? "serviço" : "serviços"} para conferir`),
    url: a.url, tag: `pedido-cliente-${a.pedidoId}`, acao: "Conferir",
  };
}

/** O cliente retirou o pedido antes da conferência: o aviso toma o lugar do "recebido" (a mesma tag) */
export function msgPedidoRetirado(a: { pedidoId: string; numero: string; cliente?: string | null; url: string }): MensagemPush {
  return { titulo: `Pedido retirado pelo cliente: nº ${curto(a.numero, 40)}`, corpo: juntar(a.cliente, "Não há mais o que conferir"), url: a.url, tag: `pedido-cliente-${a.pedidoId}`, acao: "Abrir" };
}

export const MSG_TESTE: MensagemPush = { titulo: "Notificações ligadas", corpo: "Este aparelho vai receber os avisos do Frivo, mesmo com o app fechado.", url: "/", tag: "teste" };

/* ───────── O aparelho ───────── */

/** "iPhone · Safari", "Android · Chrome", "Windows · Edge" — para a lista de aparelhos */
export function rotuloAparelho(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const so = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows" : /Macintosh|Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Aparelho";
  const nav = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox\//.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  return nav ? `${so} · ${nav}` : so;
}

/**
 * O iPhone só recebe push do app INSTALADO na tela de início (iOS 16.4+): no Safari comum o navegador
 * não oferece. Nesse caso a tela mostra a orientação curta em vez do botão.
 */
export function precisaInstalarNoIphone(userAgent: string | null | undefined, instalado: boolean): boolean {
  return /iPhone|iPad|iPod/.test(userAgent ?? "") && !instalado;
}

/** O navegador recusou a inscrição de vez (expirou ou foi revogada): apagar. 404 e 410 são definitivos. */
export function inscricaoMorta(statusHttp: number | null | undefined): boolean {
  return statusHttp === 404 || statusHttp === 410;
}

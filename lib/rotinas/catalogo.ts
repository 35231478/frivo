/**
 * Rotinas automáticas e avisos que chegam de fora (docs/rotinas/README.md): o catálogo único que a tela do dono
 * (/admin/rotinas), o registro (lib/rotinas/servidor) e o aviso ao administrador (Pendências e sino) usam.
 *
 *  - `cron` é o mesmo do vercel.json (horário UTC); o teste confere os dois.
 *  - `acao` é o que o administrador da empresa faz quando a rotina falha nela, e `href` leva à tela onde se faz.
 *  - `registrada: false`: não grava aqui. É o caso do aviso de pagamento do Inter; a tela mostra o que a integração
 *    bancária já guarda.
 */
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

export type OrigemRotina = "AGENDADA" | "AVISO";

export interface DefRotina {
  nome: string;
  origem: OrigemRotina;
  /** A rota que roda (ou que recebe o aviso) */
  caminho: string;
  /** Expressão do vercel.json (UTC); a rotina que roda em mais de um horário tem a lista. Vazio: sem agendador no vercel.json */
  cron?: string | readonly string[];
  /** O que o administrador faz quando falha (frase curta, com o caminho no Frivo) */
  acao: string;
  href: string;
  /** Grava rodadas e falhas em rotina_execucoes (padrão: sim) */
  registrada?: boolean;
  observacao?: string;
}

export const ROTINAS = {
  "notas-recebidas": {
    nome: "Notas recebidas", origem: "AGENDADA", caminho: "/api/cron/notas-recebidas", cron: "7 10 * * *",
    acao: "Confira o certificado e a busca automática em Notas de compras.", href: "/financeiro/notas-recebidas",
  },
  "fiscal-reconciliar": {
    nome: "Conferência das NFS-e", origem: "AGENDADA", caminho: "/api/fiscal/reconciliar", cron: "17 10 * * *",
    acao: "Confira as notas paradas em Notas fiscais e os dados fiscais.", href: "/financeiro/notas-fiscais",
  },
  assinaturas: {
    nome: "Assinatura do Frivo", origem: "AGENDADA", caminho: "/api/cron/assinaturas", cron: "43 10 * * *",
    acao: "Rotina do Frivo, sem ação da empresa.", href: "/",
  },
  "email-lembretes": {
    nome: "Lembretes de orçamento por e-mail", origem: "AGENDADA", caminho: "/api/email/processar-lembretes", cron: "12 11 * * 1-6",
    acao: "Confira o envio em Configurações › E-mail.", href: "/configuracoes/email",
  },
  "relatorios-em-espera": {
    nome: "Relatórios de serviço em espera", origem: "AGENDADA", caminho: "/api/cron/relatorios-em-espera", cron: "5 11 * * 1-6",
    acao: "Confira o envio em Configurações › E-mail.", href: "/configuracoes/email",
  },
  "relatorios-agendados": {
    nome: "Relatórios agendados", origem: "AGENDADA", caminho: "/api/cron/relatorios-agendados", cron: "51 9 * * *",
    acao: "Confira o histórico em Relatórios › Agendador de relatórios.", href: "/financeiro/agendador",
  },
  "faturar-contratos": {
    nome: "Faturamento automático dos contratos", origem: "AGENDADA", caminho: "/api/cron/faturar-contratos", cron: "23 11 * * *",
    acao: "Confira o faturamento parado em Faturamento de contratos.", href: "/financeiro/faturamento-contratos?atencao=1",
  },
  municipios: {
    nome: "Tabela de municípios", origem: "AGENDADA", caminho: "/api/cron/municipios", cron: "29 11 * * *",
    acao: "Rotina do Frivo, sem ação da empresa.", href: "/",
  },
  ocorrencias: {
    nome: "Ocorrências: prazos e resumo diário", origem: "AGENDADA", caminho: "/api/cron/ocorrencias", cron: "37 11 * * *",
    acao: "Confira as regras em Configurações › Pendências técnicas.", href: hrefSecaoConfig("ocorrencias"),
  },
  "lembretes-pedido": {
    nome: "Lembretes dos pedidos do cliente", origem: "AGENDADA", caminho: "/api/cron/lembretes-pedido", cron: "41 11 * * 1-6",
    acao: "Confira o e-mail da empresa e o do cliente.", href: "/configuracoes/email",
  },
  "orcamentos-a-fazer": {
    nome: "Avisos de orçamento a fazer", origem: "AGENDADA", caminho: "/api/cron/orcamentos-a-fazer", cron: "47 11 * * *",
    acao: "Confira os orçamentos a fazer em Pendências.", href: "/pendencias",
  },
  arts: {
    nome: "Renovação de ARTs", origem: "AGENDADA", caminho: "/api/cron/arts", cron: "53 11 * * *",
    acao: "Confira o e-mail da empresa e a renovação em ARTs.", href: "/arts",
  },
  "conferir-boletos": {
    nome: "Conferência dos boletos no banco", origem: "AGENDADA", caminho: "/api/cron/conferir-boletos", cron: "13 12 * * *",
    acao: "Confira o cartão do banco em Integrações bancárias.", href: "/configuracoes/integracoes/inter",
  },
  "boletos-pendentes": {
    nome: "Boletos sem resposta do banco", origem: "AGENDADA", caminho: "/api/cron/boletos-pendentes", cron: "*/15 0-2,9-23 * * *",
    acao: "Confira as contas com aviso de boleto em Contas a receber.", href: "/financeiro/contas-receber?boleto=problema&periodo=todos",
    observacao: "Das 6h à meia-noite. Só as empresas com o pedido confirmado do Inter ligado.",
  },
  "regua-cobranca": {
    nome: "Régua de cobrança", origem: "AGENDADA", caminho: "/api/cron/regua-cobranca", cron: "31 12 * * 1-6",
    acao: "Confira o e-mail e o WhatsApp em Configurações › Régua de cobrança.", href: hrefSecaoConfig("regua-cobranca"),
  },
  "emails-devolvidos": {
    nome: "E-mails de cobrança devolvidos", origem: "AGENDADA", caminho: "/api/cron/emails-devolvidos", cron: ["41 13 * * 1-6", "41 17 * * 1-6", "41 21 * * 1-6"],
    acao: "Confira a chave em Configurações › E-mail.", href: "/configuracoes/email",
    observacao: "Consulta o Resend. A chave só de envio não permite a consulta: a empresa fica sem este aviso.",
  },
  push: {
    nome: "Avisos no celular", origem: "AGENDADA", caminho: "/api/cron/push",
    acao: "Rotina do Frivo, sem ação da empresa.", href: "/",
    observacao: "Fora do vercel.json: depende de um agendador externo. O sino também confere, a cada 5 minutos por empresa.",
  },
  // Rotinas que entraram junto com esta frente (Pacote F): passam pelo registro como as demais
  "compras-recorrentes": {
    nome: "Pedidos de compra recorrentes", origem: "AGENDADA", caminho: "/api/cron/compras-recorrentes", cron: "17 9 * * *",
    acao: "Confira as regras em Compras › Recorrentes.", href: "/compras/recorrentes",
  },
  "resumo-financeiro": {
    nome: "Resumo financeiro do dia por e-mail", origem: "AGENDADA", caminho: "/api/cron/resumo-financeiro", cron: "43 10 * * *",
    acao: "Confira o envio em Configurações › E-mail.", href: "/configuracoes/email",
  },
  "ia-autonomia": {
    nome: "Frivo IA: ações no nível 3", origem: "AGENDADA", caminho: "/api/cron/ia-autonomia", cron: "19 10 * * *",
    acao: "Confira os níveis de autonomia em Configurações › Frivo IA.", href: "/configuracoes/frivo-ia",
  },
  "resumo-manha": {
    nome: "Frivo IA: resumo da manhã do gestor", origem: "AGENDADA", caminho: "/api/cron/resumo-manha",
    // Uma rodada por hora escolhível (5h a 9h de Brasília): sai para quem já passou da hora e ainda não recebeu hoje
    cron: ["2 8 * * *", "2 9 * * *", "2 10 * * *", "2 11 * * *", "2 12 * * *"],
    acao: "Confira o resumo da manhã em Meu perfil.", href: "/perfil",
  },
  encerramentos: {
    nome: "Contas em encerramento", origem: "AGENDADA", caminho: "/api/cron/encerramentos", cron: "59 11 * * *",
    acao: "Gere o Backup da conta ou reative em Configurações › Encerrar conta.", href: "/configuracoes?secao=encerrar-conta",
    observacao: "Avisa e lista o que seria apagado. Não apaga nada.",
  },
  "aviso-plugnotas": {
    nome: "Aviso do PlugNotas (NFS-e)", origem: "AVISO", caminho: "/api/webhooks/plugnotas",
    acao: "Confira a ligação com o PlugNotas em Dados fiscais.", href: "/configuracoes/dados-fiscais",
  },
  "aviso-whatsapp": {
    nome: "Mensagens do WhatsApp", origem: "AVISO", caminho: "/api/webhooks/whatsapp",
    acao: "Confira a conta em Configurações › WhatsApp.", href: "/configuracoes/whatsapp",
  },
  "aviso-itau": {
    nome: "Aviso de pagamento do Itaú", origem: "AVISO", caminho: "/api/webhooks/itau",
    acao: "Confira o cartão do Itaú em Integrações bancárias.", href: "/configuracoes/integracoes/inter",
  },
  "aviso-inter": {
    nome: "Aviso de pagamento do Inter", origem: "AVISO", caminho: "/api/webhooks/inter",
    acao: "Confira o cartão do Inter em Integrações bancárias.", href: "/configuracoes/integracoes/inter", registrada: false,
    observacao: "Caminho do Inter: não grava aqui. A situação vem do cartão do Inter.",
  },
} satisfies Record<string, DefRotina>;

export type IdRotina = keyof typeof ROTINAS;
export const defRotina = (id: string): DefRotina | null => (ROTINAS as Record<string, DefRotina>)[id] ?? null;

/** Os horários da rotina no vercel.json (um ou vários) */
export const cronsDaRotina = (d: Pick<DefRotina, "cron">): string[] => (d.cron === undefined ? [] : typeof d.cron === "string" ? [d.cron] : [...d.cron]);

/** O horário da rotina em Brasília, para a tela do dono ("05:02, 06:02, …" quando roda em mais de um) */
export function horarioDaRotina(d: Pick<DefRotina, "cron">): string | null {
  const h = cronsDaRotina(d).map((c) => horarioBrasilia(c)).filter((x): x is string => !!x);
  return h.length ? h.join(", ") : null;
}

/** "7 10 * * *" (UTC) → "07:07" em Brasília; com passo no minuto, "De 15 em 15 min" (UTC-3, sem horário de verão desde 2019). "1-6": de segunda a sábado */
export function horarioBrasilia(cron?: string): string | null {
  const passo = cron?.match(/^\*\/(\d{1,2}) /);
  if (passo) return `De ${passo[1]} em ${passo[1]} min`;
  const m = cron?.match(/^(\d{1,2}) (\d{1,2}) \* \* (?:\*|1-6)$/);
  if (!m) return null;
  const h = (Number(m[2]) - 3 + 24) % 24;
  return `${String(h).padStart(2, "0")}:${m[1].padStart(2, "0")}`;
}

export type TipoFalha = "credencial" | "fora-do-ar" | "dados" | "interna";

/** O tipo da falha, pela mensagem (para o administrador não ler erro técnico) */
export function tipoDaFalha(erro: string | null | undefined): TipoFalha {
  const e = (erro ?? "").toLowerCase();
  if (/\b(401|403)\b|credencia|token|certificado|não autoriza|unauthori|forbidden|recusou o client/.test(e)) return "credencial";
  if (/timeout|tempo esgotado|econnreset|econnrefused|etimedout|eai_again|fetch failed|socket|\b(429|500|502|503|504)\b|fora do ar|indispon|can't reach database|p1001|p1008|p1017|p2024/.test(e)) return "fora-do-ar";
  if (/inválid|invalido|obrigat|faltando|sem e-mail|não encontrad|nao encontrad/.test(e)) return "dados";
  return "interna";
}

export const MOTIVO_POR_TIPO: Record<TipoFalha, string> = {
  credencial: "Credencial recusada.",
  "fora-do-ar": "Serviço fora do ar ou lento; nova tentativa na próxima rodada.",
  dados: "Dado faltando ou inválido.",
  interna: "Erro interno; o suporte do Frivo vê o detalhe.",
};

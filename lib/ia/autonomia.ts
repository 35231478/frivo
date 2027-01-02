/**
 * Frivo IA, Fase 6: os NÍVEIS DE AUTONOMIA por tipo de ação, configuráveis por empresa (Configurações › Frivo IA).
 * Arquivo puro: a tela, o servidor, o Confirmar, a rotina e os testes leem daqui.
 *
 *  0  Desligado            a ação não aparece (nem o cartão de Sua semana que só existe para ela)
 *  1  Só mostrar           o número e a lista aparecem; nada é preparado
 *  2  Preparar e confirmar a ação vem pronta e só grava com o Confirmar da pessoa (o padrão de fábrica)
 *  3  Fazer e avisar       a rotina diária faz sozinha e deixa o registro (só onde há rotina e a regra deixa)
 *
 * A regra do Edione: dinheiro, nota, boleto e mensagem ao cliente ficam no máximo no nível 2, sempre. O nível 3 só
 * existe para o tipo que tem rotina automática que grava pelo mesmo caminho da tela (hoje: gerar as OS do PMOC).
 * O teto vale na leitura (o que estiver gravado acima dele conta como o teto), na gravação e no Confirmar.
 */

export type NivelAutonomia = 0 | 1 | 2 | 3;
export const NIVEIS: readonly NivelAutonomia[] = [0, 1, 2, 3];
export const NIVEL_PADRAO: NivelAutonomia = 2;

export const ROTULO_NIVEL: Record<NivelAutonomia, string> = {
  0: "Desligado",
  1: "Só mostrar",
  2: "Preparar e confirmar",
  3: "Fazer e avisar",
};
export const DESCRICAO_NIVEL: Record<NivelAutonomia, string> = {
  0: "Não aparece",
  1: "Mostra o número e a lista",
  2: "Deixa pronto; grava com o Confirmar",
  3: "A rotina diária faz e registra",
};

/** O que a ação mexe: decide o teto (dinheiro, nota, boleto e mensagem ao cliente: no máximo 2) */
export type Natureza = "operacao" | "dinheiro" | "nota" | "boleto" | "mensagem";
const NATUREZA_ATE_2: readonly Natureza[] = ["dinheiro", "nota", "boleto", "mensagem"];

export const TIPOS_AUTONOMIA = [
  "gerar_os_pmoc", "abrir_os", "agendar_visita", "renovar_contrato", "criar_cobranca", "faturar_mes", "lembrete_cobranca",
  "lancar_despesa", "dar_baixa", "mudar_vencimento", "mudar_os", "fazer_orcamento", "cadastrar",
  "transferir", "conciliar", "emitir_boleto", "emitir_nota", "renegociar", "mudar_conta", "enviar_contador", "pedir_compra",
] as const;
export type TipoAutonomia = (typeof TIPOS_AUTONOMIA)[number];

export interface DefAutonomia {
  rotulo: string;
  /** Onde a ação aparece (uma linha) */
  onde: string;
  natureza: Natureza[];
  /** Há rotina que faz sozinha (nível 3) */
  temRotina: boolean;
}

export const AUTONOMIA: Record<TipoAutonomia, DefAutonomia> = {
  gerar_os_pmoc: { rotulo: "Gerar as OS do PMOC", onde: "Sua semana: OS do PMOC a gerar", natureza: ["operacao"], temRotina: true },
  abrir_os: { rotulo: "Abrir OS", onde: "Chat e Sua semana: equipamento com problema repetido", natureza: ["operacao"], temRotina: false },
  agendar_visita: { rotulo: "Agendar visita", onde: "Chat (visita nova, dia e técnico) e Sua semana: técnico com agenda vazia", natureza: ["operacao"], temRotina: false },
  renovar_contrato: { rotulo: "Renovar contrato", onde: "Chat e Sua semana: contratos vencendo", natureza: ["operacao", "dinheiro"], temRotina: false },
  criar_cobranca: { rotulo: "Lançar cobrança", onde: "Chat", natureza: ["dinheiro"], temRotina: false },
  faturar_mes: { rotulo: "Gerar fatura", onde: "Chat: faturar a OS. Sua semana: faturamento do mês", natureza: ["dinheiro", "nota", "boleto"], temRotina: false },
  lembrete_cobranca: { rotulo: "Lembrete de cobrança ao cliente", onde: "Chat e Sua semana: quem está devendo", natureza: ["mensagem"], temRotina: false },
  lancar_despesa: { rotulo: "Lançar despesa", onde: "Chat: conta a pagar e despesa da OS", natureza: ["dinheiro"], temRotina: false },
  dar_baixa: { rotulo: "Informar pagamento ou recebimento", onde: "Chat: baixa e estorno", natureza: ["dinheiro"], temRotina: false },
  mudar_vencimento: { rotulo: "Alterar vencimento", onde: "Chat: contas a pagar e a receber", natureza: ["dinheiro"], temRotina: false },
  mudar_os: { rotulo: "Editar OS", onde: "Chat: concluir, cancelar visita, prioridade, prazo, comentário e separação de material", natureza: ["operacao"], temRotina: false },
  fazer_orcamento: { rotulo: "Orçamento", onde: "Chat: novo orçamento, envio ao cliente e aprovação", natureza: ["dinheiro", "mensagem"], temRotina: false },
  cadastrar: { rotulo: "Cadastrar", onde: "Chat: cliente, local e equipamento", natureza: ["operacao"], temRotina: false },
  transferir: { rotulo: "Transferir entre contas", onde: "Chat", natureza: ["dinheiro"], temRotina: false },
  conciliar: { rotulo: "Conciliar extrato", onde: "Chat: importar, conciliar, lançar e desfazer", natureza: ["dinheiro"], temRotina: false },
  emitir_boleto: { rotulo: "Emitir boleto", onde: "Chat: emissão e envio por e-mail", natureza: ["boleto", "mensagem"], temRotina: false },
  emitir_nota: { rotulo: "Emitir NFS-e", onde: "Chat", natureza: ["nota"], temRotina: false },
  renegociar: { rotulo: "Renegociar", onde: "Chat: contas vencidas do cliente", natureza: ["dinheiro"], temRotina: false },
  mudar_conta: { rotulo: "Editar conta a pagar ou a receber", onde: "Chat: conta bancária, exclusão e anexo", natureza: ["dinheiro"], temRotina: false },
  enviar_contador: { rotulo: "Enviar o mês ao contador", onde: "Chat", natureza: ["mensagem"], temRotina: false },
  pedir_compra: { rotulo: "Solicitar compra", onde: "Chat: peça que falta na OS e reposição de estoque", natureza: ["operacao"], temRotina: false },
};

export const ehTipoAutonomia = (v: unknown): v is TipoAutonomia => typeof v === "string" && (TIPOS_AUTONOMIA as readonly string[]).includes(v);

/** O maior nível que o tipo aceita: 2 para dinheiro, nota, boleto e mensagem; 3 só com rotina automática */
export function tetoDoTipo(tipo: TipoAutonomia): NivelAutonomia {
  const d = AUTONOMIA[tipo];
  if (d.natureza.some((n) => NATUREZA_ATE_2.includes(n))) return 2;
  return d.temRotina ? 3 : 2;
}

/** Por que o tipo para no 2 (a linha da tela) */
export function motivoDoTeto(tipo: TipoAutonomia): string | null {
  if (tetoDoTipo(tipo) === 3) return null;
  const n = AUTONOMIA[tipo].natureza;
  if (n.includes("mensagem")) return "Mensagem ao cliente: no máximo preparar e confirmar.";
  if (n.some((x) => x === "dinheiro" || x === "nota" || x === "boleto")) return "Mexe com dinheiro: no máximo preparar e confirmar.";
  return "Sem rotina automática: no máximo preparar e confirmar.";
}

const ehNivel = (v: unknown): v is NivelAutonomia => v === 0 || v === 1 || v === 2 || v === 3;

/** O nível que vale: o gravado (ou o padrão) limitado ao teto do tipo */
export function nivelEfetivo(tipo: TipoAutonomia, gravado: unknown): NivelAutonomia {
  const n = ehNivel(gravado) ? gravado : NIVEL_PADRAO;
  return Math.min(n, tetoDoTipo(tipo)) as NivelAutonomia;
}

export type MapaAutonomia = Record<TipoAutonomia, NivelAutonomia>;

/** Os níveis da empresa a partir das linhas gravadas (tipo desconhecido é ignorado; o que falta é o padrão) */
export function mapaDeLinhas(linhas: { tipo: string; nivel: number }[]): MapaAutonomia {
  const gravado = new Map(linhas.filter((l) => ehTipoAutonomia(l.tipo)).map((l) => [l.tipo, l.nivel]));
  return Object.fromEntries(TIPOS_AUTONOMIA.map((t) => [t, nivelEfetivo(t, gravado.get(t))])) as MapaAutonomia;
}

export const MAPA_PADRAO: MapaAutonomia = mapaDeLinhas([]);

/** Confere a mudança pedida: tipo conhecido, nível de 0 a 3 e dentro do teto */
export function validarMudanca(tipo: unknown, nivel: unknown): { ok: true; tipo: TipoAutonomia; nivel: NivelAutonomia } | { ok: false; erro: string } {
  if (!ehTipoAutonomia(tipo)) return { ok: false, erro: "Tipo de ação desconhecido." };
  if (!ehNivel(nivel)) return { ok: false, erro: "Nível inválido." };
  if (nivel > tetoDoTipo(tipo)) return { ok: false, erro: motivoDoTeto(tipo) ?? "Nível acima do permitido." };
  return { ok: true, tipo, nivel };
}

/** A frase do registro da mudança ("Autonomia: Gerar as OS do PMOC de Preparar e confirmar para Fazer e avisar") */
export const textoMudanca = (tipo: TipoAutonomia, antes: NivelAutonomia, depois: NivelAutonomia) =>
  `Autonomia: ${AUTONOMIA[tipo].rotulo} de ${ROTULO_NIVEL[antes]} para ${ROTULO_NIVEL[depois]}`;

/** A ação do chat e de Sua semana → o tipo de autonomia que a governa */
export const AUTONOMIA_DA_ACAO: Record<string, TipoAutonomia> = {
  criar_os: "abrir_os",
  agendar_visita: "agendar_visita",
  criar_cobranca: "criar_cobranca",
  gerar_os_pmoc: "gerar_os_pmoc",
  renovar_contrato: "renovar_contrato",
  faturar_mes: "faturar_mes",
  lembrete_cobranca: "lembrete_cobranca",
  criar_despesa: "lancar_despesa",
  baixar_pagar: "dar_baixa",
  baixar_receber: "dar_baixa",
  estornar_pagar: "dar_baixa",
  estornar_receber: "dar_baixa",
  vencimento_pagar: "mudar_vencimento",
  vencimento_receber: "mudar_vencimento",
  trocar_tecnico: "agendar_visita",
  nova_visita: "agendar_visita",
  avisar_atraso: "agendar_visita",
  aceitar_chamado: "agendar_visita",
  cancelar_visita: "mudar_os",
  ajustar_os: "mudar_os",
  comentar_os: "mudar_os",
  // Concluir segue "Editar OS"; faturar, boleto e nota seguem cada um o seu nível (lib/ia/fechar-os-server)
  fechar_os: "mudar_os",
  separar_material: "mudar_os",
  despesa_os: "lancar_despesa",
  novo_orcamento: "fazer_orcamento",
  aprovar_orcamento: "fazer_orcamento",
  enviar_orcamento: "fazer_orcamento",
  os_do_orcamento: "abrir_os",
  faturar_os: "faturar_mes",
  novo_cliente: "cadastrar",
  novo_local: "cadastrar",
  novo_equipamento: "cadastrar",
  novo_conjunto: "cadastrar",
  transferir: "transferir",
  importar_extrato: "conciliar",
  conciliar: "conciliar",
  lancar_extrato: "conciliar",
  desfazer_conciliacao: "conciliar",
  gerar_boleto: "emitir_boleto",
  enviar_boleto: "emitir_boleto",
  emitir_nota: "emitir_nota",
  renegociar: "renegociar",
  trocar_conta_pagar: "mudar_conta",
  trocar_conta_receber: "mudar_conta",
  excluir_pagar: "mudar_conta",
  excluir_receber: "mudar_conta",
  anexar_pagar: "mudar_conta",
  anexar_receber: "mudar_conta",
  enviar_contador: "enviar_contador",
  pedir_compra: "pedir_compra",
};

export const MSG_NIVEL_SEM_PREPARO = "A empresa deixou esta ação só para mostrar. Faça pela tela de origem.";

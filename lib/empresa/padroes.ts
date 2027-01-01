/**
 * O que uma EMPRESA NOVA ganha ao nascer: os 9 perfis de acesso padrão e os 6 tipos de OS de
 * climatização. Regra pura (sem banco): a gravação está em lib/empresa/criar-empresa.ts.
 *
 * Perfis (decisão de produto, leva "Pronto pra janeiro 2"): a partir dos presets do código
 * (lib/permissoes.ts › PRESETS), SEM mudar os presets:
 *  - Administrador = preset ADMINISTRADOR;
 *  - Gestor        = preset SUPERVISOR, só com outro nome (D4, varredura do chat: mais Conversas);
 *  - Financeiro    = preset FINANCEIRO (D4: mais Conversas);
 *  - Técnico       = preset TECNICO (o "Acesso ao app" do colaborador procura o perfil deste tipo);
 *  - Vendas        = perfil PERSONALIZADO com o preset abaixo (o enum não tem "Vendas" e não precisa);
 *  - Administrativo = preset ADMINISTRATIVO (ficha da OS, parte 5b: quem confere e fatura a OS concluída; mais Conversas).
 *  - Atendimento e Almoxarife = perfis PERSONALIZADO com os presets abaixo (decisão do Edione, 24/12). Quem já existe
 *    adiciona em Perfis de acesso › Adicionar perfil pronto; nenhum perfil gravado muda.
 *  - Parceiro = perfil PERSONALIZADO com o preset abaixo (coordenação, 01/01/2027). Não é do tipo TECNICO de propósito: o
 *    "Acesso ao app" sem perfil na ficha usa o primeiro perfil daquele tipo, e ninguém ganha o Parceiro sem escolha.
 * O Auxiliar deixou de nascer com a empresa (continua existindo como tipo e preset).
 *
 * Tipos de OS: só PMOC e Manutenção Preventiva exigem equipamento para concluir; os demais concluem
 * sem equipamento (o que for atendido continua pedindo o checklist).
 */
import { PRESETS, CORES_PERFIL, montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { corDado } from "@/lib/ui/tokens";

/**
 * Limite de desconto (%) do perfil Vendas da empresa nova: acima dele, o orçamento espera o gestor (decisão do Edione,
 * 01/01/2027). O dono troca o número em Perfis de acesso. Empresa que já existe não muda, nem ao adicionar o perfil pronto.
 */
export const LIMITE_DESCONTO_VENDAS = 10;

/**
 * Vendas: atende o comercial sem aprovar orçamento nem ver custo (o envio do orçamento é "editar").
 * COM-1: nasce com "Ver só os próprios" em Orçamentos e OS — cada vendedor vê os orçamentos em que é o vendedor e as
 * OS ligadas a eles. COM-1.1: com "Visualizar" em OS (as dele). Só para empresas NOVAS: os perfis que já existem não
 * são alterados.
 */
export const PRESET_VENDAS: Permissoes = montarPermissoes({
  dashboard: ["visualizar"],
  clientes: ["visualizar", "criar", "editar"],
  // Leads do site ficam dentro de Orçamentos (visualizar)
  orcamentos: ["visualizar", "criar", "editar", "verSoProprios"],
  // COM-1.1: vê as OS (as dele, pelo escopo) — sem "Visualizar" o vendedor não abria nem as próprias
  ordens: ["visualizar", "verSoProprios"],
  contratos: ["visualizar"],
});

/**
 * Atendimento: recebe o cliente, abre e agenda a OS, conversa (colaborador e WhatsApp) e consulta o mapa. Sem financeiro,
 * sem orçamento (nem custo e margem), sem concluir nem excluir OS e sem gerenciar a equipe.
 */
export const PRESET_ATENDIMENTO: Permissoes = montarPermissoes({
  dashboard: ["visualizar"],
  clientes: ["visualizar", "criar", "editar"],
  ordens: ["visualizar", "criar", "editar"],
  calendario: ["visualizar"],
  conversas: ["visualizar", "enviar"],
  atendimento: ["atender"],
  equipes: ["verMapa"],
});

/**
 * Almoxarife: produtos, estoque, compras e pedidos com nota. Lança a nota (que gera a conta a pagar) sem abrir o resto do
 * financeiro. Conta o estoque, mas não aprova a contagem: quem confere é outra pessoa.
 */
export const PRESET_ALMOXARIFE: Permissoes = montarPermissoes({
  dashboard: ["visualizar"],
  estoque: ["visualizar", "gerenciar", "separar", "contar", "cadastrarProdutos"],
  compras: ["visualizar", "gerenciar", "lancarNotas"],
});

/**
 * Parceiro (prestador PJ no app do colaborador): executa e conclui a OS da agenda dele, com a ficha do aparelho e o QR.
 * Nasce com "Ver só os próprios" em OS: nada de outra OS, nem do histórico. Sem abrir OS, sem lista de clientes, preço,
 * custo, financeiro nem veículos da empresa.
 */
export const PRESET_PARCEIRO: Permissoes = montarPermissoes({
  dashboard: ["visualizar"],
  ordens: ["visualizar", "editar", "concluir", "verSoProprios"],
  equipamentos: ["visualizar", "criar", "editar"],
  calendario: ["visualizar"],
  qrcodes: ["visualizar"],
});

/** Ficha da OS, parte 5b: a descrição do perfil pronto (a mesma do SQL que o cria nas empresas que já existem) */
export const DESCRICAO_ADMINISTRATIVO = "Confere e fatura as OS concluídas, contas a receber (sem agenda)";

export interface PerfilPadrao {
  nome: string;
  tipo: "ADMINISTRADOR" | "SUPERVISOR" | "FINANCEIRO" | "TECNICO" | "PERSONALIZADO" | "ADMINISTRATIVO";
  descricao: string;
  cor: string;
  permissoes: Permissoes;
}

const copia = (p: Permissoes): Permissoes => JSON.parse(JSON.stringify(p));

/**
 * Decisão D4 (varredura do chat): o Gestor e o Financeiro das empresas NOVAS nascem com Conversas (Visualizar e
 * Enviar) — o atendimento do escritório e dos setores. Só no modelo de criação: os presets do código e os perfis das
 * empresas que já existem não mudam.
 */
const comConversas = (p: Permissoes): Permissoes => {
  const c = copia(p);
  c.conversas = { ...c.conversas, visualizar: true, enviar: true };
  return c;
};

export function perfisPadrao(): PerfilPadrao[] {
  return [
    { nome: "Administrador", tipo: "ADMINISTRADOR", descricao: "Acesso total ao sistema", cor: CORES_PERFIL.ADMINISTRADOR, permissoes: copia(PRESETS.ADMINISTRADOR) },
    { nome: "Gestor", tipo: "SUPERVISOR", descricao: "OS, clientes, equipes, estoque e relatórios", cor: CORES_PERFIL.SUPERVISOR, permissoes: comConversas(PRESETS.SUPERVISOR) },
    { nome: "Financeiro", tipo: "FINANCEIRO", descricao: "Financeiro, contratos, orçamentos e clientes", cor: CORES_PERFIL.FINANCEIRO, permissoes: comConversas(PRESETS.FINANCEIRO) },
    { nome: "Técnico", tipo: "TECNICO", descricao: "OS, equipamentos, agenda e veículos (app do colaborador)", cor: CORES_PERFIL.TECNICO, permissoes: copia(PRESETS.TECNICO) },
    { nome: "Vendas", tipo: "PERSONALIZADO", descricao: "Clientes, orçamentos e leads (sem aprovar e sem ver custo)", cor: CORES_PERFIL.PERSONALIZADO, permissoes: copia(PRESET_VENDAS) },
    { nome: "Administrativo", tipo: "ADMINISTRATIVO", descricao: DESCRICAO_ADMINISTRATIVO, cor: CORES_PERFIL.ADMINISTRATIVO, permissoes: comConversas(PRESETS.ADMINISTRATIVO) },
    { nome: "Atendimento", tipo: "PERSONALIZADO", descricao: "Clientes, OS, agenda, conversas e mapa (sem financeiro e sem ver custo)", cor: corDado.azul, permissoes: copia(PRESET_ATENDIMENTO) },
    { nome: "Almoxarife", tipo: "PERSONALIZADO", descricao: "Produtos, estoque, compras e notas de compra (sem o resto do financeiro)", cor: corDado.marinho, permissoes: copia(PRESET_ALMOXARIFE) },
    { nome: "Parceiro", tipo: "PERSONALIZADO", descricao: "App do colaborador: só a OS da agenda dele (sem abrir OS e sem ver preço)", cor: corDado.indigo, permissoes: copia(PRESET_PARCEIRO) },
  ];
}

export interface TipoOsPadrao {
  nome: string;
  descricao: string;
  cor: string;
  exigeEquipamento: boolean;
  /**
   * R5 (teste de campo 05/12): "Ao concluir, pedir orçamento" já escolhido no tipo da empresa nova (ligado em
   * Visita Técnica e Orçamento/Vistoria; desligado nos demais). Tipo que já existe fica como está (faltando).
   */
  pedirOrcamento: boolean;
  /** Menos toques (22/12): "Avisar equipamentos não atendidos" no Concluir do app (ligado na preventiva e no PMOC) */
  avisarNaoAtendidos: boolean;
}

/**
 * P-14 (08/12): as cores vêm da paleta do tipo de OS (lib/os/cor-tipo-os), sem verde, vermelho e âmbar, que no app são
 * do estado. As antigas (#22c55e, #ef4444, #0d9488, #f59e0b) caem nestas mesmas pelo de-para da família.
 */
export const TIPOS_OS_PADRAO: readonly TipoOsPadrao[] = [
  { nome: "Instalação", descricao: "Instalação de novos equipamentos", cor: corDado.azulForte, exigeEquipamento: false, pedirOrcamento: false, avisarNaoAtendidos: false },
  { nome: "Manutenção Preventiva", descricao: "Manutenção programada periódica", cor: corDado.azul, exigeEquipamento: true, pedirOrcamento: false, avisarNaoAtendidos: true },
  { nome: "Manutenção Corretiva", descricao: "Reparo de falhas e defeitos", cor: corDado.rosa, exigeEquipamento: false, pedirOrcamento: false, avisarNaoAtendidos: false },
  { nome: "Visita Técnica", descricao: "Diagnóstico e avaliação no local", cor: corDado.roxo, exigeEquipamento: false, pedirOrcamento: true, avisarNaoAtendidos: false },
  { nome: "PMOC", descricao: "Execução do Plano de Manutenção, Operação e Controle", cor: corDado.marinho, exigeEquipamento: true, pedirOrcamento: false, avisarNaoAtendidos: true },
  { nome: "Orçamento/Vistoria", descricao: "Levantamento para orçamento", cor: corDado.fucsia, exigeEquipamento: false, pedirOrcamento: true, avisarNaoAtendidos: false },
];

/** Nome comparável (sem acento, caixa e espaços extras): "Manutenção  preventiva" = "manutencao preventiva" */
export const chaveNome = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Dos padrões, os que faltam: o que já existe com o mesmo nome (sem olhar acento e caixa) fica como
 * está — nunca altera nem duplica o que a empresa já tem.
 */
export function faltando<T extends { nome: string }>(padroes: readonly T[], existentes: readonly { nome: string }[]): T[] {
  const tem = new Set(existentes.map((e) => chaveNome(e.nome)));
  return padroes.filter((p) => !tem.has(chaveNome(p.nome)));
}

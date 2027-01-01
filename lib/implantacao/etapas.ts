/**
 * Implantação — o passo a passo para uma empresa começar a usar o Frivo, com o que já foi feito
 * contado de verdade no cadastro (nada é marcado à mão). Puro: o servidor conta (lib/implantacao/servidor)
 * e a tela e o painel só desenham.
 *
 * Regras:
 *  - etapa de um módulo que a EMPRESA desligou não aparece e não conta (quem não usa Frota não fica preso
 *    em "Veículos");
 *  - uma etapa está feita quando o mínimo dela existe (ex.: 1 cliente); as contagens ao lado mostram o resto;
 *  - "Não se aplica / fazer depois": a etapa marcada conta como concluída (e pode ser reaberta); feita de
 *    verdade continua sendo o que o cadastro mostra;
 *  - 100% = todas as etapas que aparecem concluídas (feitas ou marcadas). Até lá, o painel (dashboard) mostra o destaque; depois,
 *    a Implantação fica só em Configurações;
 *  - etapa OPCIONAL (ex.: "Fotos dos equipamentos"): aparece no passo a passo, com a contagem e a planilha, mas não
 *    entra no progresso nem vira a "próxima etapa" — acrescentá-la não tira dos 100% a empresa que já concluiu.
 */
import type { EntidadeImportacao } from "@/lib/importacao/entidades";
import { LABEL_COBRANCA, regraDeCobranca, type CobrancaMateriais } from "@/lib/orcamentos/materiais";

export interface Contagens {
  /** Razão social, CNPJ e endereço (rua e cidade) preenchidos */
  dadosEmpresa: boolean;
  logo: boolean;
  tiposOs: number;
  usuarios: number;
  clientes: number;
  unidades: number;
  contatos: number;
  equipamentos: number;
  /** Equipamentos ativos com pelo menos uma foto (etapa opcional "Fotos dos equipamentos") */
  equipamentosComFoto?: number;
  /** Equipamentos ativos com etiqueta QR (etapa opcional "Etiquetas QR dos equipamentos") */
  equipamentosComEtiqueta?: number;
  /** Produtos ativos que controlam estoque */
  produtosEstoque: number;
  /** Desses, os que já têm alguma movimentação (saldo lançado) */
  produtosComSaldo: number;
  colaboradores: number;
  /** Logins ativos do app do colaborador */
  colaboradoresComApp?: number;
  /** Etapas opcionais do primeiro dia: serviços do catálogo, contas financeiras ativas e OS abertas */
  servicos?: number;
  contasFinanceiras?: number;
  ordens?: number;
  veiculos: number;
  contratos: number;
  pmocs: number;
  /** "Orçamento E2": como a empresa cobra os materiais (sem a configuração gravada, o padrão: Incluso) */
  cobrancaMateriais?: CobrancaMateriais | null;
  /** Etapa opcional "Financeiro" (mudança de sistema) */
  financeiro?: { contasFinanceiras: number; contasComSaldo: number; categorias: number; centrosCusto: number; fornecedores: number; contasReceber: number; contasPagar: number };
  /**
   * Virada: os totais para conferir com o sistema anterior (só na tela da Implantação, para quem vê o financeiro).
   * Em aberto = a receber/atrasada (sem as previstas) e a pagar pendente/vencida/parcial, pelo saldo que falta.
   */
  conferencia?: Conferencia;
}
export interface Conferencia {
  receberAberto: { qtd: number; valor: number };
  receberVencido: number;
  pagarAberto: { qtd: number; valor: number };
  /** Soma dos saldos de hoje das contas ativas (null = alguma conta sem saldo inicial) */
  saldoContas: number | null;
  /** Receitas ligadas a contrato (o mês que o sistema anterior já cobrou) */
  ligadasAContrato: number;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** Os totais da conferência da virada como itens da etapa Financeiro (texto no lugar da contagem) */
export function itensConferencia(c: Conferencia | undefined): ItemEtapa[] {
  if (!c) return [];
  return [
    { rotulo: "A receber em aberto", valor: c.receberAberto.qtd, texto: `${c.receberAberto.qtd.toLocaleString("pt-BR")} · ${brl(c.receberAberto.valor)}` },
    { rotulo: "Vencido a receber", valor: c.receberVencido, texto: brl(c.receberVencido) },
    { rotulo: "A pagar em aberto", valor: c.pagarAberto.qtd, texto: `${c.pagarAberto.qtd.toLocaleString("pt-BR")} · ${brl(c.pagarAberto.valor)}` },
    { rotulo: "Saldo das contas hoje", valor: c.saldoContas ?? 0, texto: c.saldoContas == null ? "falta saldo inicial" : brl(c.saldoContas) },
    { rotulo: "Mensalidades ligadas a contrato", valor: c.ligadasAContrato, texto: c.ligadasAContrato.toLocaleString("pt-BR") },
  ];
}

export interface ItemEtapa {
  rotulo: string;
  /** Número contado, ou "ok"/"falta" para um requisito sim/não */
  valor: number | boolean;
  /** Em vez do número/ok: a escolha atual (ex.: "Incluso no serviço") — o item é uma decisão, não uma contagem */
  texto?: string;
  /** Seção de Configurações que resolve o item (abre na gaveta) */
  secao?: string;
}

export interface Etapa {
  id: EtapaId;
  /** Só as obrigatórias têm número (QA-12); a opcional, null */
  numero: number | null;
  titulo: string;
  /** Uma linha: o que fazer nesta etapa */
  descricao: string;
  /** O mínimo existe no cadastro */
  feita: boolean;
  /** Marcada "Não se aplica / fazer depois" (e ainda não feita) */
  dispensada: boolean;
  itens: ItemEtapa[];
  /** Planilhas desta etapa (atalho para importar e baixar o modelo), na ordem de importação */
  importacoes: EntidadeImportacao[];
  /** A lista onde se cadastra pela tela */
  href?: string;
  /** O cadastro pela tela, para quem não tem planilha ("Novo cliente") */
  novo?: { href: string; rotulo: string };
  /** Um aviso da etapa, acima dos botões (ex.: como os contratos entram pela planilha) */
  nota?: string;
  /** Não entra no progresso nem vira a "próxima etapa" */
  opcional: boolean;
  /** A etapa importa as contas a receber e a pagar, pela planilha única (Importar receitas e despesas) */
  planilhaLancamentos: boolean;
  /** A etapa importa a planilha "Fotos dos equipamentos" (assistente próprio: baixa as fotos dos links) */
  planilhaFotos: boolean;
  /** A etapa importa a planilha "Etiquetas QR dos equipamentos" (o mesmo assistente) */
  planilhaEtiquetas: boolean;
}

/**
 * UMA ETAPA = UMA ENTRADA AQUI. Para acrescentar uma etapa (ex.: "Fotos dos equipamentos"), basta uma definição
 * nova nesta lista, na posição em que ela entra no passo a passo: o id, o que conta como feito (`feita`, a partir das
 * contagens do servidor), o que mostrar (`itens`), as planilhas e a lista. A tela, o progresso, o destaque no painel,
 * o "Não se aplica / fazer depois" e a lista de importações de cada etapa saem daqui sozinhos.
 */
interface DefinicaoEtapa {
  id: string;
  titulo: string;
  descricao: string;
  /** Módulos da empresa de que a etapa depende: some só se TODOS estiverem desligados. Sem = núcleo. */
  modulos?: readonly string[];
  /** Módulos que precisam estar TODOS ligados, além de `modulos` */
  exige?: readonly string[];
  feita: (c: Contagens) => boolean;
  itens: (c: Contagens, temModulo: (m: string) => boolean) => ItemEtapa[];
  importacoes?: readonly EntidadeImportacao[];
  href?: string | ((temModulo: (m: string) => boolean) => string);
  novo?: { href: string; rotulo: string } | ((temModulo: (m: string) => boolean) => { href: string; rotulo: string });
  nota?: string;
  opcional?: boolean;
  planilhaLancamentos?: boolean;
  planilhaFotos?: boolean;
  planilhaEtiquetas?: boolean;
}

const DEFINICOES = [
  {
    id: "empresa", titulo: "Empresa e configurações", descricao: "Dados da empresa, logo, tipos de OS e quem vai usar o sistema.",
    feita: (c) => c.dadosEmpresa && c.logo && c.tiposOs > 0,
    itens: (c) => [
      { rotulo: "Dados da empresa (CNPJ e endereço)", valor: c.dadosEmpresa, secao: "empresa" },
      { rotulo: "Logo", valor: c.logo, secao: "empresa" },
      { rotulo: "Tipos de OS", valor: c.tiposOs, secao: "tipos-os" },
      { rotulo: "Usuários com acesso", valor: c.usuarios, secao: "usuarios" },
      // "Orçamento E2": a empresa nova decide no começo como cobra os materiais (sempre há uma escolha: o padrão vale)
      { rotulo: "Cobrança de materiais", valor: true, texto: LABEL_COBRANCA[regraDeCobranca(c.cobrancaMateriais)], secao: "orcamento" },
    ],
  },
  {
    id: "clientes", titulo: "Clientes, locais e contatos", descricao: "Uma planilha de cada, ligadas pelo CNPJ/CPF do cliente.",
    feita: (c) => c.clientes > 0,
    itens: (c) => [{ rotulo: "Clientes", valor: c.clientes }, { rotulo: "Locais", valor: c.unidades }, { rotulo: "Contatos", valor: c.contatos }],
    importacoes: ["clientes", "unidades", "contatos"], href: "/clientes", novo: { href: "/clientes/novo", rotulo: "Novo cliente" },
  },
  {
    id: "equipamentos", titulo: "Equipamentos", descricao: "Os equipamentos de cada cliente, no local certo.", modulos: ["equipamentos"],
    feita: (c) => c.equipamentos > 0, itens: (c) => [{ rotulo: "Equipamentos", valor: c.equipamentos }],
    importacoes: ["equipamentos"], href: "/equipamentos", novo: { href: "/equipamentos/novo", rotulo: "Novo equipamento" },
  },
  {
    // Opcional: quem vem do Field Control (ou de outro sistema) com a foto de cada equipamento num link
    id: "fotosEquipamentos", titulo: "Fotos dos equipamentos", descricao: "A foto de cada equipamento, por uma planilha com o nº de série e o link da foto.",
    modulos: ["equipamentos"], opcional: true, planilhaFotos: true,
    feita: (c) => (c.equipamentosComFoto ?? 0) > 0,
    itens: (c) => [{ rotulo: "Equipamentos com foto", valor: c.equipamentosComFoto ?? 0 }, { rotulo: "Equipamentos", valor: c.equipamentos }],
    href: "/equipamentos",
    nota: "A foto se prende ao equipamento com o mesmo nº de série (ou patrimônio). Se ele já tem foto, a nova vira a capa e a antiga continua. Desfazer a importação tira só as fotos que ela pôs.",
  },
  {
    // Opcional: quem já tem a etiqueta QR de outro sistema colada nos equipamentos
    id: "etiquetasEquipamentos", titulo: "Etiquetas QR dos equipamentos", descricao: "As etiquetas já coladas, por uma planilha com o nº de série e o QR Code.",
    modulos: ["qrcodes"], exige: ["equipamentos"], opcional: true, planilhaEtiquetas: true,
    feita: (c) => (c.equipamentosComEtiqueta ?? 0) > 0,
    itens: (c) => [{ rotulo: "Equipamentos com etiqueta", valor: c.equipamentosComEtiqueta ?? 0 }, { rotulo: "Equipamentos", valor: c.equipamentos }],
    href: "/qrcodes",
    nota: "A etiqueta entra no equipamento com o mesmo nº de série (ou patrimônio). O que já tem etiqueta fica como está.",
  },
  {
    id: "estoque", titulo: "Estoque inicial", descricao: "Os produtos e o saldo contado de cada um (custo opcional).", modulos: ["estoque"],
    feita: (c) => c.produtosComSaldo > 0,
    itens: (c) => [{ rotulo: "Produtos que controlam estoque", valor: c.produtosEstoque }, { rotulo: "Com saldo lançado", valor: c.produtosComSaldo }],
    importacoes: ["produtos", "estoque"], href: "/estoque",
  },
  {
    id: "colaboradores", titulo: "Colaboradores", descricao: "A equipe, pelo CPF. Salário e acesso ao app ficam na ficha de cada um.",
    feita: (c) => c.colaboradores > 0,
    itens: (c) => [{ rotulo: "Colaboradores ativos", valor: c.colaboradores }, ...(c.colaboradoresComApp === undefined ? [] : [{ rotulo: "Com acesso ao app", valor: c.colaboradoresComApp }])],
    importacoes: ["colaboradores"], href: "/colaboradores", novo: { href: "/colaboradores/novo", rotulo: "Novo colaborador" },
  },
  {
    id: "veiculos", titulo: "Veículos", descricao: "A frota, pela placa, com o responsável de cada veículo.", modulos: ["veiculos"],
    feita: (c) => c.veiculos > 0, itens: (c) => [{ rotulo: "Veículos", valor: c.veiculos }],
    importacoes: ["veiculos"], href: "/veiculos", novo: { href: "/veiculos/novo", rotulo: "Novo veículo" },
  },
  {
    // Contratos ou PMOC: some só se os DOIS estiverem desligados
    id: "contratos", titulo: "Contratos e PMOC", descricao: "Os contratos de manutenção e os planos PMOC vigentes.", modulos: ["contratos", "pmoc"],
    feita: (c) => c.contratos > 0 || c.pmocs > 0,
    itens: (c, temModulo) => [
      ...(temModulo("contratos") ? [{ rotulo: "Contratos", valor: c.contratos }] : []),
      ...(temModulo("pmoc") ? [{ rotulo: "Planos PMOC", valor: c.pmocs }] : []),
    ],
    // A tela mostra só as planilhas dos módulos ligados (e que a pessoa pode importar)
    importacoes: ["contratos", "pmocs"], href: (temModulo) => (temModulo("contratos") ? "/contratos" : "/pmoc"),
    novo: (temModulo) => (temModulo("contratos") ? { href: "/contratos/novo", rotulo: "Novo contrato" } : { href: "/pmoc/novo", rotulo: "Novo PMOC" }),
    nota: "Pela planilha, o contrato ativo entra Suspenso e o PMOC entra em Rascunho: nada é cobrado nem agendado até alguém revisar e ativar (ou publicar) pela tela.",
  },
  // O resto do primeiro dia, opcional: quem já concluiu a implantação continua em 100%
  {
    id: "servicos", titulo: "Serviços", descricao: "O que a empresa vende, com o preço: preenche o orçamento e a OS.", opcional: true,
    feita: (c) => (c.servicos ?? 0) > 0, itens: (c) => [{ rotulo: "Serviços", valor: c.servicos ?? 0, secao: "servicos" }],
    importacoes: ["servicos"],
  },
  {
    id: "contas", titulo: "Contas financeiras", descricao: "O banco ou a caixinha onde o dinheiro entra e sai.", modulos: ["financeiro"], opcional: true,
    feita: (c) => (c.contasFinanceiras ?? 0) > 0, itens: (c) => [{ rotulo: "Contas financeiras", valor: c.contasFinanceiras ?? 0 }],
    href: "/financeiro/contas-financeiras",
  },
  {
    // Opcional: a MUDANÇA DE SISTEMA (Conta Azul e parecidos) — as planilhas nesta ordem, porque cada uma usa as anteriores:
    // as contas com o saldo inicial, o plano de categorias, os centros, os fornecedores e só então as contas lançadas
    id: "financeiro", titulo: "Financeiro do sistema anterior", descricao: "Contas com o saldo inicial, categorias, centros de custo, fornecedores e as contas a receber e a pagar.",
    modulos: ["financeiro"], opcional: true,
    // A conta "Caixa" com saldo zero e o plano de categorias nascem com a empresa: não são a mudança de sistema
    feita: (c) => !!c.financeiro && c.financeiro.contasComSaldo + c.financeiro.contasReceber + c.financeiro.contasPagar > 0,
    itens: (c) => [
      { rotulo: "Contas com saldo inicial", valor: c.financeiro?.contasComSaldo ?? 0 },
      { rotulo: "Categorias", valor: c.financeiro?.categorias ?? 0 },
      { rotulo: "Centros de custo", valor: c.financeiro?.centrosCusto ?? 0 },
      { rotulo: "Fornecedores", valor: c.financeiro?.fornecedores ?? 0 },
      { rotulo: "Contas a receber", valor: c.financeiro?.contasReceber ?? 0 },
      { rotulo: "Contas a pagar", valor: c.financeiro?.contasPagar ?? 0 },
      ...itensConferencia(c.conferencia),
    ],
    importacoes: ["contas-bancarias", "categorias-financeiras", "centros-custo", "fornecedores"], planilhaLancamentos: true, href: "/financeiro/contas-financeiras",
    nota: "Importe nesta ordem: cada planilha usa as anteriores. Receitas e despesas entram por último, numa planilha só: o cliente, o fornecedor, a categoria e o centro que faltarem são criados na conferência. Os clientes vêm antes, na etapa de clientes. A planilha de pessoas do sistema anterior serve para clientes e para fornecedores: a coluna perfil decide quem entra em cada uma.",
  },
  {
    id: "primeiraOs", titulo: "Primeira OS", descricao: "Cliente, local e equipamento podem ser cadastrados na própria OS.", opcional: true,
    feita: (c) => (c.ordens ?? 0) > 0, itens: (c) => [{ rotulo: "Ordens de serviço", valor: c.ordens ?? 0 }],
    href: "/ordens", novo: { href: "/ordens/nova", rotulo: "Nova OS" },
  },
] as const satisfies readonly DefinicaoEtapa[];

export type EtapaId = (typeof DEFINICOES)[number]["id"];

/** Módulo da empresa de que cada etapa depende (desligado = a etapa some). Etapas do núcleo não têm. */
export const MODULO_DA_ETAPA: Partial<Record<EtapaId, string[]>> = Object.fromEntries(
  (DEFINICOES as readonly DefinicaoEtapa[]).filter((d) => d.modulos).map((d) => [d.id, [...d.modulos!]]),
);

export const ETAPAS_IDS: EtapaId[] = DEFINICOES.map((d) => d.id);
export const ehEtapaId = (v: unknown): v is EtapaId => typeof v === "string" && (ETAPAS_IDS as string[]).includes(v);

/** Concluída = feita de verdade OU marcada "Não se aplica / fazer depois" */
export const concluida = (e: Pick<Etapa, "feita" | "dispensada">) => e.feita || e.dispensada;

export function montarEtapas(c: Contagens, temModulo: (m: string) => boolean, dispensadas: readonly string[] = []): Etapa[] {
  return (DEFINICOES as readonly DefinicaoEtapa[])
    .filter((d) => (!d.modulos || d.modulos.some(temModulo)) && (d.exige ?? []).every(temModulo))
    .map((d, i, lista) => {
      const feita = d.feita(c);
      // QA-12: só as obrigatórias são numeradas ("0 de 7 etapas" e a lista vão até 7); a opcional fica sem número
      const numero = d.opcional ? null : lista.slice(0, i + 1).filter((x) => !x.opcional).length;
      return {
        id: d.id as EtapaId, numero, titulo: d.titulo, descricao: d.descricao, feita,
        // Feita de verdade vence a marcação: "dispensada" é só para o que ainda não existe
        dispensada: !feita && dispensadas.includes(d.id),
        itens: d.itens(c, temModulo),
        importacoes: [...(d.importacoes ?? [])],
        ...(d.href ? { href: typeof d.href === "function" ? d.href(temModulo) : d.href } : {}),
        ...(d.novo ? { novo: typeof d.novo === "function" ? d.novo(temModulo) : d.novo } : {}),
        ...(d.nota ? { nota: d.nota } : {}),
        opcional: !!d.opcional, planilhaLancamentos: !!d.planilhaLancamentos, planilhaFotos: !!d.planilhaFotos, planilhaEtiquetas: !!d.planilhaEtiquetas,
      };
    });
}

export interface Progresso { feitas: number; total: number; pct: number; completa: boolean; proxima: Etapa | null }

/** Quanto falta: % arredondado para baixo (99,9% não vira 100% antes da hora). */
export function progresso(todas: Etapa[]): Progresso {
  // As opcionais não contam (nem para o %, nem para a próxima etapa)
  const etapas = todas.filter((e) => !e.opcional);
  const feitas = etapas.filter(concluida).length;
  const total = etapas.length;
  return {
    feitas, total,
    pct: total ? Math.floor((feitas / total) * 100) : 100,
    completa: feitas === total,
    proxima: etapas.find((e) => !concluida(e)) ?? null,
  };
}

/**
 * O destaque no painel: só para quem configura a empresa e só enquanto não chegou a 100%. Depois, a
 * Implantação fica só em Configurações (sempre disponível).
 */
export const destaqueNoPainel = (podeConfigurar: boolean, p: Progresso | null | undefined): p is Progresso => podeConfigurar && !!p && !p.completa;

/** Link que abre a Implantação (a gaveta em Configurações › Conta). */
export const HREF_IMPLANTACAO = "/configuracoes?aba=empresa&secao=implantacao";

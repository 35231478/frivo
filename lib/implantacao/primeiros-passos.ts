/**
 * PRIMEIROS PASSOS no Início: o caminho curto da empresa NOVA até o primeiro recebimento (no máximo 6 itens). Cada item
 * é contado do cadastro, como na Implantação; some quando termina ou quando a pessoa fecha. Regra pura.
 *
 * Só para empresa criada a partir de PRIMEIROS_PASSOS_DESDE: quem já usava o Frivo não vê nada disto e continua com a
 * faixa da Implantação. A Implantação completa (planilhas, estoque, frota, contratos) segue em Configurações.
 */
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

/** A empresa criada antes deste instante já usava o Frivo: nunca vê os Primeiros passos. */
export const PRIMEIROS_PASSOS_DESDE = new Date("2026-12-23T00:00:00-03:00");
export const CHAVE_PRIMEIROS_PASSOS = "primeirosPassos";
export const HREF_EU_ATENDO = "/colaboradores/novo?eu=1";

/** Serviços já com a biblioteca de climatização aberta */
export const HREF_BIBLIOTECA = "/servicos?biblioteca=1";

/** A lista de clientes já com a importação por planilha aberta */
export const HREF_IMPORTAR_CLIENTES = "/clientes?importar=1";

export const empresaNova = (criadoEm: Date | null | undefined) => !!criadoEm && criadoEm.getTime() >= PRIMEIROS_PASSOS_DESDE.getTime();

export interface ContagemPrimeirosPassos {
  dadosEmpresa: boolean;
  /** O que ainda está em branco em Dados da empresa ("endereço", "cidade") */
  faltaNaEmpresa?: string[];
  /** false: relatório, orçamento e fatura ainda saem sem a marca da empresa */
  temLogo?: boolean;
  /** Colaborador ativo que entra no app (tem login ativo com o mesmo e-mail) */
  comApp: boolean;
  /** Técnico já cadastrado que ainda não entra no app: falta o convite */
  semConvite?: { id: string } | null;
  /** Quem está na tela já é o colaborador (o e-mail dele está numa ficha) */
  euAtendo: boolean;
  orcamento: { id: string } | null;
  /** Já tem serviço cadastrado; ausente = não oferece a biblioteca */
  temServicos?: boolean;
  /** Já tem cliente cadastrado; ausente = não oferece a planilha */
  temClientes?: boolean;
  /** O orçamento que espera a resposta do cliente */
  aguardandoAprovacao: { id: string } | null;
  /** A OS aberta mais antiga, sem visita marcada */
  osSemVisita: { id: string } | null;
  temOs: boolean;
  temVisita: boolean;
  osConcluida: boolean;
  /** A OS concluída que ainda não virou cobrança: é dela que sai o primeiro recebimento */
  osACobrar?: { id: string } | null;
  /** A fatura já criada (a da aprovação do orçamento) e ainda não paga */
  faturaAReceber?: { id: string } | null;
  recebeu: boolean;
}

export interface Passo {
  id: "empresa" | "campo" | "orcamento" | "agendar" | "concluir" | "receber";
  titulo: string;
  feito: boolean;
  /** O que falta para o passo ficar feito, quando a tela a que ele leva já foi aberta e salva */
  falta?: string;
  /** Passo feito que ainda aceita um complemento (a logo): não segura a contagem e some quando entra */
  complemento?: string;
  href: string;
  botao: string;
  /** Um segundo caminho, ao lado do botão */
  outro?: { href: string; rotulo: string; /** O destaque fica no segundo caminho (ninguém cadastrado ainda) */ destaque?: boolean };
}

/** Os itens que a pessoa pode fazer (cada um exige a permissão da tela a que leva). */
export function montarPrimeirosPassos(c: ContagemPrimeirosPassos, pode: { equipe: boolean; /** Convidar pede Configurações › Gerenciar */ acesso?: boolean; orcamentos: boolean; ordens: boolean; financeiro: boolean; /** A planilha de clientes pede Clientes › Criar */ clientes?: boolean; /** Abrir a fatura pede Financeiro › Faturas */ faturas?: boolean }): Passo[] {
  const p: (Passo & { ver: boolean })[] = [
    { id: "empresa", ver: true, titulo: "Conferir os dados da empresa", feito: c.dadosEmpresa, href: hrefSecaoConfig("empresa"), botao: "Conferir",
      ...(!c.dadosEmpresa && c.faltaNaEmpresa?.length && { falta: `Falta: ${c.faltaNaEmpresa.join(", ")}` }),
      ...(c.dadosEmpresa && c.temLogo === false && { complemento: "Enviar a logo" }) },
    {
      id: "campo", ver: pode.equipe, feito: c.comApp,
      ...(c.semConvite && !c.comApp && pode.acesso !== false
        ? { titulo: "Convidar quem atende em campo", href: `/colaboradores/${c.semConvite.id}/editar?aba=acesso`, botao: "Enviar convite" }
        : { titulo: "Cadastrar quem atende em campo", href: "/colaboradores/novo", botao: "Novo colaborador" }),
      ...(c.euAtendo ? {} : { outro: { href: HREF_EU_ATENDO, rotulo: "Eu atendo em campo", destaque: !c.semConvite || pode.acesso === false } }),
    },
    c.aguardandoAprovacao && !c.temOs
      ? { id: "orcamento", ver: pode.orcamentos, titulo: "Registrar a aprovação do orçamento", feito: false, href: `/orcamentos/${c.aguardandoAprovacao.id}`, botao: "Abrir o orçamento" }
      : // Com OS e sem orçamento o passo sai da lista: marcado, diria que existe um orçamento que ninguém fez
      { id: "orcamento", ver: pode.orcamentos && (!!c.orcamento || !c.temOs), titulo: "Fazer o primeiro orçamento", feito: !!c.orcamento, href: "/orcamentos/novo", botao: "Novo orçamento",
        // Sem nenhum serviço, o orçamento começa do zero: a biblioteca traz os de climatização prontos
        ...(c.temServicos === false && pode.acesso !== false && { outro: { href: HREF_BIBLIOTECA, rotulo: "Importar serviços" } }) },
    { id: "agendar", ver: pode.ordens, titulo: "Agendar a primeira visita", feito: c.temVisita, href: c.osSemVisita ? `/ordens/${c.osSemVisita.id}` : "/ordens/nova", botao: c.osSemVisita ? "Agendar" : "Nova OS",
      // Quem já tem os clientes numa planilha não digita um por um na primeira OS
      ...(c.temClientes === false && pode.clientes && { outro: { href: HREF_IMPORTAR_CLIENTES, rotulo: "Importar clientes" } }) },
    { id: "concluir", ver: pode.ordens, titulo: "Concluir a primeira OS pelo app", feito: c.osConcluida, href: c.euAtendo ? "/tecnico" : "/ordens", botao: c.euAtendo ? "Abrir o app" : "Ver as OS" },
    { id: "receber", ver: pode.financeiro, titulo: "Registrar o primeiro recebimento", feito: c.recebeu,
      ...(c.faturaAReceber && pode.faturas !== false
        ? { href: `/financeiro/faturas/${c.faturaAReceber.id}`, botao: "Abrir a fatura" }
        : c.osACobrar
        ? { href: `/ordens/${c.osACobrar.id}?aba=cobranca`, botao: "Cobrar a OS" }
        : { href: "/financeiro/contas-receber?periodo=todos", botao: "Contas a receber" }) },
  ];
  return p.filter((x) => x.ver).map(({ ver: _, ...x }) => x);
}

export interface PrimeirosPassos { passos: Passo[]; feitos: number; total: number; proximo: Passo | null }

/** Terminou (ou não sobrou nada que a pessoa possa fazer) = null: o cartão não aparece. */
export function resumirPrimeirosPassos(passos: Passo[]): PrimeirosPassos | null {
  const feitos = passos.filter((p) => p.feito).length;
  if (!passos.length || feitos === passos.length) return null;
  return { passos, feitos, total: passos.length, proximo: passos.find((p) => !p.feito) ?? null };
}

/** Com tantos passos feitos, a empresa já anda sozinha: no celular, o cartão vira uma linha e o dia fica à vista */
export const PASSOS_PARA_RECOLHER = 4;
export const recolheNoCelular = (d: Pick<PrimeirosPassos, "feitos">): boolean => d.feitos >= PASSOS_PARA_RECOLHER;

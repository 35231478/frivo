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

export const empresaNova = (criadoEm: Date | null | undefined) => !!criadoEm && criadoEm.getTime() >= PRIMEIROS_PASSOS_DESDE.getTime();

export interface ContagemPrimeirosPassos {
  dadosEmpresa: boolean;
  /** Colaborador ativo que entra no app (tem login ativo com o mesmo e-mail) */
  comApp: boolean;
  /** Quem está na tela já é o colaborador (o e-mail dele está numa ficha) */
  euAtendo: boolean;
  orcamento: { id: string } | null;
  /** O orçamento que espera a resposta do cliente */
  aguardandoAprovacao: { id: string } | null;
  /** A OS aberta mais antiga, sem visita marcada */
  osSemVisita: { id: string } | null;
  temOs: boolean;
  temVisita: boolean;
  osConcluida: boolean;
  recebeu: boolean;
}

export interface Passo {
  id: "empresa" | "campo" | "orcamento" | "agendar" | "concluir" | "receber";
  titulo: string;
  feito: boolean;
  href: string;
  botao: string;
  /** Um segundo caminho, ao lado do botão */
  outro?: { href: string; rotulo: string };
}

/** Os itens que a pessoa pode fazer (cada um exige a permissão da tela a que leva). */
export function montarPrimeirosPassos(c: ContagemPrimeirosPassos, pode: { equipe: boolean; orcamentos: boolean; ordens: boolean; financeiro: boolean }): Passo[] {
  const p: (Passo & { ver: boolean })[] = [
    { id: "empresa", ver: true, titulo: "Conferir os dados da empresa", feito: c.dadosEmpresa, href: hrefSecaoConfig("empresa"), botao: "Conferir" },
    {
      id: "campo", ver: pode.equipe, titulo: "Cadastrar quem atende em campo", feito: c.comApp, href: "/colaboradores/novo", botao: "Novo colaborador",
      ...(c.euAtendo ? {} : { outro: { href: HREF_EU_ATENDO, rotulo: "Eu atendo em campo" } }),
    },
    c.aguardandoAprovacao && !c.temOs
      ? { id: "orcamento", ver: pode.orcamentos, titulo: "Registrar a aprovação do orçamento", feito: false, href: `/orcamentos/${c.aguardandoAprovacao.id}`, botao: "Abrir o orçamento" }
      : { id: "orcamento", ver: pode.orcamentos, titulo: "Fazer o primeiro orçamento", feito: !!c.orcamento || c.temOs, href: "/orcamentos/novo", botao: "Novo orçamento" },
    { id: "agendar", ver: pode.ordens, titulo: "Agendar a primeira visita", feito: c.temVisita, href: c.osSemVisita ? `/ordens/${c.osSemVisita.id}` : "/ordens/nova", botao: c.osSemVisita ? "Agendar" : "Nova OS" },
    { id: "concluir", ver: pode.ordens, titulo: "Concluir a primeira OS pelo app", feito: c.osConcluida, href: c.euAtendo ? "/tecnico" : "/ordens", botao: c.euAtendo ? "Abrir o app" : "Ver as OS" },
    { id: "receber", ver: pode.financeiro, titulo: "Registrar o primeiro recebimento", feito: c.recebeu, href: "/financeiro/contas-receber?periodo=todos", botao: "Contas a receber" },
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

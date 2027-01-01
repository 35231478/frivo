/**
 * Leva H — o CABEÇALHO da ficha do cliente: só o que importa (regra pura, sem banco).
 *  - "Inadimplente" só quando há valor em atraso (com o valor só para quem vê o financeiro); adimplente não mostra nada;
 *  - contratos só se houver contrato ativo (link aos ativos só para quem vê contratos); "a receber em 30 dias" só
 *    quando há valor (e só para quem vê o financeiro);
 *  - a visita (24/12): a em andamento ou a atrasada, e a próxima, com o dia, a hora e quem vai (link da OS);
 *  - "Inativo" só quando o cliente está inativo (ativo é o normal: não ocupa espaço);
 *  - o botão único "Novo ▾": só os itens que o perfil permite, e só para cliente ativo.
 */
import { formatarMoeda } from "@/lib/utils";
import type { TomStatus } from "@/components/ui/status-pill";
import type { Acao } from "@/lib/permissoes";
import { avaliacoesTexto, mediaTexto } from "@/lib/clientes/satisfacao";
import { visitasDoCabecalho, type SinalDeVisita, type VisitaDoCliente } from "@/lib/clientes/visitas-cabecalho";

/** `icone: "estrela"`: o selo da satisfação leva o ícone Star na frente (como a lista), não um caractere no texto */
export interface SinalCliente { id: "etiquetas" | "aPagarVencido" | "aPagar" | "inativo" | SinalDeVisita["id"] | "inadimplente" | "contratos" | "aReceber" | "satisfacao"; rotulo: string; tom: TomStatus; href?: string; titulo?: string; icone?: "estrela" }

export interface DadosDoCabecalho {
  clienteId: string;
  ativo: boolean;
  valorEmAtraso: number;
  totalProximos30Dias: number;
  contratosAtivos: number;
  /** Média das notas do aceite (1 a 5) e quantas avaliações; sem avaliação, nada */
  satisfacao?: { media: number | null; avaliacoes: number } | null;
  /** As visitas em aberto (lib/clientes/visitas-cabecalho-server): vazio para quem não vê as OS */
  visitas?: VisitaDoCliente[];
  /** Quem vê o contas a receber: o "Inadimplente" vira link para as contas vencidas do cliente */
  podeVerReceber?: boolean;
  /** Quem não vê o financeiro não recebe os valores: só se há atraso ("Inadimplente", sem o valor) */
  emAtraso?: boolean;
  /** O cadastro também é fornecedor: as duas etiquetas aparecem na ficha (só cliente é o normal: não ocupa espaço) */
  etiquetas?: string[];
  /** O lado do fornecedor, à parte do a receber; null para quem não vê o contas a pagar (lib/clientes/a-pagar-server) */
  aPagar?: LadoAPagar | null;
  /** Quem vê os contratos: "N contratos ativos" vira link para os contratos ativos do cliente */
  podeVerContratos?: boolean;
}

/** As contas a pagar do fornecedor do mesmo cadastro */
export interface LadoAPagar { fornecedorId: string; vencido: number; proximos30Dias: number }

/** As etiquetas para o topo da ficha: só quando há Fornecedor no meio */
export const etiquetasDoTopo = (perfis: { cliente: boolean; fornecedor: boolean }) =>
  perfis.fornecedor ? [...(perfis.cliente ? ["Cliente"] : []), "Fornecedor"] : [];

/** IN-20: o cliente se inativa (como os locais e os contatos). O texto da confirmação, igual na lista e na ficha */
export const TEXTO_INATIVAR_CLIENTE = "O cadastro sai da lista e fica na situação Inativo. Nada é apagado: as OS, os contratos e o histórico continuam.";
export const TEXTO_REATIVAR_CLIENTE = "O cadastro volta para a lista.";

const centavos = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

export function sinaisDoCliente(d: DadosDoCabecalho): SinalCliente[] {
  const s: SinalCliente[] = [];
  if (d.etiquetas?.length) s.push({ id: "etiquetas", rotulo: d.etiquetas.join(" e ").replace(" e Fornecedor", " e fornecedor"), tom: "previsto" });
  if (!d.ativo) s.push({ id: "inativo", rotulo: "Inativo", tom: "previsto" });
  for (const v of visitasDoCabecalho(d.visitas ?? [])) s.push({ id: v.id, rotulo: v.rotulo, titulo: v.titulo, href: `/ordens/${v.osId}`, tom: v.id === "visitaAtrasada" ? "atrasado" : v.id === "visitaEmAndamento" ? "atencao" : "acento" });
  const atraso = centavos(d.valorEmAtraso);
  if (atraso > 0 || d.emAtraso) s.push({ id: "inadimplente", rotulo: atraso > 0 ? `Inadimplente · ${formatarMoeda(atraso)} em atraso` : "Inadimplente", tom: "atrasado", ...(d.podeVerReceber ? { href: `/financeiro/contas-receber?clienteId=${d.clienteId}&card=VENCIDO&periodo=todos` } : {}) });
  if (d.contratosAtivos > 0) s.push({ id: "contratos", rotulo: `${d.contratosAtivos} contrato${d.contratosAtivos > 1 ? "s" : ""} ativo${d.contratosAtivos > 1 ? "s" : ""}`, tom: "ok", ...(d.podeVerContratos ? { href: `/contratos?clienteId=${d.clienteId}&status=ATIVO` } : {}) });
  const aReceber = centavos(d.totalProximos30Dias);
  if (aReceber > 0) s.push({ id: "aReceber", rotulo: `A receber em 30 dias · ${formatarMoeda(aReceber)}`, tom: "acento" });
  // O que se deve ao mesmo cadastro, nunca somado nem descontado do a receber
  const pagarHref = d.aPagar ? `/financeiro/contas-pagar?fornecedorId=${encodeURIComponent(d.aPagar.fornecedorId)}&periodo=todos` : "";
  const vencido = centavos(d.aPagar?.vencido ?? 0), aPagar = centavos(d.aPagar?.proximos30Dias ?? 0);
  if (vencido > 0) s.push({ id: "aPagarVencido", rotulo: `A pagar vencido · ${formatarMoeda(vencido)}`, tom: "atencao", href: `${pagarHref}&card=VENCIDO` });
  if (aPagar > 0) s.push({ id: "aPagar", rotulo: `A pagar em 30 dias · ${formatarMoeda(aPagar)}`, tom: "previsto", href: `${pagarHref}&card=EM_ABERTO` });
  const sat = d.satisfacao;
  if (sat && sat.avaliacoes > 0 && sat.media != null) s.push({ id: "satisfacao", rotulo: `${mediaTexto(sat.media)} (${sat.avaliacoes})`, icone: "estrela", tom: "previsto", titulo: `Média ${mediaTexto(sat.media)} de 5 em ${avaliacoesTexto(sat.avaliacoes)} no aceite das OS` });
  return s;
}

/** Vê o financeiro do cliente (contas a receber ou faturas)? Só então os valores saem do servidor */
export const veFinanceiroDoCliente = (pode: (modulo: string, acao: Acao) => boolean) => pode("financeiro", "contasReceber") || pode("financeiro", "medicoes");

/**
 * O que a página manda para o cabeçalho: quem vê o financeiro recebe os valores; quem não vê, só se há atraso
 * (os valores nem saem do servidor).
 */
export function valoresDoCabecalho(f: { valorEmAtraso: number; totalProximos30Dias: number }, veFinanceiro: boolean) {
  const emAtraso = centavos(f.valorEmAtraso) > 0;
  return veFinanceiro ? { valorEmAtraso: f.valorEmAtraso, totalProximos30Dias: f.totalProximos30Dias, emAtraso } : { emAtraso };
}

/** As perdas do cliente (12 meses): o aviso vale para todos; o valor, só para quem vê o financeiro */
export function perdasParaTela<P extends { valor?: number }>(perdas: P, veFinanceiro: boolean): P {
  if (veFinanceiro) return perdas;
  const { valor: _v, ...resto } = perdas;
  return resto as P;
}

export interface ItemNovo { id: "os" | "equipamento" | "reclamacao" | "orcamento" | "contrato" | "documentacao"; rotulo: string; href: string }

/**
 * O "Novo ▾" da ficha: o que se cria a partir do cliente, já com o cliente escolhido. Vazio = sem botão.
 * `ocorrencias`: as Pendências técnicas estão ligadas na empresa (sem elas, a reclamação não tem onde ficar).
 */
export function itensDoNovo(clienteId: string, ativo: boolean, pode: (modulo: string, acao: Acao) => boolean, ocorrencias = false): ItemNovo[] {
  if (!ativo) return [];
  const q = `clienteId=${encodeURIComponent(clienteId)}`;
  const itens: (ItemNovo & { ok: boolean })[] = [
    { id: "os", rotulo: "Ordem de serviço", href: `/ordens/nova?${q}`, ok: pode("ordens", "criar") },
    { id: "equipamento", rotulo: "Equipamento", href: `/equipamentos/novo?${q}&de=${encodeURIComponent(`/clientes/${clienteId}`)}`, ok: pode("equipamentos", "criar") },
    { id: "reclamacao", rotulo: "Reclamação do cliente", href: `/ocorrencias?registrar=reclamacao&${q}`, ok: ocorrencias && pode("ocorrencias", "tratarReclamacao") },
    { id: "orcamento", rotulo: "Orçamento", href: `/orcamentos/novo?${q}`, ok: pode("orcamentos", "criar") },
    { id: "contrato", rotulo: "Contrato", href: `/contratos/novo?${q}`, ok: pode("contratos", "criar") },
    { id: "documentacao", rotulo: "Envio de documentação da equipe", href: `/documentacao-equipe/novo?${q}`, ok: pode("documentos", "enviar") },
  ];
  return itens.filter((i) => i.ok).map(({ ok: _ok, ...i }) => i);
}

/**
 * Frente F, item 6: os atalhos da LINHA do cliente na lista: "Orçar" e "Vender", já com o cliente escolhido.
 *  - Orçar → orçamento novo (Orçamentos › Criar, módulo Orçamentos);
 *  - Vender → a Nova venda do Conta Azul: o formulário do orçamento com Venda avulsa marcada (?venda=avulsa), que já
 *    sai aprovada ao salvar. Pede Orçamentos › Criar e Aprovar (sem Aprovar a venda avulsa abriria como Orçamento,
 *    igual ao Orçar, então o atalho some).
 * Só para cliente ativo (o inativo não recebe orçamento nem fatura nova); sem permissão ou sem módulo, o atalho some.
 */
export interface AtalhoDaLinha { id: "orcar" | "vender"; rotulo: string; titulo: string; href: string }
export function atalhosDaLinha(clienteId: string, ativo: boolean, pode: (modulo: string, acao: Acao) => boolean, tem: (modulo: string) => boolean): AtalhoDaLinha[] {
  if (!ativo) return [];
  const q = `clienteId=${encodeURIComponent(clienteId)}`;
  const itens: (AtalhoDaLinha & { ok: boolean })[] = [
    { id: "orcar", rotulo: "Orçar", titulo: "Novo orçamento para este cliente", href: `/orcamentos/novo?${q}`, ok: tem("orcamentos") && pode("orcamentos", "criar") },
    { id: "vender", rotulo: "Vender", titulo: "Nova venda avulsa para este cliente", href: `/orcamentos/novo?${q}&venda=avulsa`, ok: tem("orcamentos") && pode("orcamentos", "criar") && pode("orcamentos", "aprovar") },
  ];
  return itens.filter((i) => i.ok).map(({ ok: _ok, ...i }) => i);
}

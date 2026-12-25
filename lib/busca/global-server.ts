/**
 * Busca do topo no servidor (auditoria 05/12, D1). Empresa sempre da sessão; cada grupo passa pela regra de
 * acesso da lista dele (lib/busca/global › gruposDaBusca) e pela sugestão da lista (lib/listas/sugestoes), com o
 * escopo "Ver só os próprios" de OS e orçamentos. A OS é achada em qualquer período (a lista abre no mês).
 *
 * Prova de 22/12 (a "busca de funcionalidades e registros" do Conta Azul): também as telas (lib/busca/telas), as contas
 * a receber e a pagar (pelo número ou pela descrição; a folha fica fora para quem não a vê) e os fornecedores.
 */
import { SEM_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { MIN_LETRAS_BUSCA } from "@/lib/listagem";
import { sugerir } from "@/lib/listas/sugestoes";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import { condicoesDaFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { hojeBR } from "@/lib/periodo";
import { CONTA_EM_ABERTO, notaDaConta } from "./notas";
import { notasDasOs } from "./notas-server";
import { telasDaBusca } from "./telas";
import { LIMITE_POR_GRUPO, TITULO_EXTRA, gruposDaBusca, tituloDoGrupo, verTudoNoGrupo, type GrupoResultado } from "./global";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

export interface QuemBuscaNoTopo { id: string; empresaId: string; permissoes: Permissoes | null | undefined; role?: string | null; somenteLeitura?: boolean }

const contem = (termo: string) => ({ contains: termo, mode: "insensitive" as const });
const detalheConta = (valor: unknown, venc: Date | null, nome: string) =>
  [nome, formatarMoeda(Number(valor)), venc ? `vence ${formatarData(venc)}` : null].filter(Boolean).join(" · ");

/**
 * Contas a receber pelo número, pela descrição ou pelo cliente (24/12: quem pede a segunda via do boleto diz o nome). As
 * em aberto primeiro, da vencida mais antiga para a próxima a vencer; o que sobrar do limite, as mais novas.
 */
async function contasDoTermo(empresaId: string, termo: string) {
  const where = await ignorarAcento("ContaReceber", empresaId, {
    empresaId, excluidaEm: null, OR: [{ numero: contem(termo) }, { descricao: contem(termo) }, { cliente: { nome: contem(termo) } }, { cliente: { nomeFantasia: contem(termo) } }],
  });
  const select = { id: true, numero: true, descricao: true, valor: true, status: true, dataVencimento: true, cliente: { select: { nome: true, nomeFantasia: true } } } as const;
  const abertas = await prisma.contaReceber.findMany({ where: { AND: [where, { status: { in: [...CONTA_EM_ABERTO] } }] }, orderBy: [{ dataVencimento: "asc" }, { id: "asc" }], take: LIMITE_POR_GRUPO, select });
  const faltam = LIMITE_POR_GRUPO - abertas.length;
  if (!faltam) return abertas;
  return [...abertas, ...await prisma.contaReceber.findMany({ where: { AND: [where, { status: { notIn: [...CONTA_EM_ABERTO] } }] }, orderBy: [{ dataVencimento: "desc" }, { id: "asc" }], take: faltam, select })];
}

/** Contas a receber, contas a pagar e fornecedores: cada um com a permissão da tela que o link abre */
async function registrosFinanceiros(u: QuemBuscaNoTopo, termo: string, desligados: ModulosDesligados | null | undefined): Promise<GrupoResultado[]> {
  const role = u.role ?? undefined;
  const ok = (acao: "visualizar" | "contasReceber") => pode(u.permissoes, "financeiro", acao, role) && !permissaoDeModuloDesligado(desligados, "financeiro", acao);
  const verReceber = ok("contasReceber");
  const verPagar = ok("visualizar");
  const folha = verPagar && semFolhaPara(u) ? (await condicoesDaFolha(u.empresaId)).semFolha : null;
  const [receber, pagar, fornecedores] = await Promise.all([
    verReceber ? contasDoTermo(u.empresaId, termo) : [],
    verPagar ? prisma.contaPagar.findMany({
      where: await ignorarAcento("ContaPagar", u.empresaId, { empresaId: u.empresaId, AND: [{ OR: [{ numero: contem(termo) }, { descricao: contem(termo) }, { fornecedor: contem(termo) }] }, SEM_DESPESA_EXCLUIDA, ...(folha ? [folha] : [])] }),
      orderBy: [{ dataVencimento: "desc" }], take: LIMITE_POR_GRUPO,
      select: { id: true, numero: true, descricao: true, valorTotal: true, dataVencimento: true, fornecedor: true },
    }) : [],
    verPagar ? prisma.fornecedor.findMany({
      // Pelo CNPJ/CPF só quando a busca é um documento (com ou sem pontuação): "CP-77" não acha o CNPJ que tem 77
      where: await ignorarAcento("Fornecedor", u.empresaId, { empresaId: u.empresaId, OR: [{ nome: contem(termo) }, ...(/^[\d./-]+$/.test(termo) ? [{ documento: contem(termo.replace(/\D/g, "")) }] : [])] }),
      orderBy: [{ ativo: "desc" }, { nome: "asc" }], take: LIMITE_POR_GRUPO, select: { id: true, nome: true, documento: true, ativo: true },
    }) : [],
  ]);
  const grupos: GrupoResultado[] = [
    { id: "receber", titulo: TITULO_EXTRA.receber, itens: receber.map((c) => ({
      id: c.id, rotulo: `${c.numero} · ${c.descricao}`, detalhe: nomeDoCliente(c.cliente), nota: notaDaConta({ valor: c.valor, status: c.status, vencimento: c.dataVencimento }, hojeBR()), href: hrefContaReceber(c.id),
    })) },
    { id: "pagar", titulo: TITULO_EXTRA.pagar, itens: pagar.map((c) => ({
      id: c.id, rotulo: `${c.numero} · ${c.descricao}`, detalhe: detalheConta(c.valorTotal, c.dataVencimento, c.fornecedor), href: hrefDetalhePagar(c.id),
    })) },
    { id: "fornecedores", titulo: TITULO_EXTRA.fornecedores, itens: fornecedores.map((f) => ({
      id: f.id, rotulo: f.nome, detalhe: [f.documento, f.ativo ? null : "Inativo"].filter(Boolean).join(" · ") || null,
      href: `/financeiro/fornecedores?${new URLSearchParams({ q: f.nome })}`,
    })) },
  ];
  return grupos;
}

export async function buscarNoTopo(u: QuemBuscaNoTopo, q: string): Promise<GrupoResultado[]> {
  const termo = q.trim();
  if (termo.length < MIN_LETRAS_BUSCA || !u.empresaId) return [];
  const desligados = await modulosDesligados(u.empresaId);
  const grupos = gruposDaBusca(u, desligados);
  const quem = { permissoes: u.permissoes, role: u.role ?? undefined, id: u.id };
  const [achados, financeiros] = await Promise.all([
    Promise.all(grupos.map(async (g) => {
      const achadas = (await sugerir(g, u.empresaId, termo, quem, { todoPeriodo: true }))
        // sem link não entra: a busca do topo só leva a uma ficha que existe e que a pessoa pode abrir
        .filter((s): s is typeof s & { href: string } => !!s.href);
      const mostradas = achadas.slice(0, LIMITE_POR_GRUPO);
      const notas = g === "ordens" ? await notasDasOs(u.empresaId, mostradas.map((s) => s.id)) : null;
      const itens = notas ? mostradas.map((s) => ({ ...s, nota: notas.get(s.id) })) : mostradas;
      return { id: g, titulo: tituloDoGrupo(g), itens, ...(achadas.length > itens.length ? { verTudo: verTudoNoGrupo(g, termo) } : {}) } as GrupoResultado;
    })),
    registrosFinanceiros(u, termo, desligados),
  ]);
  const telas: GrupoResultado = { id: "telas", titulo: TITULO_EXTRA.telas, itens: telasDaBusca(termo, u, desligados) };
  return [telas, ...achados, ...financeiros].filter((g) => g.itens.length > 0);
}

import { CONTATO_DO_CLIENTE_INTEIRO } from "@/lib/portal/avisos-local";
import { prisma } from "@/lib/prisma";
import { localUnicoAtivo } from "@/lib/locais/unico";
import { ErroRefEmpresa } from "@/lib/ref-empresa";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { validadePadrao } from "@/lib/orcamentos/calculo";
import { diasValidadeValidos } from "@/lib/orcamentos/proposta";
import { opcoesDoDocumento } from "@/lib/orcamentos/documento-opcoes";
import { regraDeCobranca } from "@/lib/orcamentos/materiais";
import { camposCondicoes } from "@/lib/orcamento-helpers";

/**
 * Padrões do orçamento NOVO (Configurações › Orçamento + RT padrão do cadastro da empresa). A tela
 * já abre com eles preenchidos; o servidor usa os mesmos quando um campo não vem no corpo. Cada
 * orçamento grava os seus valores: mudar o padrão depois não mexe nos orçamentos que já existem.
 */
export async function padroesOrcamento(empresaId: string) {
  const [cfg, empresa] = await Promise.all([
    prisma.configuracao.findUnique({
      where: { empresaId },
      select: {
        orcamentoValidadeDias: true, orcamentoGarantiaServico: true, orcamentoGarantiaPecas: true,
        orcamentoNaoIncluso: true, orcamentoNormas: true,
        orcamentoMostrarMateriais: true, orcamentoCobrancaMateriais: true,
      },
    }),
    prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { responsavelTecnico: { select: { id: true, ativo: true, tipo: true, empresaId: true } } },
    }),
  ]);
  const rt = empresa?.responsavelTecnico;
  return {
    validadeDias: diasValidadeValidos(cfg?.orcamentoValidadeDias),
    garantiaServico: cfg ? cfg.orcamentoGarantiaServico : "90 dias",
    garantiaPecas: cfg ? cfg.orcamentoGarantiaPecas : "Conforme garantia do fabricante",
    naoIncluso: cfg?.orcamentoNaoIncluso ?? null,
    normas: cfg?.orcamentoNormas ?? [],
    // Leva D / "Orçamento E": a opção do documento do cliente (materiais dentro do serviço, sem valor; ligada por padrão)
    ...opcoesDoDocumento({ mostrarMateriais: cfg?.orcamentoMostrarMateriais }),
    // "Orçamento E2": como a empresa cobra os materiais (o orçamento novo nasce com ela)
    cobrancaMateriais: regraDeCobranca(cfg?.orcamentoCobrancaMateriais),
    // RT padrão só vale se ainda for um responsável técnico ativo da empresa
    responsavelTecnicoId: rt && rt.ativo && rt.tipo === "RESPONSAVEL_TECNICO" && rt.empresaId === empresaId ? rt.id : null,
  };
}

export type PadroesOrcamento = Awaited<ReturnType<typeof padroesOrcamento>>;

/** Validade do orçamento novo: hoje (Brasília) + os dias do padrão, gravada como dia civil (como a tela manda). */
export function validadeDoPadrao(dias: number): Date {
  return diaCivilDeChave(validadePadrao(chaveHojeBR(), dias))!;
}

/**
 * Os campos com que nasce o orçamento que o sistema cria sozinho (ocorrência do PMOC, lead do site): os mesmos padrões
 * de Configurações que o POST /api/orcamentos usa quando o campo não vem no corpo.
 */
export function camposDosPadroes(p: PadroesOrcamento) {
  return {
    validadeEm: validadeDoPadrao(p.validadeDias),
    ...camposCondicoes({}, p),
    mostrarMateriais: p.mostrarMateriais,
    cobrancaMateriais: p.cobrancaMateriais,
    responsavelTecnicoId: p.responsavelTecnicoId,
  };
}

/**
 * Destinatário do orçamento ("Para:"): a unidade e o contato A/C precisam ser DO CLIENTE do
 * orçamento (e da empresa da sessão). Id de outro cliente/empresa = 400, sem dizer se existe.
 */
export async function validarDestinatario(
  empresaId: string, clienteId: string, unidadeId: string | null | undefined, contatoClienteId: string | null | undefined,
) {
  const [u, c] = await Promise.all([
    unidadeId ? prisma.unidade.count({ where: { id: unidadeId, empresaId, clienteId } }) : Promise.resolve(1),
    contatoClienteId ? prisma.contatoCliente.count({ where: { id: contatoClienteId, empresaId, clienteId } }) : Promise.resolve(1),
  ]);
  if (!u) throw new ErroRefEmpresa("Local inválido. Escolha um local deste cliente.");
  if (!c) throw new ErroRefEmpresa("Contato inválido: escolha um contato deste cliente.");
}

/**
 * Destinatário sugerido para o orçamento novo quando a tela não mandou: a unidade da OS de origem
 * (se as OS vinculadas forem de uma unidade só) ou, sem ela, o único local ativo do cliente, e o contato A/C: o responsável por essa unidade; sem ele, o contato
 * principal ativo do cliente. Quem só tem acesso a outros locais não é sugerido.
 */
export async function destinatarioSugerido(empresaId: string, clienteId: string, ordensIds: readonly string[], unidadeEscolhida?: string | null) {
  const ordens = await (ordensIds.length
      ? prisma.ordemServico.findMany({ where: { id: { in: [...ordensIds] }, empresaId, clienteId }, select: { unidadeId: true } })
      : Promise.resolve([]));
  const unidades = [...new Set(ordens.map((o) => o.unidadeId).filter((x): x is string => !!x))];
  // Sem OS que diga onde, o cliente com um local só já vem com ele (com vários, quem escolhe é a pessoa)
  const unidadeId = unidades.length === 1 ? unidades[0] : unidades.length ? null : localUnicoAtivo(
    await prisma.unidade.findMany({ where: { empresaId, clienteId, ativo: true }, take: 2, select: { id: true } }));
  const doLocal = unidadeEscolhida || unidadeId;
  const responsavel = doLocal
    ? (await prisma.unidade.findFirst({ where: { id: doLocal, empresaId, clienteId }, select: { contatoResponsavel: { select: { id: true, ativo: true } } } }))?.contatoResponsavel
    : null;
  if (responsavel?.ativo) return { unidadeId, contatoClienteId: responsavel.id };
  const contato = await prisma.contatoCliente.findFirst({
    where: {
      empresaId, clienteId, ativo: true,
      // Sem local definido, todos os contatos seguem valendo
      ...(doLocal && { OR: [...CONTATO_DO_CLIENTE_INTEIRO.OR, { locaisPortal: { some: { unidadeId: doLocal } } }] }),
    },
    orderBy: [{ principal: "desc" }, { criadoEm: "asc" }],
    select: { id: true },
  });
  return { unidadeId, contatoClienteId: contato?.id ?? null };
}

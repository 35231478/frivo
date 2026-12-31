/**
 * Anotações 02/12 — o que a VISUALIZAÇÃO (/contratos/[id]) e a EDIÇÃO (/contratos/[id]/editar) do contrato
 * carregam igual (um jeito só): os relacionamentos do contrato e os planos de manutenção ligados a ele.
 * Sempre presos à empresa da sessão (quem chama passa `where: { id, empresaId }`).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SELECT_CONTATO_ORGAO } from "@/lib/contratos/publico-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { CAMPOS_REGRA_ATENDIMENTO } from "@/lib/atendimento/prazo";
import { hrefNovoPlanoDoContrato, type PlanoDoContrato } from "@/components/pmoc/pmoc-do-contrato";
import { locaisDoContrato } from "@/lib/pmoc-do-contrato-server";
import { locaisSemPlano, type LocalDoContrato } from "@/lib/pmoc-do-contrato";
import { dataISO, efeitoDoContrato } from "@/lib/pmoc";
import { locaisFora } from "@/lib/contratos/locais-fora-server";

/** Os relacionamentos que a edição usa (a visualização soma os dela por cima) */
export const INCLUIR_CONTRATO = {
  responsavelTecnico: { select: { id: true, nome: true, crea: true, formacao: true, registroUf: true, rnp: true } },
  unidades: { include: { unidade: true } },
  // Anotações 01/12 (D): a ART do contrato é o item aberto que aponta para ele, numa ART aberta (lib/arts/do-contrato)
  artItens: { where: { encerradoEm: null, art: { encerradaEm: null } }, orderBy: { criadoEm: "desc" }, select: { artId: true }, take: 1 },
  anexos: { select: { id: true, nome: true, tipo: true, tamanho: true, categoria: true, criadoEm: true }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }] },
  reajustes: { orderBy: [{ data: "desc" }, { id: "desc" }], include: { usuario: { select: { nome: true } } } },
  historicoStatus: { include: { usuario: { select: { id: true, nome: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
  recorrenciasLocais: true,
  prazosAtendimento: { select: CAMPOS_REGRA_ATENDIMENTO },
  vendedor: { select: { id: true, nome: true } },
  // Equipe da preventiva: uma equipe OU um colaborador
  equipePreventiva: { select: { id: true, nome: true, status: true } },
  tecnicoPreventiva: { select: { id: true, nome: true, ativo: true } },
  equipeReserva: { select: { id: true, nome: true, status: true } },
  tecnicoReserva: { select: { id: true, nome: true, ativo: true } },
  // Contrato público: quem fiscaliza e quem cuida do contrato no órgão
  fiscal: { select: SELECT_CONTATO_ORGAO },
  gestor: { select: SELECT_CONTATO_ORGAO },
  // Contratos PR2: a classificação e a conta de recebimento das cobranças, pelo nome
  categoriaFinanceira: { select: { nome: true } },
  centroCusto: { select: { nome: true } },
  contaBancaria: { select: { nome: true } },
  // Contratos (itens, 15/12): os itens de serviço, na ordem da tela
  itens: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }, { id: "asc" }], include: { servico: { select: { nome: true, codigo: true } } } },
} satisfies Prisma.ContratoInclude;

interface Quem { permissoes: Permissoes | null | undefined; role?: string; empresaId: string }

/**
 * A OS periódica vem do plano de manutenção (anotação do dono, 30/11): os planos ligados a este contrato e o atalho
 * para criar um — só para quem vê PMOC, com o módulo ligado (null = a seção não aparece). A recorrência de OS antiga
 * (só leitura) não gera mais OS: o aviso pede o plano.
 */
export async function planosDoContrato(u: Quem, c: { id: string; clienteId: string; status?: string; dataFim?: Date | null; recorrencia: boolean; unidades: { unidadeId: string }[]; recorrenciasLocais: { ativa: boolean }[] }):
  Promise<{ planos: PlanoDoContrato[]; novoHref: string | null; recorrenciaAntiga: boolean; locaisSemPlano: { contratoId: string; nomes: string[] } | null; contratoFim: string | null; contratoStatus: string | null; locaisIds: string[]; locaisFora: { id: string; nome: string }[]; publicar: { contratoId: string; clienteId: string; locais: LocalDoContrato[] } | null } | null> {
  const vePmoc = pode(u.permissoes, "pmoc", "visualizar", u.role) && (await temModulo(u.empresaId, "pmoc"));
  if (!vePmoc) return null;
  const planos = await prisma.pmoc.findMany({
    where: { empresaId: u.empresaId, contratoId: c.id, ativo: true }, orderBy: [{ dataInicio: "desc" }, { nome: "asc" }],
    select: { id: true, nome: true, status: true, unidadeId: true, dataInicio: true, dataExpiracao: true },
  });
  const podeCriarPlano = pode(u.permissoes, "pmoc", "criar", u.role);
  // Item 3 (PMOC 12/2026): os locais cobertos que ainda não têm plano ligado a este contrato (o "Criar planos para os
  // locais sem plano" cria um rascunho por local, de uma vez; só para quem cria plano)
  const podeEditarPlano = pode(u.permissoes, "pmoc", "editar", u.role);
  const locais = podeCriarPlano || (podeEditarPlano && planos.length) ? (await locaisDoContrato(u.empresaId, c.id)) ?? [] : [];
  const semPlano = podeCriarPlano ? locaisSemPlano(locais).map((l) => l.nome) : [];
  return {
    planos,
    // PMOC do zero: publicar todos os rascunhos e pedir a assinatura do cliente, também daqui (contrato em vigor)
    publicar: podeEditarPlano && planos.length && !efeitoDoContrato(c.status ? { status: c.status } : null) ? { contratoId: c.id, clienteId: c.clienteId, locais } : null,
    locaisSemPlano: semPlano.length ? { contratoId: c.id, nomes: semPlano } : null,
    novoHref: podeCriarPlano ? hrefNovoPlanoDoContrato({ id: c.id, clienteId: c.clienteId, unidadeIds: c.unidades.map((x) => x.unidadeId) }) : null,
    recorrenciaAntiga: c.recorrencia || c.recorrenciasLocais.some((r) => r.ativa),
    // O plano que termina antes do contrato (o renovado, por exemplo) ganha o aviso na aba
    contratoFim: dataISO(c.dataFim ?? null),
    // D4: suspenso pausa os planos; cancelado/encerrado os encerra
    contratoStatus: c.status ?? null,
    // O plano do local que saiu do contrato continua gerando OS até alguém inativar: ganha o aviso
    locaisIds: c.unidades.map((x) => x.unidadeId),
    // Os locais com plano ativo que o contrato não cobre: a mesma conferência de Pendências
    locaisFora: c.unidades.length ? (await locaisFora(u.empresaId, { clienteId: c.clienteId })).find((x) => x.contratoId === c.id)?.locais ?? [] : [],
  };
}

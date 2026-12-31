/**
 * PORTAL › LOCAIS: a leitura do resumo por local (regras em lib/portal/locais). Cada número sai do mesmo leitor da tela
 * dele (Equipamentos, Documentos, Chamados, "Para aprovar ou assinar"), com o mesmo escopo: o resumo não mostra nada que a
 * pessoa não veja lá, e os números batem.
 */
import { prisma } from "@/lib/prisma";
import type { PortalSession } from "@/lib/auth-portal";
import { escopoDasOs, locaisDoPortal } from "@/lib/portal-server";
import { locaisDoContato } from "@/lib/portal/escopo-local";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";
import { equipamentosDoPortal } from "@/lib/portal/equipamentos-server";
import { atencaoNoPortal, ondeAtencaoDoCliente } from "@/lib/ocorrencias/portal-server";
import { laudosSemPlanoDoPortal, planosDoPortal } from "@/lib/pmoc-portal-server";
import { orcamentosQueOContatoAprova } from "@/lib/portal/orcamento-local-server";
import { osDoPortal, SELECT_OS_PORTAL, tiposDeVisitaProgramada } from "@/lib/portal/inicio-server";
import { podeResponder } from "@/lib/orcamentos/ciclo";
import { chaveDiaBR } from "@/lib/fuso";
import { MINIMO_DE_LOCAIS, ordenarLocais, type LocalDoPortal } from "@/lib/portal/locais";

type Contato = PortalSession["user"];
const ABERTOS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;

/** O item "Locais" do menu e o atalho do Início: só para quem vê vários locais */
export const temResumoDeLocais = async (user: Contato): Promise<boolean> => (await locaisDoPortal(user, { soAtivos: true })).length >= MINIMO_DE_LOCAIS;

export async function resumoDosLocais(user: Contato, agora = new Date()): Promise<LocalDoPortal[]> {
  const { empresaId, clienteId } = user;
  const modulos = await modulosDoPortal(empresaId);
  const permissoes = permissoesComModulos(user.permissoes, modulos);
  const verEquip = !!permissoes.verEquipamentos;
  const verPmoc = !!permissoes.verDocumentos && modulos.pmoc;
  const verChamados = !!(permissoes.verOS || permissoes.abrirChamados);
  const filtroOrcamentos = modulos.orcamentos ? await orcamentosQueOContatoAprova(user, !!permissoes.verValores) : null;

  const [locais, equipamentos, ocorrencias, planos, laudos, abertas, tiposDeVisita, orcamentos] = await Promise.all([
    locaisDoPortal(user, { soAtivos: true }),
    verEquip ? equipamentosDoPortal(user) : Promise.resolve([]),
    // sem-empresa: a empresa e o cliente estão em ondeAtencaoDoCliente
    verEquip ? atencaoNoPortal(empresaId).then((mostra) => (mostra ? prisma.pmocOcorrencia.findMany({
      where: ondeAtencaoDoCliente(user), select: { tipo: true, equipamentoId: true, equipamento: { select: { unidadeId: true } } },
    }) : [])) : Promise.resolve([]),
    verPmoc ? planosDoPortal(empresaId, clienteId, { verOS: false, locais: locaisDoContato(user) }, agora) : Promise.resolve([]),
    verPmoc ? laudosSemPlanoDoPortal(empresaId, clienteId, [], locaisDoContato(user), agora) : Promise.resolve([]),
    verChamados ? prisma.ordemServico.findMany({
      where: { empresaId, clienteId, status: { in: [...ABERTOS] }, ...escopoDasOs({ ...user, permissoes }) }, select: SELECT_OS_PORTAL,
    }) : Promise.resolve([]),
    verChamados ? tiposDeVisitaProgramada(empresaId) : Promise.resolve(new Set<string>()),
    filtroOrcamentos ? prisma.orcamento.findMany({ where: filtroOrcamentos, select: { status: true, validadeEm: true, unidadeId: true } }) : Promise.resolve([]),
  ]);

  const hoje = chaveDiaBR(agora);
  const linhasOs = abertas.map((o) => osDoPortal(o, tiposDeVisita, agora));
  const noPlano = new Set(planos.filter((p) => p.situacao === "VIGENTE").flatMap((p) => p.locais.map((l) => l.unidadeId)));
  const laudoAtual = new Map(laudos.map((l) => [l.unidadeId, l.laudos.find((x) => x.atual) ?? null] as const));

  return ordenarLocais(locais.map(({ id, nome }): LocalDoPortal => {
    const doLocal = equipamentos.filter((e) => e.localId === id);
    // O mesmo equipamento pode ter mais de uma ocorrência aberta: conta uma vez, pela pior
    const parados = new Set(ocorrencias.filter((o) => o.tipo === "PARADO" && o.equipamento?.unidadeId === id).map((o) => o.equipamentoId));
    const atencao = new Set(ocorrencias.filter((o) => o.tipo !== "PARADO" && o.equipamento?.unidadeId === id && !parados.has(o.equipamentoId)).map((o) => o.equipamentoId));
    const os = linhasOs.filter((o) => o.localId === id);
    const laudo = laudoAtual.get(id);
    return {
      id, nome,
      equipamentos: verEquip ? doLocal.length : null, parados: verEquip ? parados.size : null, atencao: verEquip ? atencao.size : null,
      aAgendar: verEquip ? doLocal.filter((e) => e.situacao === "A_AGENDAR").length : null,
      laudo: laudo ? { situacao: laudo.situacao === "VENCIDO" ? "VENCIDO" : laudo.situacao === "VENCENDO" ? "VENCENDO" : "EM_DIA", validade: laudo.validade }
        : noPlano.has(id) ? { situacao: "SEM_LAUDO", validade: null } : null,
      chamados: verChamados ? os.filter((o) => o.natureza === "chamado").length : null,
      visita: os.map((o) => o.visita).filter((v): v is string => !!v && v >= hoje).sort()[0] ?? null,
      orcamentos: filtroOrcamentos ? orcamentos.filter((o) => o.unidadeId === id && podeResponder(o)).length : null,
    };
  }));
}

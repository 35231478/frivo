/**
 * R1 "Executado por": a CARGA (servidor). Monta a lista de executores do relatório da atividade e do relatório da OS,
 * com a assinatura CONGELADA na conclusão (regras puras em ./executado-por). Tudo filtrado pela empresa.
 */
import { prisma } from "@/lib/prisma";
import { assinaturaComoDataUrl } from "@/lib/colaborador/assinatura-server";
import { configDaOs } from "@/lib/relatorio-os/modelo-server";
import { mostraSecao } from "@/lib/relatorio-os/config";
import { quemAtendeu, type PessoaQueAtendeu } from "@/lib/relatorio-os/quem-atendeu";
import { fotosDasEquipes } from "@/lib/equipes/foto";
import {
  assinaturaVigente, executoresDe, funcaoDoTecnico, registroDoTecnico,
  type AtividadeExecutada, type ExecutorRelatorio, type TecnicoExecutor,
} from "@/lib/relatorio-os/executado-por";

/** A foto de perfil que o relatório mostra: imagem em data URL (SVG e valor antigo que não é imagem ficam de fora) */
export const COM_FOTO_DE_PERFIL = { avatar: { startsWith: "data:image/" }, NOT: { avatar: { startsWith: "data:image/svg" } } } as const;

const SELECT_TECNICO = { id: true, nome: true, crea: true, tipo: true, cargo: { select: { nome: true } } } as const;
const SELECT_ATIVIDADE = {
  status: true, concluidaEm: true,
  tecnico: { select: SELECT_TECNICO },
  tecnicosEquipe: { select: { tecnico: { select: SELECT_TECNICO } }, orderBy: { criadoEm: "asc" } },
  // A9: com os presentes informados pelo app, só eles executaram
  presentesEm: true, presentes: { select: { tecnicoId: true } },
} as const;

/** Os executores com a assinatura vigente na conclusão de cada um (lida do histórico, nunca do cadastro atual) */
async function montar(empresaId: string, execs: { tecnico: TecnicoExecutor; momento: Date | null }[]): Promise<ExecutorRelatorio[]> {
  const comMomento = execs.filter((e) => e.momento);
  const ate = comMomento.reduce<Date | null>((m, e) => (!m || e.momento! > m ? e.momento : m), null);
  const historico = ate ? await prisma.tecnicoAssinatura.findMany({
    where: { empresaId, tecnicoId: { in: comMomento.map((e) => e.tecnico.id) }, criadoEm: { lte: ate } },
    orderBy: { criadoEm: "asc" },
    select: { tecnicoId: true, criadoEm: true, url: true, chave: true },
  }) : [];
  // Anotação 07/12: quem tem foto de perfil (só o id: a foto em si não passa por aqui)
  const comFoto = execs.length ? new Set((await prisma.tecnico.findMany({
    where: { empresaId, id: { in: execs.map((e) => e.tecnico.id) }, ...COM_FOTO_DE_PERFIL }, select: { id: true },
  })).map((t) => t.id)) : new Set<string>();
  return Promise.all(execs.map(async ({ tecnico: t, momento }) => {
    const vigente = assinaturaVigente(historico, t.id, momento);
    return {
      tecnicoId: t.id, nome: t.nome, funcao: funcaoDoTecnico(t), registro: registroDoTecnico(t.crea), concluidoEm: momento,
      assinatura: vigente ? await assinaturaComoDataUrl(vigente, empresaId) : null,
      foto: comFoto.has(t.id),
    };
  }));
}

/** O relatório da ATIVIDADE: o responsável e a equipe dela; a conclusão é a da atividade */
export async function executadoPorDaAtividade(atividadeId: string, empresaId: string): Promise<ExecutorRelatorio[]> {
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId },
    select: { ...SELECT_ATIVIDADE, ordemServico: { select: { dataConclusao: true } } },
  });
  if (!a) return [];
  return montar(empresaId, executoresDe([a as AtividadeExecutada], a.ordemServico.dataConclusao));
}

/** O relatório da OS: cada técnico que executou alguma atividade (sem repetir), com a conclusão mais recente dele */
export async function executadoPorDaOs(osId: string, empresaId: string): Promise<ExecutorRelatorio[]> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { dataConclusao: true, atividades: { orderBy: { criadoEm: "asc" }, select: SELECT_ATIVIDADE } },
  });
  if (!os) return [];
  return montar(empresaId, executoresDe(os.atividades as AtividadeExecutada[], os.dataConclusao));
}

/** Quem esteve numa visita: os presentes (o responsável primeiro) e a equipe dela, quando a equipe tem foto */
export interface PresentesDaAtividade { pessoas: PessoaQueAtendeu[]; equipeComFoto: string | null }

/** "Foto de quem atendeu" no relatório da OS: os presentes de cada atividade, pela mesma regra do PDF. Só o id: a foto sai pela rota */
export async function quemAtendeuNaOs(osId: string, empresaId: string): Promise<Map<string, PresentesDaAtividade>> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { atividades: { select: { id: true, tecnicoId: true, equipeId: true, ...SELECT_ATIVIDADE } } },
  });
  if (!os) return new Map();
  const porAtividade = os.atividades.map((a) => ({ a, tecnicos: executoresDe([a as AtividadeExecutada]).map((e) => e.tecnico) }));
  const ids = [...new Set(porAtividade.flatMap((x) => x.tecnicos.map((t) => t.id)))];
  const equipes = [...new Set(os.atividades.flatMap((a) => (a.equipeId ? [a.equipeId] : [])))];
  const [fotos, fotosEquipe] = await Promise.all([
    ids.length ? prisma.tecnico.findMany({ where: { empresaId, id: { in: ids }, ...COM_FOTO_DE_PERFIL }, select: { id: true } }) : [],
    equipes.length ? fotosDasEquipes(equipes) : new Map<string, string>(),
  ]);
  const comFoto = new Set(fotos.map((t) => t.id));
  return new Map(porAtividade.map(({ a, tecnicos }) => [a.id, {
    pessoas: quemAtendeu(tecnicos.map((t) => ({
      tecnicoId: t.id, nome: t.nome, funcao: funcaoDoTecnico(t), registro: null, concluidoEm: null, assinatura: null, foto: comFoto.has(t.id),
    })), a.tecnicoId),
    equipeComFoto: a.equipeId && fotosEquipe.has(a.equipeId) ? a.equipeId : null,
  }]));
}

/** O relatório da OS pelo token público do relatório (a empresa e a OS vêm do próprio relatório). Token errado: vazio */
export async function executadoPorDoToken(token: string): Promise<ExecutorRelatorio[]> {
  const rel = await prisma.relatorioOs.findUnique({ where: { tokenPublico: token }, select: { ordemServicoId: true, empresaId: true } });
  return rel ? executadoPorDaOs(rel.ordemServicoId, rel.empresaId) : [];
}

/**
 * DOC-34: o relatório do link (/relatorio/<token>): quem executou a atividade do relatório, ou a OS toda. Segue a
 * configuração "Executado por" da versão do cliente, como o relatório da atividade.
 */
export async function executadoPorDoRelatorio(rel: { empresaId: string; ordemServicoId: string; escopo?: string | null; atividadeId?: string | null }): Promise<ExecutorRelatorio[]> {
  return executadoPorConforme(rel.ordemServicoId, rel.empresaId, () => rel.escopo === "ATIVIDADE" && rel.atividadeId
    ? executadoPorDaAtividade(rel.atividadeId, rel.empresaId)
    : executadoPorDaOs(rel.ordemServicoId, rel.empresaId));
}

/**
 * Para a página/PDF que não recebe a configuração (relatório da atividade): a lista, ou vazia quando a empresa
 * desligou "Executado por" em Configurações › Impressão da OS.
 */
export async function executadoPorConforme(osId: string, empresaId: string, carregar: () => Promise<ExecutorRelatorio[]>): Promise<ExecutorRelatorio[]> {
  return mostraSecao((await configDaOs(osId, empresaId)).config, "executadoPor") ? carregar() : [];
}

/**
 * A34 — REGISTRAR uma ocorrência à mão: a reclamação do cliente (portal, atendimento WhatsApp, escritório ou técnico)
 * ou qualquer tipo aberto pelo escritório. O cliente, a unidade e o equipamento têm de ser da empresa e casar entre si
 * (o equipamento é de uma unidade do cliente; sem unidade, vale a do equipamento).
 */
import { prisma } from "@/lib/prisma";
import { GRAVIDADE_DO_TIPO, type OrigemOcorrencia, type TipoOcorrencia } from "@/lib/ocorrencias/regras";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";
import { ErroOcorrencias, abrirOcorrencia } from "@/lib/ocorrencias/servidor";

export interface Registrar {
  empresaId: string;
  origem: Extract<OrigemOcorrencia, "PORTAL" | "WHATSAPP" | "ESCRITORIO" | "TECNICO">;
  tipo: TipoOcorrencia;
  clienteId: string;
  unidadeId?: string | null;
  equipamentoId?: string | null;
  descricao: string;
  gravidade?: string | null;
  /** Quem registrou (o login do escritório ou do técnico; no portal, nenhum) */
  usuarioId?: string | null;
  /** O técnico que registrou (o Encarregado é o líder dele; a indicação da comissão) */
  tecnicoId?: string | null;
  ordemServicoId?: string | null;
  /** O texto do evento de abertura (sem: a origem e a descrição) */
  textoEvento?: string;
}

/** Confere o cliente, a unidade e o equipamento e abre a ocorrência (push a quem trata, pela regra do tipo) */
export async function registrarOcorrencia(r: Registrar): Promise<{ id: string }> {
  if (!(await ocorrenciasLigadas(r.empresaId))) throw new ErroOcorrencias("As pendências técnicas estão desligadas nesta empresa (Configurações › Pendências técnicas).", 409);
  const cliente = await prisma.cliente.findFirst({ where: { id: r.clienteId, empresaId: r.empresaId }, select: { id: true } });
  if (!cliente) throw new ErroOcorrencias("Cliente não encontrado. Atualize a página.", 404);
  let unidadeId = r.unidadeId ?? null;
  if (r.equipamentoId) {
    const eq = await prisma.equipamento.findFirst({ where: { id: r.equipamentoId, empresaId: r.empresaId, unidade: { clienteId: r.clienteId } }, select: { unidadeId: true } });
    if (!eq) throw new ErroOcorrencias("Equipamento não encontrado neste cliente. Atualize a página.", 400);
    if (unidadeId && unidadeId !== eq.unidadeId) throw new ErroOcorrencias("O equipamento é de outro local. Escolha outro.", 400);
    unidadeId = eq.unidadeId;
  } else if (unidadeId) {
    const un = await prisma.unidade.findFirst({ where: { id: unidadeId, clienteId: r.clienteId, cliente: { empresaId: r.empresaId } }, select: { id: true } });
    if (!un) throw new ErroOcorrencias("Local não encontrado neste cliente. Atualize a página.", 400);
  }
  if (r.ordemServicoId) {
    const os = await prisma.ordemServico.findFirst({ where: { id: r.ordemServicoId, empresaId: r.empresaId, clienteId: r.clienteId }, select: { id: true } });
    if (!os) throw new ErroOcorrencias("OS não encontrada neste cliente. Atualize a página.", 400);
  }
  const { id } = await abrirOcorrencia({
    empresaId: r.empresaId, tipo: r.tipo, origem: r.origem, descricao: r.descricao, gravidade: r.gravidade ?? GRAVIDADE_DO_TIPO[r.tipo],
    clienteId: r.clienteId, unidadeId, equipamentoId: r.equipamentoId ?? null, ordemServicoId: r.ordemServicoId ?? null,
    usuarioId: r.usuarioId ?? null, tecnicoId: r.tecnicoId ?? null, textoEvento: r.textoEvento,
  });
  return { id };
}

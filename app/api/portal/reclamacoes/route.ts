import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { prisma } from "@/lib/prisma";
import { locaisDoContato } from "@/lib/portal/escopo-local";
import { temModulo } from "@/lib/modulos/servidor";
import { inicioDaJanela } from "@/lib/portal/reenvio-server";
import { conferirBloqueio, registrarTentativa } from "@/lib/acesso/limite";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { reclamacaoDoPortalSchema } from "@/lib/ocorrencias/regras";
import { registrarOcorrencia } from "@/lib/ocorrencias/registrar-server";
import { respostaDoErro } from "@/lib/ocorrencias/api-server";
import { MSG_RECLAMACAO_DESLIGADA, reclamacaoNoPortal } from "@/lib/ocorrencias/portal-server";
import { servicoAnterior } from "@/lib/garantia/servidor";
import { servicoDaReclamacao } from "@/lib/portal/reclamacao-server";
import { mostrarServicoAnterior, textoServicoAnterior } from "@/lib/garantia/regras";

/**
 * A34 — portal do cliente: "Registrar reclamação". Vira ocorrência do tipo Reclamação (origem Portal) e vai a quem trata
 * reclamações (Configurações › Ocorrências). Pede "Abrir chamados", as ocorrências ligadas e a seção do portal ligada;
 * o mesmo limite de envios do chamado do portal.
 */
export async function POST(req: NextRequest) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  if (!sessao.user.permissoes?.abrirChamados) return NextResponse.json({ erro: "Sem permissão para registrar reclamação. Fale com a empresa." }, { status: 403 });
  const { empresaId, clienteId } = sessao.user;
  if (!(await reclamacaoNoPortal(empresaId))) return NextResponse.json({ erro: MSG_RECLAMACAO_DESLIGADA }, { status: 403 });

  // Limite por contato, como no chamado (PC-04): por IP, o escritório inteiro do cliente travava. Só a reclamação aceita conta
  const alvos = { usuarioId: sessao.user.id };
  const bloqueio = await conferirBloqueio("CHAMADO_PUBLICO", alvos);
  if (bloqueio.bloqueado) return NextResponse.json({ erro: `Muitos envios em sequência. Tente de novo em ${bloqueio.minutos} min.` }, { status: 429 });

  const parsed = reclamacaoDoPortalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  // O serviço concluído de que o cliente reclama: só uma OS que ele vê no portal
  const escolhida = d.ordemServicoId ? await servicoDaReclamacao(sessao.user, d.ordemServicoId) : null;
  if (d.ordemServicoId && !escolhida) return NextResponse.json({ erro: "Serviço não encontrado. Volte aos chamados e abra de novo." }, { status: 404 });
  // Loja de Módulos: Equipamentos desligado = a reclamação entra sem o equipamento (nunca recusa)
  const equipamentoId = d.equipamentoId && (await temModulo(empresaId, "equipamentos")) ? d.equipamentoId : null;
  // Acessos por local (#607): o Usuário de local só reclama dos locais dele; sem local escolhido, vai o padrão dele
  const meusLocais = locaisDoContato(sessao.user);
  let unidadeId = d.unidadeId ?? null;
  if (meusLocais) {
    if (unidadeId && !meusLocais.includes(unidadeId)) return erroNoCampo("unidadeId", "Local inválido. Escolha outro.");
    if (equipamentoId && !(await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId, unidade: { clienteId, id: { in: meusLocais } } }, select: { id: true } }))) {
      return erroNoCampo("equipamentoId", "Equipamento inválido. Escolha outro.");
    }
    if (!unidadeId && !equipamentoId) unidadeId = sessao.user.localPadrao ?? null;
    if (!unidadeId && !equipamentoId) return erroNoCampo("unidadeId", "Escolha o local.");
  }
  // Internet ruim: a reclamação já entrou e só a resposta se perdeu. O segundo toque devolve a mesma
  const jaRegistrada = await prisma.pmocOcorrencia.findFirst({
    where: { empresaId, clienteId, origem: "PORTAL", tipo: "RECLAMACAO", descricao: d.descricao, equipamentoId, ...(escolhida ? { ordemServicoId: escolhida.id } : {}), ...(unidadeId ? { unidadeId } : {}), criadoEm: { gte: inicioDaJanela() } },
    select: { id: true },
  });
  if (jaRegistrada) return NextResponse.json({ id: jaRegistrada.id, repetido: true });
  await registrarTentativa("CHAMADO_PUBLICO", alvos);
  // Lote 8: a reclamação vai ligada à OS do último serviço no equipamento (ou local) quando ele está em garantia ou
  // venceu há pouco; o escritório lê a garantia no próprio evento
  const servico = escolhida || equipamentoId || unidadeId
    ? await servicoAnterior(empresaId, { equipamentoIds: equipamentoId ? [equipamentoId] : [], unidadeId: equipamentoId ? null : unidadeId, clienteId }, { osId: escolhida?.id }).catch(() => null)
    : null;
  const ligada = servico && mostrarServicoAnterior(servico) ? servico : null;
  try {
    const { id } = await registrarOcorrencia({
      empresaId, origem: "PORTAL", tipo: "RECLAMACAO", clienteId, unidadeId, equipamentoId, descricao: d.descricao,
      ordemServicoId: escolhida?.id ?? ligada?.osId ?? null,
      textoEvento: `Portal do cliente (${sessao.user.name?.trim() || "contato"}): ${d.descricao.trim()}${escolhida ? ` Serviço: ${escolhida.rotulo}.` : ""}${ligada ? ` ${textoServicoAnterior(ligada)}` : ""}`,
    });
    return NextResponse.json({ id }, { status: 201 });
  } catch (e) {
    return respostaDoErro(e);
  }
}

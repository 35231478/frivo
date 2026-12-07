import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { temModulo } from "@/lib/modulos/servidor";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { reclamacaoSchema } from "@/lib/ocorrencias/regras";
import { registrarOcorrencia } from "@/lib/ocorrencias/registrar-server";
import { respostaDoErro } from "@/lib/ocorrencias/api-server";
import { MSG_RECLAMACAO_DESLIGADA, reclamacaoNoPortal } from "@/lib/ocorrencias/portal-server";

/**
 * A34 — portal do cliente: "Registrar reclamação". Vira ocorrência do tipo Reclamação (origem Portal) e vai a quem trata
 * reclamações (Configurações › Ocorrências). Pede "Abrir chamados", as ocorrências ligadas e a seção do portal ligada;
 * o mesmo limite de envios do chamado do portal.
 */
export async function POST(req: NextRequest) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  if (!sessao.user.permissoes?.abrirChamados) return NextResponse.json({ erro: "Sem permissão para registrar reclamação." }, { status: 403 });
  const { empresaId, clienteId } = sessao.user;
  if (!(await reclamacaoNoPortal(empresaId))) return NextResponse.json({ erro: MSG_RECLAMACAO_DESLIGADA }, { status: 403 });

  const alvos = { usuarioId: sessao.user.id, ip: ipDaRequisicao(req.headers) };
  const bloqueio = await conferirBloqueio("CHAMADO_PUBLICO", alvos);
  if (bloqueio.bloqueado) return NextResponse.json({ erro: `Muitos envios em sequência. Tente de novo em ${bloqueio.minutos} min.` }, { status: 429 });
  await registrarTentativa("CHAMADO_PUBLICO", alvos);

  const parsed = reclamacaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  // Loja de Módulos: Equipamentos desligado = a reclamação entra sem o equipamento (nunca recusa)
  const equipamentoId = d.equipamentoId && (await temModulo(empresaId, "equipamentos")) ? d.equipamentoId : null;
  try {
    const { id } = await registrarOcorrencia({
      empresaId, origem: "PORTAL", tipo: "RECLAMACAO", clienteId, unidadeId: d.unidadeId ?? null, equipamentoId, descricao: d.descricao,
      textoEvento: `Portal do cliente (${sessao.user.name?.trim() || "contato"}): ${d.descricao.trim()}`,
    });
    return NextResponse.json({ id }, { status: 201 });
  } catch (e) {
    return respostaDoErro(e);
  }
}

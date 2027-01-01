/**
 * "Visita remarcada": o e-mail ao cliente depois de remarcar pela lista de Atividades (lib/despacho/regras). Vai para
 * os mesmos contatos dos outros avisos da OS (lib/execucao/aviso-cliente › destinatariosDaOs), pelo envio da empresa
 * (`enviarEmail`: modelo editável, registro em email_logs). O resultado fica no Histórico da OS: avisado, ou o motivo
 * de não avisar (cliente sem e-mail, e-mail da empresa desligado, falha no envio). O mesmo caminho avisa a troca de
 * técnico e a visita da OS aberta pelo chat, cada uma com o seu modelo.
 */
import { SELECT_ACESSO_DO_AVISO } from "@/lib/portal/avisos-local";
import { prisma } from "@/lib/prisma";
import { baseUrl, enviarEmail } from "@/lib/email";
import { clienteDaOsEntraNoPortal } from "@/lib/portal/entrada-server";
import { linkDoPortal } from "@/lib/portal/senha-provisoria";
import { destinatariosDaOs } from "@/lib/execucao/aviso-cliente";
import { MOTIVO_EMPRESA_SEM_EMAIL, PREFIXO_FALHA_ENVIO } from "@/lib/os/aviso-chegada";
import { ACAO_HISTORICO_AVISO, ACAO_HISTORICO_SEM_AVISO, TEMPLATE_VISITA_REMARCADA, textoDataVisita } from "@/lib/despacho/regras";

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const limpo = (v: string | null | undefined) => (v ?? "").trim();

interface AvisoDaVisita { osId: string; quando: Date; /** O modelo do e-mail; sem ele, "Visita remarcada" */ modelo?: string; /** "Chuva", na linha Motivo do e-mail e no histórico */ motivo?: string; /** Visita sem hora marcada: o e-mail diz só o dia */ semHora?: boolean; /** As ações no Histórico da OS (avisado, não avisado); sem isto, as da remarcação */ historico?: readonly [string, string]; /** O que a data é, no Histórico ("previsão de chegada"); sem isto, "visita em" */ rotuloData?: string }

/** A OS, a data escrita e o conteúdo do e-mail: o mesmo no cartão que mostra a mensagem e no envio */
export async function conteudoDoAviso(empresaId: string, visita: AvisoDaVisita) {
  const os = await prisma.ordemServico.findFirst({
    where: { id: visita.osId, empresaId },
    select: {
      id: true, numero: true, chamadoNumero: true, unidadeId: true, unidade: { select: { nome: true } },
      cliente: { select: { id: true, nome: true, nomeFantasia: true, emailReceberOs: true, emailsCopia: true } },
      contatoOrigem: { select: { email: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } },
    },
  });
  if (!os) return null;
  const data = visita.semHora ? textoDataVisita(visita.quando).replace(/ às .*$/, "") : textoDataVisita(visita.quando);
  const portal = await clienteDaOsEntraNoPortal(empresaId, os.id).catch(() => false);
  return {
    os, data,
    email: {
      tipo: visita.modelo ?? TEMPLATE_VISITA_REMARCADA,
      variaveis: { cliente_nome: limpo(os.cliente.nomeFantasia) || os.cliente.nome, numero_os: os.chamadoNumero || os.numero, data_visita: data, link_portal: portal ? linkDoPortal(baseUrl(), `/portal/chamados/${os.id}`) : "" },
      dados: [{ rotulo: "Local", valor: os.unidade?.nome }, { rotulo: "Motivo", valor: visita.motivo }],
    },
  };
}

export async function avisarClienteRemarcacao(empresaId: string, usuarioId: string, visita: AvisoDaVisita): Promise<{ ok: true; para: string } | { ok: false; motivo: string }> {
  const conteudo = await conteudoDoAviso(empresaId, visita);
  if (!conteudo) return { ok: false, motivo: "OS não encontrada. Atualize a página." };
  const { os, data, email } = conteudo;
  const dest = await destinatariosDaOs(os);
  let resultado: { ok: true; para: string } | { ok: false; motivo: string };
  if ("motivo" in dest) {
    resultado = { ok: false, motivo: dest.motivo };
  } else {
    let envio: { ok: boolean; erro?: string };
    try {
      envio = await enviarEmail(empresaId, { ...email, para: dest.para, cc: dest.cc, referenciaId: os.id, referenciaTipo: "OrdemServico" });
    } catch (e) {
      console.error("[visita remarcada] falha ao enviar o e-mail", e);
      envio = { ok: false, erro: "erro inesperado" };
    }
    resultado = envio.ok ? { ok: true, para: dest.para }
      : { ok: false, motivo: /não configurado/i.test(envio.erro ?? "") ? MOTIVO_EMPRESA_SEM_EMAIL : `${PREFIXO_FALHA_ENVIO}: ${envio.erro ?? "erro no envio"}` };
  }
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: os.id, usuarioId,
      acao: (visita.historico ?? [ACAO_HISTORICO_AVISO, ACAO_HISTORICO_SEM_AVISO])[resultado.ok ? 0 : 1],
      detalhes: resultado.ok ? `E-mail para ${resultado.para}: ${visita.rotuloData ?? "visita em"} ${data}.${visita.motivo ? ` Motivo: ${visita.motivo}.` : ""}` : `${maiuscula(resultado.motivo)}.`,
    },
  });
  return resultado;
}

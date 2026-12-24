/**
 * "Visita remarcada": o e-mail ao cliente depois de remarcar pela lista de Atividades (lib/despacho/regras). Vai para
 * os mesmos contatos dos outros avisos da OS (lib/execucao/aviso-cliente › destinatariosDaOs), pelo envio da empresa
 * (`enviarEmail`: modelo editável, registro em email_logs). O resultado fica no Histórico da OS: avisado, ou o motivo
 * de não avisar (cliente sem e-mail, e-mail da empresa desligado, falha no envio).
 */
import { prisma } from "@/lib/prisma";
import { enviarEmail } from "@/lib/email";
import { destinatariosDaOs } from "@/lib/execucao/aviso-cliente";
import { MOTIVO_EMPRESA_SEM_EMAIL, PREFIXO_FALHA_ENVIO } from "@/lib/os/aviso-chegada";
import { ACAO_HISTORICO_AVISO, ACAO_HISTORICO_SEM_AVISO, TEMPLATE_VISITA_REMARCADA, textoDataVisita } from "@/lib/despacho/regras";

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const limpo = (v: string | null | undefined) => (v ?? "").trim();

export async function avisarClienteRemarcacao(
  empresaId: string, usuarioId: string, visita: { osId: string; quando: Date },
): Promise<{ ok: true; para: string } | { ok: false; motivo: string }> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: visita.osId, empresaId },
    select: {
      id: true, numero: true, unidadeId: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true, emailReceberOs: true, emailsCopia: true } },
      contatoOrigem: { select: { email: true, ativo: true } },
    },
  });
  if (!os) return { ok: false, motivo: "OS não encontrada. Atualize a página." };
  const data = textoDataVisita(visita.quando);
  const dest = await destinatariosDaOs(os);
  let resultado: { ok: true; para: string } | { ok: false; motivo: string };
  if ("motivo" in dest) {
    resultado = { ok: false, motivo: dest.motivo };
  } else {
    let envio: { ok: boolean; erro?: string };
    try {
      envio = await enviarEmail(empresaId, {
        tipo: TEMPLATE_VISITA_REMARCADA, para: dest.para, cc: dest.cc, referenciaId: os.id, referenciaTipo: "OrdemServico",
        variaveis: { cliente_nome: limpo(os.cliente.nomeFantasia) || os.cliente.nome, numero_os: os.numero, data_visita: data },
      });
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
      acao: resultado.ok ? ACAO_HISTORICO_AVISO : ACAO_HISTORICO_SEM_AVISO,
      detalhes: resultado.ok ? `E-mail para ${resultado.para}: visita em ${data}.` : `${maiuscula(resultado.motivo)}.`,
    },
  });
  return resultado;
}

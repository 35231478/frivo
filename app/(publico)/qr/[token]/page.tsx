import type { Metadata } from "next";
import { partesNovas } from "@/lib/publico/local";
import { modeloDistinto, nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { acento, corDado, status } from "@/lib/ui/tokens";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { qrUtilizavel } from "@/lib/qrcode-server";
import { getPortalBranding } from "@/lib/portal-server";
import { getPortalSession } from "@/lib/auth-portal";
import { contatoVeLocal } from "@/lib/portal/escopo-local";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { contatoDoQr, getContatoDaEmpresaQr, mesclarQrConfig } from "@/lib/qr-config";
import { LABELS_TIPO_EQUIPAMENTO, sanitizarNumero, whatsappLink } from "@/lib/utils";
import { QrPublicoClient } from "@/components/public/qr-publico-client";
import { formatarData } from "@/lib/utils";
import { pmocDoEquipamento } from "@/lib/pmoc-qr-server";
import { dataBR as dataBRDoPlano } from "@/lib/pmoc";
import { metadataDaEmpresa } from "@/lib/publico/previa-server";
import { inicioHojeBR } from "@/lib/fuso";
import { modulosDoPortal } from "@/lib/portal/modulos-server";
import { loginComDestino } from "@/lib/portal/senha-provisoria";
import { paginaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";

/** A etiqueta de outro sistema pode ter "/" ou ":" no valor: aqui ele chega escapado */
const tokenDoEndereco = (v: string) => { try { return decodeURIComponent(v); } catch { return v; } };

/** G5: quem escaneia o QR vê na aba e na prévia a empresa do equipamento, nunca o Frivo */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const token = tokenDoEndereco((await params).token);
  const q = token.length <= 200 ? await prisma.qrcode.findUnique({ where: { tokenPublico: token }, select: { empresaId: true } }) : null;
  return metadataDaEmpresa(q?.empresaId, { titulo: "Equipamento", caminho: `/qr/${encodeURIComponent(token)}` });
}

const STATUS_LABEL: Record<string, { label: string; cor: string }> = {
  ABERTA: { label: "Aberta", cor: acento.DEFAULT },
  AGUARDANDO_ATENDIMENTO: { label: "Aguardando atendimento", cor: status.atencao.DEFAULT },
  AGENDADA: { label: "Agendada", cor: corDado.indigo },
  EM_ANDAMENTO: { label: "Em andamento", cor: acento.DEFAULT },
  PAUSADA: { label: "Pausada", cor: status.previsto.DEFAULT },
  AGUARDANDO_PECA: { label: "Aguardando peça", cor: status.atencao.DEFAULT },
  CONCLUIDA: { label: "Concluída", cor: status.ok.DEFAULT },
  CANCELADA: { label: "Cancelada", cor: status.atrasado.DEFAULT },
};

/** O link do WhatsApp do contato; número sem DDD não abre conversa (null = sem botão). Caçada PC5-7: o 55 ia em dobro. */
function linkWhatsapp(v: string | null | undefined): string | null {
  return sanitizarNumero(v).replace(/^0+/, "").length >= 10 ? whatsappLink(v, "").replace(/\?text=$/, "") : null;
}
const dataBR = (d: Date | string | null | undefined) => formatarData(d); // dia de Brasília

/** A empresa na página sem equipamento: o logo e, sempre, o nome (é o título da página) */
function EmpresaDaEtiqueta({ nome, logo }: { nome: string; logo: string | null }) {
  return (
    <>
      {logo && <img src={logo} alt="" className="h-14 object-contain mb-3" />}
      <h1 className="text-xl font-bold text-ink mb-4">{nome}</h1>
    </>
  );
}

async function QrPublicoPage({ params }: { params: Promise<{ token: string }> }) {
  const token = tokenDoEndereco((await params).token);

  const qrcode = await prisma.qrcode.findUnique({
    where: { tokenPublico: token },
    include: {
      equipamento: { include: { unidade: { select: { nome: true, clienteId: true } } } },
    },
  });
  if (!qrcode) notFound();

  const empresaId = qrcode.empresaId;
  // QR inativado pela empresa não serve mais a página pública (etiqueta antiga, equipamento trocado…), e o
  // CANCELADO (perdido/danificado) nunca mais: não abre o equipamento nem o atalho da equipe
  if (!qrUtilizavel(qrcode)) notFound();

  // Equipe interna logada (mesma empresa, com acesso a equipamentos) ganha atalho para o
  // histórico completo no sistema — vale mesmo com a página pública desativada.
  const sessaoEquipe = await auth().catch(() => null);
  const linkEquipe =
    qrcode.equipamentoId && sessaoEquipe?.user?.empresaId === empresaId
    && pode(sessaoEquipe.user.permissoes, "equipamentos", "visualizar", sessaoEquipe.user.role)
      ? `/equipamentos/${qrcode.equipamentoId}?aba=atendimentos`
      : null;
  const [branding, configRow, contatoEmpresa] = await Promise.all([
    getPortalBranding(empresaId),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { qrConfig: true } }),
    getContatoDaEmpresaQr(empresaId),
  ]);
  const cfg = mesclarQrConfig(configRow?.qrConfig);
  // D5 (05/12): WhatsApp e site vazios no QR usam o celular e o site dos Dados da empresa
  const contato = contatoDoQr(cfg, contatoEmpresa);
  // "Logado" para as restrições do QR: contato do portal DA MESMA EMPRESA — e, para abrir
  // chamado, do MESMO CLIENTE do equipamento (contato de outro cliente não abre OS aqui).
  const sessao = await getPortalSession();
  const clienteDoEquip = qrcode.equipamento?.unidade?.clienteId ?? null;
  // Acessos por local (#607, item j): o Usuário de outro local é tratado como sem login (histórico e chamado)
  const logado = !!sessao?.user && sessao.user.empresaId === empresaId
    && (!clienteDoEquip || (sessao.user.clienteId === clienteDoEquip && contatoVeLocal(sessao.user, qrcode.equipamento?.unidadeId)));

  // ── Página pública desativada → acesso restrito ──
  if (!cfg.paginaPublicaAtiva) {
    const wpp = cfg.botaoWhatsapp ? linkWhatsapp(contato.whatsapp) : null;
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <EmpresaDaEtiqueta nome={branding.empresaNome} logo={branding.logo} />
        <p className="text-ink-muted">Acesso restrito.</p>
        {linkEquipe && (
          <a href={linkEquipe} className="mt-4 inline-flex items-center min-h-[44px] gap-2 rounded-lg bg-primary-500 text-white px-4 text-sm font-medium">
            Abrir histórico completo no sistema
          </a>
        )}
        {wpp && (
          <a href={wpp} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white border border-surface-border text-ink hover:bg-surface-page min-h-[44px] px-4 text-sm font-medium">
            Entre em contato pelo WhatsApp
          </a>
        )}
      </main>
    );
  }

  const equip = qrcode.equipamento;

  // ── QR ainda não vinculado a um equipamento ──
  if (!equip) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <EmpresaDaEtiqueta nome={branding.empresaNome} logo={branding.logo} />
        <p className="text-ink-muted">QR Code {qrcode.codigo} sem equipamento vinculado. Fale com a empresa.</p>
      </main>
    );
  }

  // Atendimentos do equipamento: OS aberta para ele ou atividade que o inclui (OS com vários equipamentos)
  const daOsDoEquipamento = {
    OR: [
      { equipamentoId: equip.id },
      { atividades: { some: { equipamentos: { some: { equipamentoId: equip.id } } } } },
    ],
  };

  // ── Histórico (últimas 5 OS concluídas) ──
  const mostrarHistorico = cfg.mostrarHistorico && (!cfg.historicoSomenteLogado || logado);
  const historico = mostrarHistorico
    ? await prisma.ordemServico.findMany({
        // Caçada PC5-3: o equipamento que mudou de cliente não mostra os atendimentos do cliente anterior
        where: { empresaId, status: "CONCLUIDA", ...(clienteDoEquip && { clienteId: clienteDoEquip }), ...daOsDoEquipamento },
        orderBy: [{ dataConclusao: "desc" }, { criadoEm: "desc" }],
        take: 5,
        select: {
          id: true, numero: true, status: true, dataConclusao: true, criadoEm: true,
          atividades: { select: { tipoOs: { select: { nome: true } }, tecnico: { select: { nome: true } } }, take: 1 },
        },
      })
    : [];

  // ── Próxima manutenção agendada (o baixado não anuncia: a visita que sobrou é da OS, não dele) ──
  const proxima = cfg.mostrarProximaManutencao && equip.ativo
    ? await prisma.atividadeOs.findFirst({
        where: {
          empresaId, status: "AGENDADA", dataAgendada: { gte: inicioHojeBR() }, // a visita de hoje continua sendo a próxima, mesmo depois da hora
          OR: [{ ordemServico: { equipamentoId: equip.id } }, { equipamentos: { some: { equipamentoId: equip.id } } }],
          // Caçada PC5-4: cancelar a OS não muda as visitas dela; a visita da OS cancelada não é a próxima
          ordemServico: { status: { not: "CANCELADA" }, ...(clienteDoEquip && { clienteId: clienteDoEquip }) },
        },
        orderBy: { dataAgendada: "asc" },
        select: { dataAgendada: true, titulo: true, tipoOs: { select: { nome: true } } },
      })
    : null;

  // ── PMOC PR C (C2): a situação do PMOC deste equipamento (nada sem plano em vigor) ──
  const pmoc = cfg.mostrarPmoc ? await pmocDoEquipamento(empresaId, equip) : null;

  // O fiscal na porta: do equipamento ao documento do local dele. Abre direto para quem já pode ver (o contato do cliente
  // com "Ver documentos" ou a equipe com PMOC); os outros entram no portal e caem nos documentos deste local.
  const contatoDoCliente = logado && clienteDoEquip ? sessao!.user : null;
  const equipePmoc = sessaoEquipe?.user?.empresaId === empresaId && pode(sessaoEquipe.user.permissoes, "pmoc", "visualizar", sessaoEquipe.user.role);
  const doLocal = `local=${encodeURIComponent(equip.unidadeId ?? "")}&inline=1`;
  const documentosDoLocal = `/portal/documentos/local/${equip.unidadeId}`;
  const portalLigado = pmoc ? (await modulosDoPortal(empresaId)).portal : false;
  const documentoPmoc = !pmoc || !equip.unidadeId ? null
    : contatoDoCliente?.permissoes?.verDocumentos && portalLigado ? { href: `/api/portal/pmocs/${pmoc.pmocId}/documento?${doLocal}`, todos: documentosDoLocal, entrar: false }
      : equipePmoc ? { href: `/api/pmocs/${pmoc.pmocId}/documento?${doLocal}`, todos: null, entrar: false }
        : !contatoDoCliente && portalLigado ? { href: loginComDestino(documentosDoLocal), todos: null, entrar: true } : null;

  const dados = {
    token,
    empresaNome: branding.empresaNome,
    logo: branding.logo,
    boasVindas: cfg.mensagemBoasVindas || branding.boasVindas || "",
    cor: branding.cor,
    // 31/12: o cadastro inativado (ex.: estava em dobro) não aparece como se fosse o atual
    inativo: !equip.ativo,
    equipamento: cfg.mostrarDadosEquipamento
      ? {
          // O NOME do equipamento (sem nome: tipo + marca + capacidade); o modelo só quando não repete o nome
          nome: nomeDoEquipamento(equip),
          tipo: LABELS_TIPO_EQUIPAMENTO[equip.tipo as keyof typeof LABELS_TIPO_EQUIPAMENTO] ?? equip.tipo,
          marca: equip.marca,
          modelo: modeloDistinto(equip),
          numeroSerie: equip.numeroSerie ?? null,
        }
      : null,
    localizacao: cfg.mostrarLocalizacao
      // QA-30: cada nome uma vez ("Matriz · Recepção", não "Matriz · Recepção · Recepção")
      ? { unidade: equip.unidade?.nome ?? null, local: partesNovas([equip.unidade?.nome], [equip.setor, equip.localizacao]).join(" · ") || null }
      : null,
    historico: historico.map((o) => ({
      id: o.id,
      numero: o.numero,
      data: dataBR(o.dataConclusao ?? o.criadoEm),
      tipo: o.atividades[0]?.tipoOs?.nome ?? "Manutenção",
      tecnico: o.atividades[0]?.tecnico?.nome ?? null,
      status: STATUS_LABEL[o.status] ?? { label: o.status, cor: status.previsto.DEFAULT },
    })),
    historicoOculto: cfg.mostrarHistorico && cfg.historicoSomenteLogado && !logado,
    linkEquipe,
    proxima: proxima
      ? { data: dataBR(proxima.dataAgendada), tipo: proxima.tipoOs?.nome ?? proxima.titulo }
      : null,
    pmoc: pmoc
      ? { vigenteAte: dataBRDoPlano(pmoc.vigenteAte), rtNome: pmoc.rtNome, rtRegistro: pmoc.rtRegistro,
          ultima: pmoc.ultima ? dataBRDoPlano(pmoc.ultima) : null, proxima: pmoc.proxima ? dataBRDoPlano(pmoc.proxima) : null, documento: documentoPmoc }
      : null,
    botoes: {
      whatsapp: cfg.botaoWhatsapp ? linkWhatsapp(contato.whatsapp) : null,
      site: contato.site || null,
      chamado: (cfg.botaoChamado ? (cfg.chamadoSomenteLogado && !logado ? "login" : "form") : null) as "login" | "form" | null,
      orcamento: (cfg.botaoOrcamento ? (cfg.orcamentoSomenteLogado && !logado ? "login" : "form") : null) as "login" | "form" | null,
    },
  };

  return <QrPublicoClient dados={dados} />;
}

export default paginaDoLink(QrPublicoPage);

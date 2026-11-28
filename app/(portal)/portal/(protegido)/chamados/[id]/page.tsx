import type { Metadata } from "next";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { nomeComEspecialidades } from "@/lib/atividade-equipe";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { comConteudo } from "@/lib/arquivos/servidor";
import { requirePortalSession, podeVerChamados } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { cn, formatarDataHora, LABELS_STATUS_OS, LABELS_PRIORIDADE } from "@/lib/utils";
import { CheckCircle2, ChevronLeft, ClipboardCheck, User, Clock, Image as ImageIcon } from "lucide-react";
import { caminhoPublicoAceite, estadoDoAceite, notaDoAceite, temRessalva, textoDoAceite } from "@/lib/os/aceite";
import { Estrelas } from "@/components/os/estrelas";

export const metadata: Metadata = { title: "Portal — Chamado" };
export const dynamic = "force-dynamic";

export default async function PortalChamadoDetalhe({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sessao = await requirePortalSession();
  if (!podeVerChamados(sessao)) return <SemAcesso />;
  const { user } = sessao;

  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId: user.empresaId, clienteId: user.clienteId },
    include: {
      responsavel: { select: { nome: true } },
      // Leva J: quem executou (as atividades), com as especialidades quando a empresa mostra
      atividades: {
        where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" },
        select: { tecnico: { select: { nome: true, especialidades: true } }, tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } } },
      },
      unidade: { select: { nome: true } },
      equipamento: { select: { marca: true, modelo: true } },
      anexos: { select: { id: true, nome: true, tipo: true, conteudo: true, chaveArquivo: true, criadoEm: true }, orderBy: { criadoEm: "asc" } },
      aceite: { select: { token: true, situacao: true, nome: true, confirmadoEm: true, ressalva: true, avaliacao: true } },
    },
  });
  if (!os) notFound();
  const comEspecialidades = await mostrarEspecialidades(user.empresaId);
  const tecnicos = [...new Map(os.atividades.flatMap((a) => [a.tecnico, ...a.tecnicosEquipe.map((t) => t.tecnico)]).filter((t): t is NonNullable<typeof t> => !!t).map((t) => [t.nome, t])).values()];
  const textoTecnicos = tecnicos.length ? tecnicos.map((t) => nomeComEspecialidades(t, comEspecialidades)).join("; ") : null;
  const aceite = estadoDoAceite(os.status, os.aceite);

  // Só as fotos enviadas pelo cliente ao abrir o chamado (criadas junto com a OS).
  // Anexos que a equipe sobe depois são material interno e não aparecem no portal.
  const janelaChamado = os.criadoEm.getTime() + 60_000;
  // ARQUIVOS FORA DO BANCO (Fase 1): a que mora no armazenamento volta como data URL (a <img> fica igual)
  const fotos = await comConteudo(os.anexos.filter(
    (a) =>
      os.origem === "PORTAL_CLIENTE" &&
      a.criadoEm.getTime() <= janelaChamado &&
      (a.tipo.startsWith("image/") || /^data:image\//.test(a.conteudo)),
  ));

  // Linha do tempo pública: só os marcos do atendimento, nunca o histórico interno da OS
  const marcos: { titulo: string; quando: Date | null }[] = [
    { titulo: "Chamado aberto", quando: os.criadoEm },
    ...(os.previsaoConclusao ? [{ titulo: "Visita prevista", quando: os.previsaoConclusao }] : []),
    ...(os.dataInicio ? [{ titulo: "Atendimento iniciado", quando: os.dataInicio }] : []),
    ...(os.status === "CONCLUIDA" && os.dataConclusao ? [{ titulo: "Atendimento concluído", quando: os.dataConclusao }] : []),
    ...(aceite === "CONFIRMADO" ? [{ titulo: "Serviço confirmado pelo cliente", quando: os.aceite!.confirmadoEm }] : []),
    ...(os.status === "CANCELADA" ? [{ titulo: "Chamado cancelado", quando: os.atualizadoEm ?? null }] : []),
  ];

  return (
    <div className="space-y-5">
      <Link href="/portal/chamados" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-primary-600"><ChevronLeft className="w-4 h-4" /> Voltar</Link>

      <div className="bg-white rounded-xl border border-surface-border p-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="font-mono text-lg font-bold text-primary-600">{os.chamadoNumero ?? os.numero}</p>
            <p className="text-xs text-ink-muted">Aberto em {formatarDataHora(os.criadoEm)}</p>
          </div>
          <span className="text-sm font-medium px-3 py-1 rounded-full bg-primary-50 text-primary-700">{LABELS_STATUS_OS[os.status] ?? os.status}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 text-sm">
          <div className="flex items-start gap-2 sm:col-span-2"><User className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" /> <p><span className="text-ink-muted">{tecnicos.length > 1 ? "Técnicos:" : "Técnico:"}</span> <span data-portal-tecnicos>{textoTecnicos ?? os.responsavel?.nome ?? "A designar"}</span></p></div>
          <div><span className="text-ink-muted">Prioridade:</span> {LABELS_PRIORIDADE[os.prioridade] ?? os.prioridade}</div>
          {os.unidade && <div><span className="text-ink-muted">Local:</span> {os.unidade.nome}</div>}
          {os.equipamento && <div><span className="text-ink-muted">Equipamento:</span> {os.equipamento.marca} {os.equipamento.modelo}</div>}
        </div>
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-1">Descrição</p>
          <p className="text-sm text-ink whitespace-pre-wrap">{os.descricao}</p>
        </div>
      </div>

      {aceite === "AGUARDANDO" && (
        <div className="bg-atencao-claro border border-atencao/30 rounded-xl p-5 flex items-center justify-between gap-3 flex-wrap" data-aceite-chamado="AGUARDANDO">
          <div className="min-w-0">
            <p className="text-sm font-bold text-atencao-texto flex items-center gap-2"><ClipboardCheck className="w-4 h-4" aria-hidden /> Serviço concluído, aguardando sua confirmação</p>
            <p className="text-sm text-ink mt-0.5">Veja o relatório do que foi feito e confirme o recebimento.</p>
          </div>
          <Link href={caminhoPublicoAceite(os.aceite!.token)} className="inline-flex items-center gap-1.5 bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold px-4 py-2.5 rounded-lg shrink-0" data-confirmar-chamado>
            Ver e confirmar
          </Link>
        </div>
      )}
      {aceite === "CONFIRMADO" && (
        <div className="bg-ok-claro border border-ok/20 rounded-xl p-5 flex items-center justify-between gap-3 flex-wrap" data-aceite-chamado="CONFIRMADO">
          <div className="min-w-0 space-y-1">
            <p className="text-sm text-ink flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-ok-texto shrink-0" aria-hidden /> {textoDoAceite(os.aceite!)}</p>
            {temRessalva(os.aceite) && <p className="text-sm text-ink break-words whitespace-pre-wrap" data-aceite-chamado-ressalva><strong>Ressalva registrada:</strong> {os.aceite!.ressalva}</p>}
            {notaDoAceite(os.aceite) && <p className="text-sm text-ink flex items-center gap-2 flex-wrap" data-aceite-chamado-avaliacao><strong>Avaliação registrada:</strong> <Estrelas nota={notaDoAceite(os.aceite)!} tamanho="sm" /></p>}
          </div>
          <Link href={caminhoPublicoAceite(os.aceite!.token)} className="text-sm font-medium text-primary-600 hover:underline shrink-0">Ver o relatório</Link>
        </div>
      )}

      {fotos.length > 0 && (
        <div className="bg-white rounded-xl border border-surface-border p-5">
          <p className="text-sm font-bold text-ink flex items-center gap-2 mb-3"><ImageIcon className="w-4 h-4 text-primary-600" /> Fotos</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {fotos.map((f) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={f.id} src={f.conteudo} alt={f.nome} className="w-full h-28 object-cover rounded-lg border border-surface-border" />
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-surface-border p-5">
        <p className="text-sm font-bold text-ink flex items-center gap-2 mb-3"><Clock className="w-4 h-4 text-primary-600" /> Acompanhamento</p>
        {marcos.length === 0 ? (
          <p className="text-sm text-ink-muted">Sem atualizações.</p>
        ) : (
          <ol className="relative border-l-2 border-surface-border ml-2 space-y-3">
            {marcos.map((m) => (
              <li key={m.titulo} className="ml-4">
                <span className="absolute -left-[7px] w-3 h-3 rounded-full bg-primary-500 ring-2 ring-white" />
                <p className="text-sm text-ink font-medium">{m.titulo}</p>
                {m.quando && <p className="text-[11px] text-ink-subtle">{formatarDataHora(m.quando)}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

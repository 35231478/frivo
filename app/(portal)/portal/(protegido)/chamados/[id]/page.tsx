import type { Metadata } from "next";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { textoTecnicosDaOs } from "@/lib/atividade-equipe";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { comConteudo } from "@/lib/arquivos/servidor";
import { requirePortalSession, podeVerChamados } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { formatarData, formatarDataHora, LABELS_PRIORIDADE } from "@/lib/utils";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { PortalSecao, PortalTitulo } from "@/components/portal/portal-ui";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { diaCivilPassou } from "@/lib/fuso";
import { estadoParaOCliente, ondeDoServico, servicoParaOCliente } from "@/lib/portal/inicio";
import { CheckCircle2, ClipboardCheck, FileText } from "lucide-react";
import { caminhoPublicoAceite, estadoDoAceite, notaDoAceite, temRessalva, textoDoAceite } from "@/lib/os/aceite";
import { Estrelas } from "@/components/os/estrelas";
import { temModulo } from "@/lib/modulos/servidor";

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
        select: {
          tecnico: { select: { nome: true, especialidades: true } }, tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
          // Rodada 3 (PR 1): o tipo de serviço e os equipamentos dão o título
          tipoOs: { select: { nome: true } }, equipamentos: { select: { equipamentoId: true } },
        },
      },
      pmocExecucoes: { select: { equipamentoId: true } },
      tipoProblema: { select: { nome: true } },
      unidade: { select: { nome: true } },
      equipamento: { select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } },
      relatorios: { where: { escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, take: 1, select: { tokenPublico: true } },
      anexos: { select: { id: true, nome: true, tipo: true, conteudo: true, chaveArquivo: true, criadoEm: true }, orderBy: { criadoEm: "asc" } },
      aceite: { select: { token: true, situacao: true, nome: true, confirmadoEm: true, ressalva: true, avaliacao: true } },
    },
  });
  if (!os) notFound();
  const comEspecialidades = await mostrarEspecialidades(user.empresaId);
  const tecnicos = [...new Set(os.atividades.flatMap((a) => [a.tecnico?.nome, ...a.tecnicosEquipe.map((t) => t.tecnico.nome)]).filter(Boolean))];
  const textoTecnicos = textoTecnicosDaOs(os.atividades, comEspecialidades);
  const aceite = estadoDoAceite(os.status, os.aceite);
  // O relatório do cliente (o mesmo link de Documentos) e o equipamento abre o detalhe só para quem vê equipamentos
  const relatorio = os.relatorios[0]?.tokenPublico ?? null;
  // Loja de Módulos: com Equipamentos desligado, o nome fica (histórico da OS), sem o link para a seção
  const verEquipamentos = !!user.permissoes?.verEquipamentos && (await temModulo(user.empresaId, "equipamentos"));
  // Rodada 3 (PR 1): o título que o cliente entende (serviço, local, equipamento); o número fica secundário
  const numero = os.chamadoNumero ?? os.numero;
  const servico = servicoParaOCliente({ tipos: os.atividades.map((a) => a.tipoOs?.nome), tipoProblema: os.tipoProblema?.nome, descricao: os.descricao });
  const qtdEquipamentos = new Set([...os.pmocExecucoes.map((e) => e.equipamentoId), ...os.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))]).size;
  const onde = ondeDoServico({ unidade: os.unidade?.nome ?? null, equipamento: os.equipamento ? nomeDoEquipamento(os.equipamento) : null, equipamentos: qtdEquipamentos });
  const estado = estadoParaOCliente(os.status, !!os.previsaoConclusao && diaCivilPassou(os.previsaoConclusao));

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
    <div className="space-y-6">
      <PortalTitulo
        voltar={{ href: "/portal/chamados", rotulo: "Chamados" }}
        titulo={servico ?? `Chamado ${numero}`}
        descricao={
          <span className="flex flex-wrap gap-x-4 gap-y-0.5" data-chamado-subtitulo>
            {onde.map((o, i) => <span key={o} className={i === 0 ? "font-medium text-ink" : undefined}>{o}</span>)}
            <span className="font-mono text-xs self-center" data-numero-os>{numero}</span>
            <span className="tabular-nums">Abertura {formatarDataHora(os.criadoEm)}</span>
          </span>
        }
        acoes={<PontoEstado tom={estado.tom} rotulo={estado.rotulo} className="text-sm" data-status-chamado={os.status} />}
      />

      {aceite === "AGUARDANDO" && (
        <div className="bg-atencao-claro border border-atencao/30 rounded-card p-5 flex items-center justify-between gap-3 flex-wrap" data-aceite-chamado="AGUARDANDO">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-atencao-texto flex items-center gap-2"><ClipboardCheck className="w-4 h-4" aria-hidden /> Serviço concluído, aguardando sua confirmação</p>
            <p className="text-sm text-ink mt-0.5">Veja o relatório do que foi feito e confirme o recebimento.</p>
          </div>
          <Link href={caminhoPublicoAceite(os.aceite!.token)} className="btn-primary shrink-0" data-confirmar-chamado>
            Ver e confirmar
          </Link>
        </div>
      )}
      {aceite === "CONFIRMADO" && (
        <div className="bg-ok-claro border border-ok/20 rounded-card p-5 flex items-center justify-between gap-3 flex-wrap" data-aceite-chamado="CONFIRMADO">
          <div className="min-w-0 space-y-1">
            <p className="text-sm text-ink flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-ok-texto shrink-0" aria-hidden /> {textoDoAceite(os.aceite!)}</p>
            {temRessalva(os.aceite) && <p className="text-sm text-ink break-words whitespace-pre-wrap" data-aceite-chamado-ressalva><strong>Ressalva registrada:</strong> {os.aceite!.ressalva}</p>}
            {notaDoAceite(os.aceite) && <p className="text-sm text-ink flex items-center gap-2 flex-wrap" data-aceite-chamado-avaliacao><strong>Avaliação registrada:</strong> <Estrelas nota={notaDoAceite(os.aceite)!} tamanho="sm" /></p>}
          </div>
          <Link href={caminhoPublicoAceite(os.aceite!.token)} className="text-sm font-medium text-acento hover:underline shrink-0">Ver o relatório</Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6 min-w-0">
          <PortalSecao titulo="Descrição">
            <p className="text-sm text-ink whitespace-pre-wrap break-words">{os.descricao}</p>
          </PortalSecao>

          {fotos.length > 0 && (
            <PortalSecao titulo="Fotos enviadas" apoio={fotos.length}>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {fotos.map((f) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={f.id} src={f.conteudo} alt={f.nome} className="w-full h-28 object-cover rounded-lg border border-surface-border" />
                ))}
              </div>
            </PortalSecao>
          )}

          <PortalSecao titulo="Acompanhamento">
            <ol className="relative border-l border-surface-border ml-1.5 space-y-4">
              {marcos.map((m) => (
                <li key={m.titulo} className="ml-5">
                  <span className="absolute -left-[5px] mt-1.5 w-2.5 h-2.5 rounded-full bg-acento ring-4 ring-white" aria-hidden />
                  <p className="text-sm text-ink font-medium">{m.titulo}</p>
                  {m.quando && <p className="text-xs text-ink-muted tabular-nums">{formatarDataHora(m.quando)}</p>}
                </li>
              ))}
            </ol>
          </PortalSecao>
        </div>

        <PortalSecao titulo="Detalhes" className="self-start">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-xs text-ink-muted">{tecnicos.length > 1 ? "Técnicos" : "Técnico"}</dt><dd className="text-ink mt-0.5" data-portal-tecnicos>{textoTecnicos ?? os.responsavel?.nome ?? "A designar"}</dd></div>
            <div><dt className="text-xs text-ink-muted">Prioridade</dt><dd className="text-ink mt-0.5">{LABELS_PRIORIDADE[os.prioridade] ?? os.prioridade}</dd></div>
            {os.unidade && <div><dt className="text-xs text-ink-muted">Local</dt><dd className="text-ink mt-0.5">{os.unidade.nome}</dd></div>}
            {os.equipamento && (
              <div><dt className="text-xs text-ink-muted">Equipamento</dt><dd className="mt-0.5" data-chamado-equipamento>
                {verEquipamentos
                  ? <Link href={`/portal/equipamentos/${os.equipamento.id}`} className="text-acento hover:underline">{nomeDoEquipamento(os.equipamento)}</Link>
                  : <span className="text-ink">{nomeDoEquipamento(os.equipamento)}</span>}
              </dd></div>
            )}
            {os.previsaoConclusao && <div><dt className="text-xs text-ink-muted">Visita prevista</dt><dd className="text-ink mt-0.5 tabular-nums">{formatarData(os.previsaoConclusao)}</dd></div>}
            {relatorio && <div><dt className="text-xs text-ink-muted">Relatório</dt><dd className="mt-0.5"><a href={`/relatorio/os/${relatorio}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-acento hover:underline" data-relatorio-chamado><FileText className="w-3.5 h-3.5" aria-hidden /> Ver relatório</a></dd></div>}
          </dl>
        </PortalSecao>
      </div>
    </div>
  );
}

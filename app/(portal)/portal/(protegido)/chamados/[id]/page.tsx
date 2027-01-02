import type { Metadata } from "next";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { tecnicosDaOs } from "@/lib/atividade-equipe";
import Link from "next/link";
import { MessageSquareWarning } from "lucide-react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { enderecoFotoDoChamado, ondeFotosDoChamado } from "@/lib/portal/fotos-chamado";
import { requirePortalSession, podeVerChamados, escopoDasOs } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { formatarData, formatarDataHora } from "@/lib/utils";
import { URGENCIA_INFO, urgenciaDaPrioridade } from "@/lib/portal/chamado-urgencia";
import { nomeNoPortal } from "@/lib/equipamento-descricao";
import { diaBR, PortalSecao, PortalTitulo } from "@/components/portal/portal-ui";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { STATUS_ENCERRADOS, caminhoValendo, descricaoParaOCliente, estadoParaOCliente, naturezaDaOs, ondeDoServico, servicoParaOCliente, temHoraMarcada, visitaParaOCliente } from "@/lib/portal/inicio";
import { tiposDeVisitaProgramada } from "@/lib/portal/inicio-server";
import { ACAO_INATIVADA, ACOES_DA_LINHA_DO_TEMPO, linhaDoTempoDoChamado, marcosDoHistorico } from "@/lib/portal/linha-do-tempo";
import { LinhaDoTempoChamado } from "@/components/portal/linha-do-tempo-chamado";
import { caminhoPublicoAceite, estadoDoAceite, notaDoAceite, temRessalva } from "@/lib/os/aceite";
import { Estrelas } from "@/components/os/estrelas";
import { temModulo } from "@/lib/modulos/servidor";
import { comentariosExternosDaOs } from "@/lib/os/comentarios-externos-server";
import { ResponderChamado } from "@/components/portal/responder-chamado";
import { enderecoAnexoComentarioNoPortal, textoTamanho } from "@/lib/os/ficha/comentarios-externos";
import { VideoDoChamado } from "@/components/portal/video-do-chamado";
import { MARCA_VIDEO, enderecoDoVideo } from "@/lib/portal/video";
import { armazenamentoLigado } from "@/lib/arquivos/armazenamento";
import { AtualizarSozinha } from "@/components/portal/atualizar-sozinha";
import { CancelarChamado } from "@/components/portal/cancelar-chamado";
import { TextoComentario } from "@/components/portal/texto-comentario";
import { dentroDoPrazoDoComentario } from "@/lib/portal/voltas";
import { bloqueioDoChamado } from "@/lib/portal/voltas-server";
import { linkDoRelatorioNoPortal } from "@/lib/portal/paginas-publicas";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { reclamacaoNoPortal } from "@/lib/ocorrencias/portal-server";

export const metadata: Metadata = { title: "Portal · Chamado" };
export const dynamic = "force-dynamic";

export default async function PortalChamadoDetalhe({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ video?: string | string[] }> }) {
  const { id } = await params;
  const sessao = await requirePortalSession();
  if (!podeVerChamados(sessao)) return <SemAcesso />;
  const { user } = sessao;

  const os = await prisma.ordemServico.findFirst({
    // PC-03: quem só abre chamados abre só o que abriu (campo direto: o spread aqui custava ~1 milhão de tipos ao tsc)
    where: { id, empresaId: user.empresaId, clienteId: user.clienteId, ...escopoDasOs(user) },
    include: {
      responsavel: { select: { nome: true } },
      // Leva J: quem executou (as atividades), com as especialidades quando a empresa mostra
      atividades: {
        where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" },
        select: {
          tecnico: { select: { nome: true, especialidades: true } }, tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
          // Rodada 3 (PR 1): o tipo de serviço e os equipamentos dão o título
          tipoOsId: true, tipoOs: { select: { nome: true } }, equipamentos: { select: { equipamentoId: true } },
          // Rodada 3 (PR 2): a linha do tempo (agenda, início e o "A caminho" do app)
          status: true, dataAgendada: true, semHorario: true, iniciadaEm: true,
          avisosCliente: { where: { evento: "A_CAMINHO" }, orderBy: { registradoEm: "desc" }, take: 1, select: { registradoEm: true } },
        },
      },
      // Rodada 3 (PR 2): só os registros que viram marco público (nunca o histórico interno inteiro)
      historico: {
        where: { OR: [{ acao: { in: [...ACOES_DA_LINHA_DO_TEMPO] } }, { acao: { startsWith: ACAO_INATIVADA } }] },
        orderBy: { criadoEm: "asc" }, select: { acao: true, criadoEm: true },
      },
      pmocExecucoes: { select: { equipamentoId: true } },
      tipoProblema: { select: { nome: true } },
      unidade: { select: { nome: true } },
      equipamento: { select: { id: true, ativo: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, localizacao: true, tipoEquipamento: { select: { nome: true } } } },
      relatorios: { where: { escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, take: 1, select: { tokenPublico: true } },
      aceite: { select: { token: true, situacao: true, nome: true, confirmadoEm: true, ressalva: true, avaliacao: true } },
    },
  });
  if (!os) notFound();
  // OS igual ao Field (parte 5): a comunicação externa (tolerante: sem a tabela no banco, a página abre sem ela)
  const comentarios = await comentariosExternosDaOs(user.empresaId, os.id, { contatoId: user.id }).catch(() => []);
  const comEspecialidades = await mostrarEspecialidades(user.empresaId);
  // Rodada 3: cada técnico com o nome numa linha e as especialidades na linha de apoio (sem travessão)
  const equipe = tecnicosDaOs(os.atividades, comEspecialidades);
  const tecnicos = equipe.map((t) => t.nome);
  const aceite = estadoDoAceite(os.status, os.aceite);
  // O relatório do cliente (o mesmo link de Documentos) e o equipamento abre o detalhe só para quem vê equipamentos
  const relatorio = os.relatorios[0]?.tokenPublico ?? null;
  // Loja de Módulos: com Equipamentos desligado, o nome fica (histórico da OS), sem o link para a seção
  const verEquipamentos = !!user.permissoes?.verEquipamentos && (await temModulo(user.empresaId, "equipamentos"));
  // Rodada 3 (PR 1): o título que o cliente entende (serviço, local, equipamento); o número fica secundário
  const numero = os.chamadoNumero ?? os.numero;
  const tipos = os.atividades.map((a) => a.tipoOs?.nome);
  const servico = servicoParaOCliente({ tipos, tipoProblema: os.tipoProblema?.nome, descricao: os.descricao, origem: os.origem });
  const tipoDoServico = servicoParaOCliente({ tipos });
  const qtdEquipamentos = new Set([...os.pmocExecucoes.map((e) => e.equipamentoId), ...os.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))]).size;
  const onde = ondeDoServico({ unidade: os.unidade?.nome ?? null, equipamento: os.equipamento ? nomeNoPortal(os.equipamento) : null, equipamentos: qtdEquipamentos });
  // O dia da visita, o mesmo do Início, dos Chamados e da Agenda
  const daAgenda = visitaParaOCliente(os.atividades, os.previsaoConclusao);
  const estado = estadoParaOCliente(os.status, daAgenda.passou);

  // Só as fotos enviadas pelo cliente ao abrir o chamado (criadas junto com a OS); o que a equipe sobe depois é
  // material interno (lib/portal/fotos-chamado.ts). FOTOS FORA DO BANCO (b): a página lê só id e nome; cada <img>
  // pede a foto à rota, que o navegador guarda (antes, todas em base64 dentro do HTML, lidas a cada visita)
  const fotos = os.origem === "PORTAL_CLIENTE"
    ? await prisma.osAnexo.findMany({ where: ondeFotosDoChamado(os), orderBy: { criadoEm: "asc" }, select: { id: true, nome: true } })
    : [];

  // O vídeo que o cliente enviou (só id e nome; o arquivo sai pela rota) e se a empresa recebe vídeo (armazenamento ligado)
  const [videos, aceitaVideo] = await Promise.all([
    prisma.osAnexo.findMany({ where: { ordemServicoId: os.id, clientId: { startsWith: MARCA_VIDEO } }, orderBy: { criadoEm: "asc" }, select: { id: true, nome: true } }),
    armazenamentoLigado(),
  ]);
  const enviaVideo = aceitaVideo && os.status !== "CANCELADA";
  const videoFaltou = (await searchParams)?.video === "faltou";

  // Rodada 3 (PR 2): a linha do tempo pública, só com registros de verdade (lib/portal/linha-do-tempo.ts)
  const tiposDeVisita = await tiposDeVisitaProgramada(user.empresaId);
  const natureza = naturezaDaOs({
    origem: os.origem, periodoRecorrencia: os.periodoRecorrencia, temExecucaoPmoc: os.pmocExecucoes.length > 0,
    tipoOsIds: os.atividades.map((a) => a.tipoOsId).filter((t): t is string => !!t),
  }, tiposDeVisita);
  const visita = daAgenda.atividade;
  const caminhos = os.atividades.flatMap((a) => a.avisosCliente.map((v) => ({ quando: v.registradoEm, tecnico: a.tecnico?.nome ?? null })))
    .sort((a, b) => b.quando.getTime() - a.quando.getTime());
  const inicios = os.atividades.map((a) => a.iniciadaEm).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime());
  const marcos = linhaDoTempoDoChamado({
    natureza, origem: os.origem, status: os.status, criadoEm: os.criadoEm,
    ...marcosDoHistorico(os.historico),
    agendadoPara: visita?.dataAgendada ?? os.previsaoConclusao ?? null,
    // Sem hora de verdade (a visita "sem horário" do cronograma, ou só a previsão do dia): só a data
    agendadoSemHorario: !temHoraMarcada(visita),
    visitaPassou: estado.rotulo === "A reagendar",
    tecnicoAgendado: visita?.tecnico?.nome ?? null,
    // O toque antigo, sem início, não vale: a visita remarcada não aparece "a caminho" (no serviço já iniciado, fica o registro)
    aCaminho: caminhos[0] && (inicios.length || STATUS_ENCERRADOS.has(os.status) || caminhoValendo(caminhos[0].quando)) ? caminhos[0] : null,
    iniciadoEm: inicios[0] ?? os.dataInicio ?? null,
    concluidoEm: os.dataConclusao,
    tecnicos: tecnicos as string[],
    aceite: os.aceite ? { situacao: os.aceite.situacao, nome: os.aceite.nome, confirmadoEm: os.aceite.confirmadoEm } : null,
  });
  const marcosComCancelamento = marcos.map((m) => (m.etapa === "cancelado" && !m.quando ? { ...m, quando: os.atualizadoEm } : m));
  // O topo acompanha a linha do tempo: com o técnico a caminho, a OS ainda está "Agendada" no sistema, mas o cliente vê o deslocamento
  const atual = marcos.find((m) => m.situacao === "atual");
  const estadoTopo = atual?.etapa === "a-caminho" && atual.tom ? { tom: atual.tom, rotulo: atual.rotulo } : estado;

  // O cliente cancela o chamado que abriu, enquanto ninguém saiu para atender (a rota confere de novo)
  const podeCancelar = !!user.permissoes?.abrirChamados && !(await bloqueioDoChamado({ ...user, escopo: escopoDasOs(user) }, os.id)).bloqueio;

  // O problema voltou depois do serviço: a reclamação sai daqui já com a OS, o local e o equipamento
  const podeReclamar = os.status === "CONCLUIDA" && !!user.permissoes?.abrirChamados && (await reclamacaoNoPortal(user.empresaId));

  return (
    <div className="space-y-6">
      {!STATUS_ENCERRADOS.has(os.status) && <AtualizarSozinha />}
      <PortalTitulo
        voltar={{ href: "/portal/chamados", rotulo: "Chamados" }}
        titulo={servico ?? `Chamado ${numero}`}
        descricao={
          <span className="flex flex-wrap gap-x-4 gap-y-0.5" data-chamado-subtitulo>
            {onde.map((o, i) => <span key={o} className={i === 0 ? "min-w-0 font-medium text-ink" : "min-w-0"}>{o}</span>)}
            <span className="font-mono text-xs self-center" data-numero-os>{numero}</span>
            {/* A abertura é do chamado; na visita programada seria o dia em que o cronograma gerou a OS */}
            {natureza === "chamado" && <span className="tabular-nums" data-abertura-chamado>Abertura {formatarData(os.criadoEm, "dd/MM/yyyy HH:mm")}</span>}
          </span>
        }
        acoes={
          <span className="flex flex-wrap items-center gap-3">
            <PontoEstado tom={estadoTopo.tom} rotulo={estadoTopo.rotulo} className="text-sm" data-status-chamado={os.status} />
            {podeCancelar && <CancelarChamado osId={os.id} />}
            {podeReclamar && <Link href={`/portal/reclamacao?chamado=${os.id}`} className="btn-secondary max-md:min-h-[44px]" data-reclamar-do-chamado><MessageSquareWarning className="w-4 h-4" aria-hidden /> Registrar reclamação</Link>}
          </span>
        }
      />

      {/* Rodada 3 (PR 2): a confirmação no padrão visual (rótulo, estado e a ação); a data e quem confirmou ficam na linha do tempo */}
      {aceite === "AGUARDANDO" && (
        <div className="bg-white border border-surface-border rounded-card shadow-card px-5 py-4 flex items-center justify-between gap-3 flex-wrap" data-aceite-chamado="AGUARDANDO">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Confirmação do serviço</p>
            <p className="mt-0.5 text-xs"><PontoEstado tom="andamento" rotulo="Aguardando confirmação" /></p>
          </div>
          <Link href={caminhoPublicoAceite(os.aceite!.token)} className="btn-primary shrink-0" data-confirmar-chamado>
            Confirmar
          </Link>
        </div>
      )}
      {aceite === "CONFIRMADO" && (
        <div className="bg-white border border-surface-border rounded-card shadow-card px-5 py-4 flex items-start justify-between gap-3 flex-wrap" data-aceite-chamado="CONFIRMADO">
          <dl className="min-w-0 space-y-2 text-sm">
            <div><dt className="text-xs text-ink-muted">Confirmação do serviço</dt><dd className="mt-0.5"><PontoEstado tom="concluida" rotulo={`Confirmado por ${(os.aceite!.nome ?? "").trim() || "cliente"}`} /></dd></div>
            {temRessalva(os.aceite) && <div data-aceite-chamado-ressalva><dt className="text-xs text-ink-muted">Ressalva</dt><dd className="text-ink mt-0.5 break-words whitespace-pre-wrap">{os.aceite!.ressalva}</dd></div>}
            {notaDoAceite(os.aceite) && <div data-aceite-chamado-avaliacao><dt className="text-xs text-ink-muted">Avaliação</dt><dd className="mt-0.5"><Estrelas nota={notaDoAceite(os.aceite)!} tamanho="sm" /></dd></div>}
          </dl>
          <Link href={caminhoPublicoAceite(os.aceite!.token)} className="text-sm font-medium text-acento hover:underline shrink-0">Relatório</Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6 min-w-0">
          {/* Varredura 23/12: "quando vem?" é a primeira pergunta; no celular o passo atual ficava depois das fotos, do vídeo e dos comentários */}
          <PortalSecao titulo="Acompanhamento" data-chamado-acompanhamento>
            <LinhaDoTempoChamado marcos={marcosComCancelamento} />
          </PortalSecao>

          <PortalSecao titulo="Descrição">
            <p className="text-sm text-ink whitespace-pre-wrap break-words" data-descricao-chamado>{descricaoParaOCliente(os.descricao, os.tipoProblema?.nome)}</p>
          </PortalSecao>

          {fotos.length > 0 && (
            <PortalSecao titulo="Fotos enviadas" apoio={fotos.length}>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {fotos.map((f) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <a key={f.id} href={enderecoFotoDoChamado(os.id, f.id)} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${f.nome}`}><img src={enderecoFotoDoChamado(os.id, f.id)} alt={f.nome} loading="lazy" className="w-full h-28 object-cover rounded-lg border border-surface-border" data-foto-chamado /></a>
                ))}
              </div>
            </PortalSecao>
          )}

          {(videos.length > 0 || enviaVideo) && (
            <PortalSecao titulo="Vídeo" apoio={videos.length || undefined}>
              <div className="space-y-3">
                {videos.map((v) => (
                  <video key={v.id} src={enderecoDoVideo(os.id, v.id)} controls playsInline preload="metadata" aria-label={v.nome} className="w-full max-h-80 rounded-lg border border-surface-border bg-black" data-video-chamado />
                ))}
                {enviaVideo && <VideoDoChamado osId={os.id} faltou={videoFaltou} />}
              </div>
            </PortalSecao>
          )}

          {/* OS igual ao Field (parte 5): a comunicação externa da OS (o que a equipe escreveu ao cliente, com os anexos).
              A conversa interna (o técnico e as equipes) nunca aparece aqui. */}
          {/* Parte 16: a seção fica sempre (menos na OS cancelada), com o "Responder" do cliente embaixo */}
          {(comentarios.length > 0 || os.status !== "CANCELADA") && (
            <PortalSecao titulo="Comentários" apoio={comentarios.length}>
              {comentarios.length === 0 && <PrimeiraVez compacto frase="Nenhum comentário." texto="Escreva para falar com a equipe sobre este chamado." data-comentarios-vazio />}
              <ol className="space-y-3" data-comentarios-chamado>
                {comentarios.map((c) => (
                  <li key={c.id} className={c.doCliente ? "rounded-lg border border-acento/30 bg-acento-claro p-3 ml-6" : "rounded-lg border border-surface-border p-3 mr-6"} data-comentario-chamado data-de={c.doCliente ? "cliente" : "equipe"}>
                    <p className="text-xs text-ink-muted"><span className="font-medium text-ink">{c.autor}</span>{!c.doCliente && " · Equipe"} · {formatarDataHora(c.criadoEm)}{c.editadoEm && " · Corrigido"}</p>
                    <TextoComentario osId={os.id} id={c.id} texto={c.texto} podeCorrigir={c.meu && os.status !== "CANCELADA" && dentroDoPrazoDoComentario(c.criadoEm)} />
                    {c.anexos.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {c.anexos.map((a) => (
                          <li key={a.id}>
                            <a href={enderecoAnexoComentarioNoPortal(os.id, a.id)} target="_blank" rel="noopener noreferrer" className="text-sm text-acento hover:underline" data-anexo-comentario-chamado>
                              {a.nome} <span className="text-xs text-ink-muted">({textoTamanho(a.tamanho)})</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
              {os.status !== "CANCELADA" && <ResponderChamado osId={os.id} />}
            </PortalSecao>
          )}
        </div>

        <PortalSecao titulo="Detalhes" className="self-start">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-xs text-ink-muted">{tecnicos.length > 1 ? "Técnicos" : "Técnico"}</dt><dd className="mt-0.5 space-y-1.5" data-portal-tecnicos>
              {equipe.length
                ? equipe.map((t) => (
                    <div key={t.nome} data-portal-tecnico>
                      <p className="text-ink">{t.nome}</p>
                      {t.especialidades && <p className="text-xs text-ink-muted" data-portal-especialidades>{t.especialidades}</p>}
                    </div>
                  ))
                : <p className="text-ink">{os.responsavel?.nome ?? "A designar"}</p>}
            </dd></div>
            <div><dt className="text-xs text-ink-muted">Urgência</dt><dd className="text-ink mt-0.5" data-urgencia-chamado>{URGENCIA_INFO[urgenciaDaPrioridade(os.prioridade)].rotulo}</dd></div>
            {tipoDoServico && servico !== tipoDoServico && <div><dt className="text-xs text-ink-muted">Serviço</dt><dd className="text-ink mt-0.5" data-servico-chamado>{tipoDoServico}</dd></div>}
            {os.tipoProblema && servico !== os.tipoProblema.nome && <div><dt className="text-xs text-ink-muted">Tipo do problema</dt><dd className="text-ink mt-0.5" data-tipo-problema-chamado>{os.tipoProblema.nome}</dd></div>}
            {os.equipamento && (
              <div><dt className="text-xs text-ink-muted">Equipamento</dt><dd className="mt-0.5" data-chamado-equipamento>
                {/* O inativo não tem página no portal */}
                {verEquipamentos && os.equipamento.ativo
                  ? <Link href={`/portal/equipamentos/${os.equipamento.id}`} className="text-acento hover:underline">{nomeNoPortal(os.equipamento)}</Link>
                  : <span className="text-ink">{nomeNoPortal(os.equipamento)}</span>}
              </dd></div>
            )}
            {daAgenda.dia && <div><dt className="text-xs text-ink-muted">{os.status === "CONCLUIDA" ? "Visita" : "Visita prevista"}</dt><dd className="text-ink mt-0.5 tabular-nums" data-visita-prevista>{diaBR(daAgenda.dia)}{daAgenda.hora ? ` ${daAgenda.hora}` : ""}</dd></div>}
            {relatorio && <div><dt className="text-xs text-ink-muted">Relatório</dt><dd className="mt-0.5"><a href={linkDoRelatorioNoPortal(relatorio)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center text-acento hover:underline max-md:min-h-[44px] max-md:min-w-[44px]" data-relatorio-chamado>Ver</a></dd></div>}
          </dl>
        </PortalSecao>
      </div>
    </div>
  );
}

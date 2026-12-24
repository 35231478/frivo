import type { Metadata } from "next";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
// CAL-01: todo link desta página é de período ou de visão e leva os filtros escolhidos depois do carregamento
import { IrParaData, LinkPeriodo as Link } from "@/components/calendario/link-periodo";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { Dica } from "@/components/ui/dica";
import { cn, formatarData } from "@/lib/utils";
import { AtualizarCalendario } from "@/components/calendario/atualizar-calendario";
import { BotaoNovo } from "@/components/listagem/cabecalho-lista";
import { ESTILO_GRUPO, LARGURA_BARRA, type GrupoStatus } from "@/lib/calendario/cores";
import { CalendarioPainel } from "@/components/calendario/calendario-painel";
import type { CelulaDia, CardOs } from "@/components/calendario/calendario-grid";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { temModulo } from "@/lib/modulos/servidor";
import { entraNoAtendimento, papelNoAtendimento } from "@/lib/whatsapp/atendimento";
import { contadorDaCaixa } from "@/lib/whatsapp/atendimento-server";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { osAtrasada } from "@/lib/os/prazo-execucao";
import { chaveDiaBR, chaveDiaCivil, partesBR } from "@/lib/fuso";
import { estadoVisivelDaAtividade } from "@/lib/os/estado-atividade";
import { desdeQuandoEmCurso, idsEmCursoDeOutroDia } from "@/lib/os/em-curso-server";
import { gridCalendario, lerVisao, passoDoPeriodo, pelaHora, posicaoNoCalendario, rotuloCurtoDoPeriodo, rotuloDoPeriodo, type PontoDoCalendario } from "@/lib/calendario/grid";
import { versaoDaAgenda } from "@/lib/calendario/versao-server";
import { nomeDoFeriado } from "@/lib/dias-uteis";
import { SELECT_AUSENCIA, motivoDaAusencia } from "@/lib/operacao/ausencia";
import { SolicitacoesGaveta } from "@/components/calendario/solicitacoes-gaveta";
import { numerosDasVisitas } from "@/lib/os/visitas-server";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Repeat } from "lucide-react";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";
import { whereToquesDaVisita } from "@/lib/os/comecou";

// Vocabulário (docs/vocabulario.md): a tela é a Agenda, como no menu
export const metadata: Metadata = { title: "Agenda" };

/** Chave "AAAA-MM-DD" de um dia do grid (dia civil, meia-noite UTC). */
function chave(d: Date) {
  return chaveDiaCivil(d);
}

/** A chave do cartão: a OS, o dia e a visita (a OS pela data prevista não tem visita) */
const chaveDoCartao = (osId: string, dia: string, atividadeId?: string | null) => `${osId}:${dia}${atividadeId ? `:${atividadeId}` : ""}`;

/** A legenda: a barra de cada status, como aparece à esquerda do cartão (5 cores, uma por status) */
const LEGENDA: GrupoStatus[] = ["aberta", "deslocamento", "andamento", "concluida", "atrasada"];

/** Princípio 7: como a tela funciona fica no ⓘ do título, não num parágrafo em cima da grade. */
const AJUDA = "Arraste o cartão para reagendar a OS; clique no dia para ver tudo ou abrir uma OS nova. OS dividida em visitas aparece em cada dia dela. No Dia, cada coluna é uma equipe.";

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;
  // A Agenda mostra as OS: pede também OS › Visualizar (o portão do endereço já conferiu a Agenda)
  if (!pode(session.user.permissoes, "ordens", "visualizar", session.user.role)) redirect("/sem-permissao");

  // O calendário inteiro no relógio de Brasília (o servidor roda em UTC): "hoje", os dias do grid,
  // a hora e o dia de cada card — o mesmo que o app do técnico mostra
  const hoje = new Date();
  const hojeBR = partesBR(hoje);
  const mes = Number(sp.mes) || hojeBR.mes + 1;
  const ano = Number(sp.ano) || hojeBR.ano;
  const view = lerVisao(sp.view);

  // Grid e limites no relógio de Brasília (lib/calendario/grid.ts)
  const diaRef = Number(sp.dia) || (hojeBR.mes + 1 === mes && hojeBR.ano === ano ? hojeBR.dia : 1);
  const { dias, chaves: chavesGrid, periodo, periodoDia } = gridCalendario({ ano, mes, view, dia: diaRef });

  // A visita em curso que atravessou a meia-noite também aparece em hoje, até concluir ou pausar (lib/os/em-curso-server)
  const chaveHoje = chaveDiaBR(hoje);
  const emCurso = new Set(chavesGrid.has(chaveHoje) ? await idsEmCursoDeOutroDia(empresaId, hoje) : []);
  const visitasDoPeriodo = emCurso.size ? { OR: [{ dataAgendada: periodo }, { id: { in: [...emCurso] } }] } : { dataAgendada: periodo };

  // Carrega TODAS as OS do período. Os filtros do painel são aplicados no cliente
  // (esmaecendo os cards que não correspondem, sem removê-los do calendário).
  const where: any = {
    empresaId,
    // OS inativadas (CANCELADA) saem do calendário
    status: { not: "CANCELADA" },
    // Solicitação de cliente pendente (portal/QR, aguardando atendimento) não é
    // agendamento: só entra no calendário depois de aceita (vira AGENDADA)
    NOT: { ...SOLICITACAO_PENDENTE },
    OR: [
      { previsaoConclusao: periodo },
      { previsaoConclusao: periodoDia },
      // OS sem data prevista nem atividade no período: aparece no dia do prazo dela
      { previsaoConclusao: null, prazoExecucao: periodoDia },
      { atividades: { some: visitasDoPeriodo } },
    ],
  };

  const { permissoes, role } = session.user;
  const veSolicitacoes = pode(permissoes, "ordens", "editar", role) || pode(permissoes, "ordens", "excluir", role);
  const podeCriarOs = pode(permissoes, "ordens", "criar", role);
  // Atendimento WhatsApp (PR 2): a mesma caixa traz as conversas abertas, para quem atende (com o módulo ligado)
  const papelWhatsapp = papelNoAtendimento({ id: session.user.id!, permissoes, role });
  const caixaWhatsapp = async () => {
    if (!entraNoAtendimento(papelWhatsapp) || !(await temModulo(empresaId, "whatsapp"))) return { ve: false, total: 0 };
    return { ve: true, total: (await contadorDaCaixa(empresaId, papelWhatsapp)).total };
  };
  // O cliente e o local já escolhidos no filtro, quando não têm OS no período (o seletor continua mostrando o nome)
  const clienteFiltro = sp.clienteId ?? "", unidadeFiltro = sp.unidadeId ?? "";
  // CAL-02: tudo numa rodada só (a caixa do WhatsApp também); clientes e locais dos filtros saem das OS do período
  // A versão é lida ANTES das OS: o que mudar no meio da leitura aparece na próxima pergunta (lib/calendario/versao-server)
  const versao = await versaoDaAgenda(empresaId, { gte: periodo.gte, lt: new Date(periodo.lte.getTime() + 1) });
  const [ordens, tecnicos, tiposOs, filtradosFora, solicitacoesPendentes, whatsappAbertas, equipes] = await Promise.all([
    prisma.ordemServico.findMany({
      where: comEscopo(where, filtroOrdens(session.user)), // COM-1: "Ver só os próprios"
      select: {
        id: true, numero: true, chamadoNumero: true, status: true, prioridade: true, origem: true, previsaoConclusao: true, prazoExecucao: true,
        cliente: { select: { id: true, nome: true, nomeFantasia: true } },
        unidade: { select: { id: true, nome: true } },
        // Projetos (O-1, PR B): a obra da OS (o selo no cartão e o filtro "Obra")
        projetoVinculo: { select: { projeto: { select: { id: true, numero: true, titulo: true } }, etapa: { select: { nome: true } } } },
        atividades: {
          where: visitasDoPeriodo,
          select: {
            id: true,
            dataAgendada: true,
            // A visita "sem horário" (o meio-dia do cronograma do PMOC/da obra): o cartão diz "sem horário", não "12:00"
            semHorario: true,
            duracaoMin: true,
            planoVisitasId: true,
            tipoOs: { select: { id: true, nome: true } },
            tecnico: { select: { id: true, nome: true } },
            equipe: { select: { id: true, nome: true, cor: true } },
            equipes: { select: { equipeId: true } },
            tecnicosEquipe: { select: { tecnico: { select: { id: true, nome: true } } }, orderBy: { criadoEm: "asc" } },
            veiculo: { select: { placa: true, modelo: true } },
            status: true, iniciadaEm: true,
            // Os toques "A caminho"/"Cheguei" de HOJE (e o "Cheguei" de ontem, da visita que atravessou a meia-noite): o cartão de hoje fica "Em deslocamento" (lib/os/estado-atividade)
            avisosCliente: { where: whereToquesDaVisita(hoje), select: { evento: true, registradoEm: true } },
          },
          orderBy: { dataAgendada: "asc" },
        },
      },
      orderBy: { previsaoConclusao: "asc" },
      // Sem limite: um corte aqui fazia OS sumirem do calendário em meses cheios
    }),
    prisma.tecnico.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    // CAL-03: o cadastro dos tipos vai junto (Nova OS e Aceitar não buscam de novo)
    prisma.tipoOs.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, descricao: true, cor: true }, orderBy: { nome: "asc" } }),
    Promise.all([
      clienteFiltro ? prisma.cliente.findMany({ where: { empresaId, id: clienteFiltro }, select: { id: true, nome: true, nomeFantasia: true } }) : [],
      unidadeFiltro ? prisma.unidade.findMany({ where: { empresaId, id: unidadeFiltro }, select: { id: true, nome: true, clienteId: true } }) : [],
    ]),
    veSolicitacoes ? prisma.ordemServico.count({ where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE }, filtroOrdens(session.user)) }) : Promise.resolve(0),
    caixaWhatsapp(),
    prisma.equipe.findMany({ where: { empresaId, status: "ATIVA" }, select: { id: true, nome: true, cor: true, liderId: true, membros: { select: { id: true, nome: true, ativo: true, ...SELECT_AUSENCIA }, orderBy: { nome: "asc" } } }, orderBy: { nome: "asc" } }),
  ]);
  const veWhatsapp = whatsappAbertas.ve;

  // OS em campanha: cada dia mostra qual visita é ("Visita 3 de 12"); a foto de cada pessoa vai como endereço
  // (lib/colaborador/foto-server), não o base64 de todo mundo dentro da página
  const idsPessoas = [...new Set([...tecnicos.map((t) => t.id), ...ordens.flatMap((os) => os.atividades.flatMap((a) => [a.tecnico?.id, ...a.tecnicosEquipe.map((t) => t.tecnico.id)]))])].filter(Boolean) as string[];
  const [visitas, fotos] = await Promise.all([numerosDasVisitas(ordens.flatMap((os) => os.atividades)), fotosDosColaboradores(idsPessoas)]);
  const foto = (id: string | null | undefined) => (id ? fotos.get(id) ?? null : null);
  // Os filtros de cliente e de local: os que têm OS no período (o filtro age sobre elas) e o já escolhido
  const porId = <T extends { id: string }>(l: T[]) => [...new Map(l.map((x) => [x.id, x])).values()];
  const clientes = porId([...ordens.map((o) => o.cliente), ...filtradosFora[0]]).sort((a, b) => (nomeExibido(a)).localeCompare(nomeExibido(b), "pt-BR"));
  const unidades = porId([...ordens.flatMap((o) => (o.unidade ? [{ ...o.unidade, clienteId: o.cliente.id }] : [])), ...filtradosFora[1]]).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  // As equipes da visita; a visita sem equipe conta na equipe de quem responde por ela (o filtro e as colunas do Dia)
  const equipeDaPessoa = new Map<string, string>();
  for (const e of equipes) for (const id of [e.liderId, ...e.membros.map((m) => m.id)]) if (id && !equipeDaPessoa.has(id)) equipeDaPessoa.set(id, e.id);
  const equipesDaVisita = (a: (typeof ordens)[number]["atividades"][number]) => {
    const ids = [...new Set([a.equipe?.id, ...a.equipes.map((e) => e.equipeId)].filter((x): x is string => !!x))];
    if (ids.length) return ids;
    const doResponsavel = a.tecnico ? equipeDaPessoa.get(a.tecnico.id) : undefined;
    return doResponsavel ? [doResponsavel] : [];
  };
  // Monta os cards e os posiciona por dia (preferindo a atividade agendada; senão a previsão)
  const eventosPorDia: Record<string, CardOs[]> = {};
  // O cartão de hoje da visita em curso → o cartão do dia dela (o total conta a visita uma vez)
  const cartaoDeOrigem = new Map<string, string>();
  for (const os of ordens) {
    // Um card por VISITA agendada. Era um por dia: a segunda visita do mesmo dia (outra equipe, à tarde) não aparecia, e o
    // filtro por técnico não achava a OS. Sem atividade no período, o card fica na previsão de conclusão.
    const cartoes: { k: string; data: Date; ativ: (typeof os.atividades)[number] | null; desde?: string | null }[] = [];
    for (const at of os.atividades) {
      if (!at.dataAgendada) continue;
      const d = new Date(at.dataAgendada);
      const k = posicaoNoCalendario(d, true).chave;
      if (!chavesGrid.has(k)) continue;
      if (at.status === "CANCELADA" && os.atividades.length > 1) continue; // a visita cancelada não esconde nem repete a que vale
      cartoes.push({ k, data: d, ativ: at });
    }
    // Sem atividade no período: a OS fica na DATA PREVISTA (agenda) ou, sem ela, no dia do prazo
    const semAtividade = os.previsaoConclusao ?? os.prazoExecucao;
    if (cartoes.length === 0 && semAtividade) {
      const d = new Date(semAtividade);
      const k = posicaoNoCalendario(d, false).chave;
      if (chavesGrid.has(k)) cartoes.push({ k, data: d, ativ: null });
    }

    const seguindo = os.atividades.find((at) => emCurso.has(at.id));
    if (seguindo && !cartoes.some((c) => c.k === chaveHoje && c.ativ)) {
      const semVisita = cartoes.findIndex((c) => c.k === chaveHoje);
      if (semVisita >= 0) cartoes.splice(semVisita, 1);
      cartoes.push({ k: chaveHoje, data: seguindo.dataAgendada ?? seguindo.iniciadaEm ?? hoje, ativ: seguindo, desde: desdeQuandoEmCurso(seguindo) });
      if (seguindo.dataAgendada) cartaoDeOrigem.set(chaveDoCartao(os.id, chaveHoje, seguindo.id), chaveDoCartao(os.id, chaveDiaBR(seguindo.dataAgendada), seguindo.id));
    }

    // Atrasada é o PRAZO de execução (o próprio ou, sem ele, o dia previsto) — a regra única
    const atrasada = osAtrasada(os, hoje);
    for (const { k, data: posData, ativ, desde } of cartoes) {
      const card: CardOs = {
        chave: chaveDoCartao(os.id, k, ativ?.id),
        id: os.id,
        numero: os.numero,
        chamadoNumero: os.chamadoNumero,
        origem: os.origem,
        atividadeId: ativ?.id ?? null,
        clienteId: os.cliente.id,
        tecnicoId: ativ?.tecnico?.id ?? null,
        tipoOsId: ativ?.tipoOs?.id ?? null,
        clienteCurto: nomeExibido(os.cliente),
        clienteCompleto: os.cliente.nome,
        unidadeId: os.unidade?.id ?? null,
        unidade: os.unidade?.nome ?? null,
        tipoOs: ativ?.tipoOs?.nome ?? null,
        // Hora de Brasília; previsão só de dia (sem hora) não inventa "00:00", e a visita "sem horário" não vira "12:00"
        hora: desde ? null : posicaoNoCalendario(posData, !!ativ, ativ?.semHorario).hora,
        desde: desde ?? null,
        dataFmt: formatarData(posData, "dd/MM/yyyy"),
        tecnicoNome: ativ?.tecnico?.nome ?? null,
        tecnicoAvatar: foto(ativ?.tecnico?.id),
        // Equipe/membros da atividade (o responsável continua sendo tecnicoId)
        tecnicoIds: [ativ?.tecnico?.id, ...(ativ?.tecnicosEquipe ?? []).map((t) => t.tecnico.id)].filter(Boolean) as string[],
        membros: (ativ?.tecnicosEquipe ?? []).map((t) => ({ nome: t.tecnico.nome, avatar: foto(t.tecnico.id) })),
        equipeIds: ativ ? equipesDaVisita(ativ) : [],
        duracaoMin: ativ?.duracaoMin ?? null,
        equipeNome: ativ?.equipe?.nome ?? null,
        equipeCor: ativ?.equipe?.cor ?? null,
        // VO-38: a visita que já começou trava o arrastar (lib/calendario/travas)
        atividadeStatus: ativ?.status ?? null,
        veiculo: ativ?.veiculo ? `${ativ.veiculo.placa} — ${ativ.veiculo.modelo}` : null,
        visita: ativ && visitas.get(ativ.id) ? `Visita ${visitas.get(ativ.id)!.numero} de ${visitas.get(ativ.id)!.total}` : null,
        status: os.status,
        prioridade: os.prioridade,
        projetoId: os.projetoVinculo?.projeto.id ?? null,
        obra: os.projetoVinculo ? `${os.projetoVinculo.projeto.numero} ${os.projetoVinculo.projeto.titulo}${os.projetoVinculo.etapa ? ` · ${os.projetoVinculo.etapa.nome}` : ""}` : null,
        atrasada,
        deslocamento: !!ativ && estadoVisivelDaAtividade(ativ, hoje) === "EM_DESLOCAMENTO",
      };
      (eventosPorDia[k] ??= []).push(card);
    }
  }

  // Ordena os cards de cada dia pela hora
  for (const k of Object.keys(eventosPorDia)) {
    eventosPorDia[k].sort(pelaHora);
  }

  // Células para o grid client
  const celulas: CelulaDia[] = dias.map((d, idx) => {
    const inMonth = view !== "mensal" || d.getUTCMonth() === mes - 1;
    return { dateKey: chave(d), dayNum: d.getUTCDate(), inMonth, feriado: nomeDoFeriado(chave(d)), isToday: chaveDiaBR(hoje) === chave(d), rowIndex: Math.floor(idx / 7) };
  });
  // A semana que só tem dias do mês seguinte não ocupa uma linha da tela (novembro/2026 cabe em 5)
  while (celulas.length > 7 && celulas.slice(-7).every((c) => !c.inMonth)) celulas.length -= 7;

  // Total de OS posicionadas nas células do mês (ou da semana, na visão semanal)
  const cartoesDoMes = celulas.flatMap((c) => (c.inMonth ? eventosPorDia[c.dateKey] ?? [] : []));
  const chavesDoMes = new Set(cartoesDoMes.map((c) => c.chave));
  const totalMes = cartoesDoMes.filter((c) => !chavesDoMes.has(cartaoDeOrigem.get(c.chave) ?? "")).length;

  // Navegação de mês/semana mantendo todos os filtros já presentes na URL
  const baseParams = (extra: Record<string, string | number> | PontoDoCalendario) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (v) p.set(k, String(v));
    // `extra` manda: é ele que leva o período novo (mês, ou mês+dia na visão Semana)
    const overrides = Object.assign<Record<string, string | number>, typeof extra>({ mes, ano, view }, extra);
    for (const [k, v] of Object.entries(overrides)) if (v !== "" && v != null) p.set(k, String(v));
    return `?${p.toString()}`;
  };
  // As setas andam no período da VISÃO: semana a semana na Semana, mês a mês no Mês (até esta leva
  // as duas somavam um mês, e na Semana não havia como ir para a semana seguinte).
  const anterior = passoDoPeriodo(view, { ano, mes, dia: diaRef }, -1);
  const seguinte = passoDoPeriodo(view, { ano, mes, dia: diaRef }, 1);
  const [rotuloVoltar, rotuloAvancar] = view === "diaria" ? ["Dia anterior", "Próximo dia"] : view === "semanal" ? ["Semana anterior", "Próxima semana"] : ["Mês anterior", "Próximo mês"];
  // Na Semana o nome do mês sozinho mentiria quando ela atravessa o mês: vai o intervalo
  const rotuloPeriodo = rotuloDoPeriodo(view, dias, mes, ano);
  const rotuloCurto = rotuloCurtoDoPeriodo(view, dias, mes, ano);
  // Do Mês para a Semana ou o Dia: abre no dia que está na tela, ou em hoje quando o mês é o atual
  const VISOES = [["diaria", "Dia"], ["semanal", "Semana"], ["mensal", "Mês"]] as const;

  return (
    <SolicitacoesGaveta totalInicial={solicitacoesPendentes + whatsappAbertas.total} canalWhatsapp={veWhatsapp} tiposOs={tiposOs.map((t) => ({ id: t.id, nome: t.nome }))}>
    {/* Tudo num cartão só, colado no topo: título, navegação e visão numa barra; os filtros numa faixa fina;
        o resto da tela é da grade */}
    <div className="card overflow-visible -mt-2 sm:-mt-3">
        {/* Barra única: título · mês · visão (no celular o mês desce para a 2ª linha) */}
        <div className="px-3 py-2 sm:px-4 border-b border-surface-border flex flex-wrap items-center gap-x-3 gap-y-2" data-barra-calendario>
          <div className="order-1 flex items-center gap-2 min-w-0">
            <CalendarDays className="w-5 h-5 text-ink-muted shrink-0" aria-hidden />
            <h1 className="page-title text-lg sm:text-xl flex items-center gap-1.5">Agenda <Dica texto={AJUDA} rotulo="Agenda" lado="direita" /></h1>
          </div>

          <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center gap-2 sm:pl-3 sm:border-l sm:border-surface-border">
            <Link prefetch={false} href={baseParams(anterior)} aria-label={rotuloVoltar} title={rotuloVoltar} data-periodo-anterior className="p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt"><ChevronLeft className="w-4 h-4" aria-hidden /></Link>
            <Link prefetch={false} href={baseParams(seguinte)} aria-label={rotuloAvancar} title={rotuloAvancar} data-periodo-seguinte className="p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt"><ChevronRight className="w-4 h-4" aria-hidden /></Link>
            <div className="ml-1 text-base font-bold text-ink leading-tight whitespace-nowrap" data-rotulo-periodo><span className="sm:hidden">{rotuloCurto}</span><span className="hidden sm:inline">{rotuloPeriodo}</span></div>
            <Link prefetch={false} href={baseParams({ mes: hojeBR.mes + 1, ano: hojeBR.ano, dia: hojeBR.dia })}
              className="ml-1 inline-flex items-center px-3 py-1 rounded-lg border border-primary-500 text-primary-600 text-xs font-semibold hover:bg-primary-50 transition-colors">
              Hoje
            </Link>
            <IrParaData dia={chave(new Date(Date.UTC(ano, mes - 1, diaRef)))} />
          </div>

          <div className="order-2 sm:order-3 ml-auto flex items-center gap-2">
            <AtualizarCalendario de={chave(dias[0])} ate={chave(dias[dias.length - 1])} versao={versao} />
            <div className="flex rounded-lg border border-surface-border overflow-hidden text-sm">
              {VISOES.map(([v, rotulo]) => (
                <Link key={v} prefetch={false} href={baseParams({ view: v, dia: diaRef })} aria-current={view === v ? "page" : undefined} data-visao={v}
                  className={cn("px-3 py-1.5", view === v ? "bg-primary-500 text-white" : "bg-white text-ink-muted hover:bg-surface-alt")}>{rotulo}</Link>
              ))}
            </div>
            {/* OP M12 (prints do Field, 18/12): como no Calendário do Field, a Nova OS também fica no topo da Agenda */}
            {podeCriarOs && <BotaoNovo rotulo="Nova OS" href="/ordens/nova" dados={{ "data-agenda-nova-os": "" }} />}
          </div>
        </div>

        {/* Painel de filtros + grade */}
        <CalendarioPainel
          celulas={celulas}
          eventosPorDia={eventosPorDia}
          totalMes={totalMes}
          view={view}
          hoje={chaveHoje}
          equipes={equipes.map((e) => ({ id: e.id, nome: e.nome, cor: e.cor, membros: e.membros.filter((m) => m.ativo).map((m) => m.nome),
            ausentes: view === "diaria" ? e.membros.flatMap((m) => { const motivo = m.ativo ? motivoDaAusencia(m, chave(dias[0])) : null; return motivo ? [`${m.nome}: ${motivo}`] : []; }) : [] }))}
          opcoes={{
            clientes: opcoesDeClientes(clientes),
            tiposOs: tiposOs.map((t) => ({ value: t.id, label: t.nome })),
            tiposCadastro: tiposOs.map((t) => ({ ...t, ativo: true })),
            tecnicos: tecnicos.map((t) => ({ value: t.id, label: t.nome, avatar: foto(t.id) })),
            unidades: unidades.map((u) => ({ value: u.id, label: u.nome, clienteId: u.clienteId })),
            // Projetos (O-1, PR B): o filtro "Obra" (as obras que têm OS neste período)
            projetos: [...new Map(ordens.filter((o) => o.projetoVinculo).map((o) => [o.projetoVinculo!.projeto.id, { value: o.projetoVinculo!.projeto.id, label: `${o.projetoVinculo!.projeto.numero} ${o.projetoVinculo!.projeto.titulo}` }])).values()],
          }}
        />

        {/* Legenda */}
        <div className="px-3 sm:px-4 py-2 border-t border-surface-border flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted" data-legenda-calendario>
          <span className="font-semibold text-ink-muted uppercase tracking-wider">Status:</span>
          {LEGENDA.map((g) => (
            <span key={g} className="flex items-center gap-1.5">
              <span className={cn(LARGURA_BARRA, "h-3.5 rounded-full", ESTILO_GRUPO[g].barra)} aria-hidden />
              {ESTILO_GRUPO[g].rotulo}
            </span>
          ))}
          <span className="flex items-center gap-1.5 sm:ml-2"><AlertTriangle className="w-3 h-3" aria-hidden /> Prioridade alta ou urgente</span>
          <span className="flex items-center gap-1.5"><Repeat className="w-3 h-3" aria-hidden /> OS recorrente</span>
        </div>
    </div>
    </SolicitacoesGaveta>
  );
}

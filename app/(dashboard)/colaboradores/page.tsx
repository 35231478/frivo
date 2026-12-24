import { BUSCA_SEM_ACENTO } from "@/lib/busca-sem-acento";
import { SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { ocultaDadosPessoais, pode, veDadosPessoais } from "@/lib/permissoes";
import {
  LABELS_FUNCAO, WHERE_SEM_EQUIPE, datasAvisoColaborador, lerFiltrosColaboradores,
  montarOrderByColaboradores, montarWhereColaboradores, whereAvisoColaborador, WHERE_STATUS_COLABORADOR,
} from "@/lib/colaborador-listagem";
import { ColaboradoresListaClient, type ColaboradorLinha } from "./colaboradores-lista-client";
import { colaboradoresSemNotificacao } from "@/lib/push/sem-notificacoes-server";
import { localizacaoDosColaboradores } from "@/lib/colaborador/localizacao-server";
import { vagasDeTecnico } from "@/lib/assinatura/plano-da-empresa";
import { emailsConfirmados } from "@/lib/colaborador/email-confirmado";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import { ativoOuEscolhido, opcaoDoFiltro } from "@/lib/listagem/ativo-ou-escolhido";

export const metadata: Metadata = { title: "Colaboradores" };

const selectLinha = {
  id: true, nome: true, tipo: true, telefone: true, email: true, crea: true, ativo: true, statusColaborador: true, dataDemissao: true,
  especialidades: true, dataAdmissao: true, atualizadoEm: true, cpf: true, endereco: true, numero: true, bairro: true, cidade: true, estado: true,
  cargo: { select: { nome: true } },
  equipesMembro: { where: { status: "ATIVA" as const }, select: { id: true, nome: true, cor: true }, orderBy: { nome: "asc" as const } },
  equipesLideradas: { where: { status: "ATIVA" as const }, select: { id: true, nome: true, cor: true } },
  _count: { select: { atividadesOs: true } },
} as const;

export default async function ColaboradoresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;
  const verCpf = veDadosPessoais(session.user.permissoes, session.user.role);
  // Perfil com "Ocultar CPF, RG e documentos" (o Supervisor pronto): sem CPF, sem busca por CPF e sem aviso de documento
  const semDadosPessoais = ocultaDadosPessoais(session.user.permissoes, session.user.role);
  const f = { ...lerFiltrosColaboradores(await searchParams), semDadosPessoais };
  if (semDadosPessoais && f.aviso.startsWith("doc_")) f.aviso = "";
  const { inicioHoje, limite } = datasAvisoColaborador();

  // ── Indicadores (chips): no escopo da pesquisa e de função/cargo/equipe, sem o próprio status/aviso ──
  const semAcento = f.q ? await BUSCA_SEM_ACENTO.colaboradores(empresaId, f.q) : [];
  const escopo = montarWhereColaboradores(empresaId, f, { status: true, aviso: true }, [], semAcento);
  const ativosW = { AND: [escopo, { ativo: true }] };
  const contar = (extra: object | null) => prisma.tecnico.count({ where: { AND: [ativosW, extra ?? {}] } });

  // 1ª rodada: tudo o que não depende de outra consulta, de uma vez
  // (aviso obrigatório sem notificação, opções dos filtros e os chips)
  const [semNotif, cargos, equipes, ativos, inativos, demitidos, semEquipe, ausentes, docVencido, docVencendo] = await Promise.all([
    colaboradoresSemNotificacao(empresaId),
    prisma.cargo.findMany({ where: { empresaId, ...ativoOuEscolhido(f.cargo) }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.equipe.findMany({ where: { empresaId, OR: [{ status: "ATIVA" }, { id: f.equipe }] }, select: { id: true, nome: true, status: true }, orderBy: { nome: "asc" } }),
    prisma.tecnico.count({ where: ativosW }),
    prisma.tecnico.count({ where: { AND: [escopo, WHERE_STATUS_COLABORADOR.inativo] } }),
    prisma.tecnico.count({ where: { AND: [escopo, WHERE_STATUS_COLABORADOR.demitido] } }),
    contar(WHERE_SEM_EQUIPE),
    contar(whereAvisoColaborador("ausente")),
    semDadosPessoais ? 0 : contar(whereAvisoColaborador("doc_vencido")),
    semDadosPessoais ? 0 : contar(whereAvisoColaborador("doc_vencendo")),
  ]);
  const diasSemNotif = new Map(semNotif.map((x) => [x.tecnicoId, x.dias]));
  const idsSemNotif = semNotif.map((x) => x.tecnicoId);
  const where = montarWhereColaboradores(empresaId, f, {}, idsSemNotif, semAcento);

  // ── 2ª rodada: a página atual (paginação no servidor; o avatar em base64 NÃO vem aqui) ──
  const [linhas, total, semNotificacoes] = await Promise.all([
    prisma.tecnico.findMany({ where, select: selectLinha, orderBy: montarOrderByColaboradores(f), skip: (f.pagina - 1) * f.porPagina, take: f.porPagina }),
    prisma.tecnico.count({ where }),
    contar(whereAvisoColaborador("sem_notificacoes", new Date(), idsSemNotif)),
  ]);
  const ids = linhas.map((l) => l.id);
  const verLocalizacao = pode(session.user.permissoes, "equipes", "gerenciar", session.user.role);
  const [vagas, confirmados, localizacao, fotos, docs] = await Promise.all([
    vagasDeTecnico(empresaId),
    verLocalizacao ? emailsConfirmados(empresaId, linhas.map((l) => l.email)) : Promise.resolve(new Set<string>()),
    verLocalizacao ? localizacaoDosColaboradores(empresaId, ids) : Promise.resolve(undefined),
    fotosDosColaboradores(ids),
    ids.length && !semDadosPessoais
      ? prisma.colaboradorDocumento.findMany({
          where: { colaboradorId: { in: ids }, excluidoEm: null, dataVencimento: { not: null, lt: limite } },
          select: { colaboradorId: true, nome: true, dataVencimento: true }, orderBy: { dataVencimento: "asc" },
        })
      : Promise.resolve([]),
  ]);
  const docProximo = new Map<string, { nome: string; data: Date }>();
  for (const d of docs) if (!docProximo.has(d.colaboradorId)) docProximo.set(d.colaboradorId, { nome: d.nome, data: d.dataVencimento! });

  const itens: ColaboradorLinha[] = linhas.map((c) => {
    const doc = docProximo.get(c.id);
    return {
      id: c.id,
      nome: c.nome,
      funcao: c.tipo,
      funcaoLabel: LABELS_FUNCAO[c.tipo] ?? c.tipo,
      cargo: c.cargo?.nome ?? null,
      telefone: c.telefone,
      email: c.email,
      emailConfirmado: !!c.email && confirmados.has(c.email.trim().toLowerCase()),
      ativo: c.ativo,
      status: c.ativo ? c.statusColaborador : c.dataDemissao ? "DEMITIDO" : "INATIVO",
      demitidoEm: c.dataDemissao ? c.dataDemissao.toISOString() : null,
      // Colunas opcionais do Field (Colunas › CPF, Admissão, Demissão). O CPF só sai para quem gerencia a equipe,
      // a mesma regra da ficha (a linha dos outros vem sem ele)
      cpf: verCpf ? c.cpf || null : null,
      // O endereço é dado pessoal: só para quem vê o CPF
      endereco: verCpf ? [[c.endereco, c.numero].filter(Boolean).join(", "), c.bairro, [c.cidade, c.estado].filter(Boolean).join("/")].filter(Boolean).join(" · ") || null : null,
      admitidoEm: c.dataAdmissao ? c.dataAdmissao.toISOString() : null,
      especialidades: c.especialidades,
      // Foto servida sob demanda: a da ficha ou a de perfil do login (lib/colaborador/foto-server)
      foto: fotos.get(c.id) ?? null,
      // Equipes que lidera (primeiro) + equipes em que é membro
      equipes: [...new Map([...c.equipesLideradas, ...c.equipesMembro].map((e) => [e.id, { id: e.id, nome: e.nome, cor: e.cor }])).values()],
      lider: c.equipesLideradas.length > 0,
      semEquipe: c.ativo && c.equipesMembro.length === 0 && c.equipesLideradas.length === 0,
      atividades: c._count.atividadesOs,
      documento: doc ? { nome: doc.nome, data: doc.data.toISOString(), vencido: doc.data < inicioHoje } : null,
      ...(localizacao && { localizacao: localizacao.get(c.id) ?? null }),
      semNotificacaoDias: diasSemNotif.get(c.id) ?? null,
    };
  });

  return (
    <SelecaoMassaProvider entidade="colaboradores" idsPagina={itens.map((i) => i.id)} total={total}>
    <ColaboradoresListaClient
      itens={itens}
      total={total}
      filtros={f}
      vagas={vagas}
      podeVerPlano={session.user.role === "ADMIN"}
      opcoes={{
        funcoes: Object.entries(LABELS_FUNCAO).map(([value, label]) => ({ value, label })),
        cargos: cargos.map((c) => opcaoDoFiltro(c.id, c.nome, c.ativo)),
        equipes: equipes.map((e) => opcaoDoFiltro(e.id, e.nome, e.status === "ATIVA")),
      }}
      resumo={{ ativos, inativos, demitidos, semEquipe, ausentes, docVencido, docVencendo, semNotificacoes }}
    />
    <BarraAcoesMassa />
    </SelecaoMassaProvider>
  );
}

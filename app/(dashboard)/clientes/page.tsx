import { BUSCA_SEM_ACENTO, ignorarAcento } from "@/lib/busca-sem-acento";
import { fraseVazia } from "@/lib/listagem/frase-vazia";
import { SelecaoMassaProvider, CheckboxLinha, CheckboxPagina } from "@/components/acoes-massa/selecao";
import { BarraMassaClientes } from "@/components/clientes/barra-massa-clientes";
import { temAcaoMassa, type AcaoItem } from "@/lib/acoes-massa/acoes";
import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { whereClientes, whereFornecedoresAvulsos } from "@/lib/listas/filtros";
import { formatarCpfCnpj, formatarData, formatarTelefone, cn, LABELS_SEGMENTO } from "@/lib/utils";
import { calcularStatusFinanceiroEmLote, COR_STATUS_FINANCEIRO_CALC } from "@/lib/status-financeiro";
import { Prisma } from "@prisma/client";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { filtroOrdens, ordemSemVolumeDosOutros } from "@/lib/escopo/proprios";
import { CircleAlert, FileCheck, Phone, MessageCircle } from "lucide-react";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { TopoListaClientes } from "@/components/clientes/topo-lista-clientes";
import { marcadoresDoFiltro } from "@/lib/clientes/marcadores-server";
import { MarcadoresNaLista } from "@/components/listagem/marcadores-lista";
import { visitasDosClientes } from "@/lib/clientes/visitas-server";
import { ehOrdemDeVisita, ordenarPorAvaliacao, ordenarPorVisita, SEM_VISITAS } from "@/lib/clientes/visitas";
import { ordenarPorNomeExibido } from "@/lib/clientes/nome-exibido";

import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { ClienteAcoes } from "@/components/clientes/cliente-acoes";
import { abaPerfil, abasVisiveis, NAVEGACAO_CLIENTES, abaTemFornecedoresAvulsos, chaveDoAvulso, hrefFornecedorAvulso, hrefNovoCadastro, perfisDoCliente, situacaoDaLista, textoDoTipo, perfisDoFornecedor, podePerfilFornecedor, podeVerClientes, podeVerFornecedores, whereClientesDaAba, type AbaPerfil, type Perfis } from "@/lib/clientes/perfis";
import { PerfisEmLote } from "@/components/clientes/etiquetas-perfil";
import { redirect } from "next/navigation";
import { AcoesComBotao } from "@/components/ui/menu-acoes";
import { CopiarDocumento } from "@/components/clientes/copiar-documento";
import { ehColunaDaOrdemUnica, ordenarPorColuna, telefoneDaLista, type TelefoneDaLista } from "@/lib/clientes/lista";
import { lugaresDosClientes } from "@/lib/clientes/lugares-server";
import { hrefOsDoCliente } from "@/lib/navegacao/links-os";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { ORDEM_CLIENTES, ORDEM_PADRAO_CLIENTES } from "@/lib/listas/ordenacao";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { PLANILHA } from "@/lib/planilha";
import { satisfacaoDosClientes } from "@/lib/clientes/satisfacao-server";
import { SatisfacaoCelula } from "@/components/clientes/satisfacao-cliente";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Clientes e fornecedores" };

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { busca = "", status = "", segmento = "", inativos = "", inadimplentes = "", etiqueta = "", marcadorId = "", perfil = "", relatorio = "", pendencia = "" } = sp;
  const { cidade = "", uf = "", pais = "", pessoa = "", ie = "", im = "", codigo = "", cadastroDe = "", cadastroAte = "" } = sp;
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(session.user.permissoes, m, a, session.user.role);
  const podeCriar = p("clientes", "criar");
  // Tela única (22/12): Clientes e fornecedores. Cada um vê só o lado que já via (o servidor decide aqui, não a tela)
  const ve = { clientes: podeVerClientes(p), fornecedores: podeVerFornecedores(p) };
  if (!ve.clientes && !ve.fornecedores) redirect("/sem-permissao");
  const aba = abaPerfil(perfil, ve);
  const podeFornecedor = podePerfilFornecedor(p);
  const massa = temAcaoMassa(session.user.permissoes, session.user.role, "clientes");
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  // COM-1.1: com "Ver só os próprios" em OS, ordenar pela contagem de OS revelaria o volume dos outros: vale o padrão
  const ordem = ordemSemVolumeDosOutros(session.user, lerOrdem(sp, ORDEM_CLIENTES));
  const orderBy = ordemPrisma(ordem, ORDEM_CLIENTES, ORDEM_PADRAO_CLIENTES) as Prisma.ClienteOrderByWithRelationInput[];

  // "Só inadimplentes" (e o status financeiro dos links antigos) filtra no banco: a lista não lê todos os clientes
  // para calcular um por um. A situação (?inativos=) é a parte da faixa: Ativo (o padrão), Inativo ou Todos.
  // "clinica" também acha "Clínica" (lib/busca-sem-acento)
  const semAcento = busca ? await BUSCA_SEM_ACENTO.clientes(empresaId, busca) : [];
  const filtroSp = { busca, status, segmento, inativos, inadimplentes, etiqueta, marcadorId, perfil, cidade, uf, pais, pessoa, ie, im, codigo, cadastroDe, cadastroAte, relatorio, pendencia };
  const comFiltro = Object.entries(filtroSp).some(([k, v]) => k !== "perfil" && v);
  const { where } = whereClientes(empresaId, filtroSp, semAcento, ve, filtroOrdens(session.user));
  // A mesma busca e situação, sem a aba: a contagem de cada aba
  const { where: whereSemAba } = whereClientes(empresaId, { ...filtroSp, perfil: "todos" }, semAcento, { clientes: true, fornecedores: true }, filtroOrdens(session.user));
  // Quem existe só como fornecedor (sem cliente ligado) entra nas abas Todos e Fornecedores. Os filtros que só
  // existem no cliente (segmento e situação financeira) deixam esses de fora.
  const whereAvulsos = ve.fornecedores ? await ignorarAcento("Fornecedor", empresaId, whereFornecedoresAvulsos(empresaId, filtroSp)) : null;
  // A faixa Ativo, Inativo e Todos: a aba e os filtros de agora, nas duas situações
  const { where: whereSituacoes } = whereClientes(empresaId, { ...filtroSp, inativos: "todos" }, semAcento, ve, filtroOrdens(session.user));
  const avulsosSituacoes = ve.fornecedores && abaTemFornecedoresAvulsos(aba, ve) ? await ignorarAcento("Fornecedor", empresaId, whereFornecedoresAvulsos(empresaId, { ...filtroSp, inativos: "todos" })) : null;

  const incluir = {
    // COM-1.1: com "Ver só os próprios", a contagem de OS é só a das OS da pessoa (nada que revele o volume dos outros)
    // CLI-09: a contagem de locais é só a dos ativos (a mesma que a ficha mostra)
    _count: { select: { unidades: { where: { ativo: true } }, ordensServico: { where: filtroOrdens(session.user) }, contratos: { where: { status: "ATIVO" } } } },
    // O contato principal (ou o primeiro ativo): o telefone da coluna "Telefone"
    contatosCliente: { where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }], take: 1, select: { nome: true, telefone: true, whatsapp: true } },
    // Frente F, item 5: o perfil Fornecedor (o fornecedor ligado) para o selo da linha
    fornecedor: { select: { id: true, perfilFornecedor: true } },
    marcadores: { select: { marcador: { select: { nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } },
  } satisfies Prisma.ClienteInclude;

  // Abertura em duas ondas (docs/performance-abertura-telas.md): 1ª as contagens e os marcadores; depois os nomes
  // (para ordenar) e, por fim, numa onda só, o que depende só das linhas da página.
  const contarClientes = (recorte: Record<string, unknown>) => prisma.cliente.count({ where: { AND: [whereSemAba, recorte] } });
  const [nClientes, nFornecedoresLigados, nTodosClientes, nAvulsos, marcadores, porSituacao, avulsosPorSituacao, lugares] = await Promise.all([
    ve.clientes ? contarClientes(whereClientesDaAba("clientes", ve)) : 0,
    ve.fornecedores ? contarClientes(whereClientesDaAba("fornecedores", ve)) : 0,
    contarClientes(whereClientesDaAba("todos", ve)),
    whereAvulsos ? prisma.fornecedor.count({ where: whereAvulsos }) : 0,
    marcadoresDoFiltro(empresaId),
    prisma.cliente.groupBy({ by: ["ativo"], where: whereSituacoes, _count: { _all: true } }),
    avulsosSituacoes ? prisma.fornecedor.groupBy({ by: ["ativo"], where: avulsosSituacoes, _count: { _all: true } }) : [],
    lugaresDosClientes(empresaId, whereClientesDaAba("todos", ve)),
  ]);
  const contagem: Record<AbaPerfil, number> = { clientes: nClientes, fornecedores: nFornecedoresLigados + nAvulsos, todos: nTodosClientes + nAvulsos };
  const abas = abasVisiveis(ve).map((id) => ({ id, n: contagem[id] }));
  const naSituacao = (ativo: boolean) => [...porSituacao, ...avulsosPorSituacao].reduce((s, g) => s + (g.ativo === ativo ? g._count._all : 0), 0);
  const situacoes = { ativo: naSituacao(true), inativo: naSituacao(false) };
  const comAvulsos = abaTemFornecedoresAvulsos(aba, ve) && nAvulsos > 0;
  const totalClientes = aba === "clientes" ? nClientes : aba === "fornecedores" ? nFornecedoresLigados : nTodosClientes;
  const total = totalClientes + (comAvulsos ? nAvulsos : 0);
  const pagina = paginaValida(paginaPedida, porPagina, total);
  // Primeira visita, Última visita e Total de visitas (como no Field): atividades concluídas das OS do cliente. Para
  // ordenar por elas, conta de todos os clientes do filtro e corta a página depois; senão, só da página.
  // VO-04: a coluna "Nome" mostra o fantasia; a ordem por nome (e o padrão) é pelo nome exibido, feita aqui pelo mesmo
  // caminho (ler id e nomes de todos do filtro, ordenar, cortar a página). O banco só ordenaria pela razão social.
  // Tela única: quem é só fornecedor entra na mesma ordem por nome, documento, e-mail, telefone e situação (o telefone é
  // o que aparece na linha); nas ordens que só existem no cliente, depois dos clientes.
  let clientes: Awaited<ReturnType<typeof prisma.cliente.findMany<{ where: typeof where; include: typeof incluir; omit: typeof SEM_LOGO }>>> = [];
  let avulsos: Avulso[] = [];
  let ordemPagina: { tipo: "cliente" | "fornecedor"; id: string }[] = [];
  let visitasDeTodos: Awaited<ReturnType<typeof visitasDosClientes>> | undefined;
  const colunaUnica = ehColunaDaOrdemUnica(ordem.campo) ? ordem.campo : null;
  const porNome = !ordem.campo || ordem.campo === "nome";
  // Primeira visita, Última visita, Total de visitas e Média de avaliação: contadas de todos do filtro antes de cortar a página
  const porAvaliacao = ordem.campo === "satisfacao";
  const calculada = ehOrdemDeVisita(ordem.campo) || porAvaliacao;
  const selAvulso = { id: true, nome: true, documento: true, telefone: true, email: true, ativo: true, perfilFornecedor: true, marcadores: { select: { marcador: { select: { nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } } } as const;
  /** Corta a página da fila já ordenada e lê só as linhas dela */
  const carregarPagina = async (fila: readonly { tipo: "cliente" | "fornecedor"; id: string }[]) => {
    const { skip, take } = janela(pagina, porPagina);
    ordemPagina = fila.slice(skip, skip + take);
    const idsC = ordemPagina.filter((x) => x.tipo === "cliente").map((x) => x.id);
    const idsF = ordemPagina.filter((x) => x.tipo === "fornecedor").map((x) => x.id);
    [clientes, avulsos] = await Promise.all([
      idsC.length ? prisma.cliente.findMany({ where: { ...where, id: { in: idsC } }, include: incluir, omit: SEM_LOGO }) : [],
      idsF.length ? prisma.fornecedor.findMany({ where: { AND: [whereAvulsos ?? {}, { empresaId, id: { in: idsF } }] }, select: selAvulso }) : [],
    ]);
  };
  if (total && colunaUnica && (comAvulsos || colunaUnica === "telefone")) {
    const [todos, todosAvulsos] = await Promise.all([
      totalClientes ? prisma.cliente.findMany({ where, select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, email: true, telefone: true, celular: true, ativo: true, contatosCliente: incluir.contatosCliente } }) : [],
      comAvulsos && whereAvulsos ? prisma.fornecedor.findMany({ where: whereAvulsos, select: selAvulso }) : [],
    ]);
    const linhas = ordenarPorNomeExibido([
      ...todos.map((c) => ({ tipo: "cliente" as const, id: c.id, nome: c.nome, nomeFantasia: c.nomeFantasia, documento: c.cpfCnpj, email: c.email, telefone: telefoneDaLista(c.contatosCliente[0], c)?.texto, ativo: c.ativo })),
      ...todosAvulsos.map((f) => ({ tipo: "fornecedor" as const, id: f.id, nome: f.nome, nomeFantasia: null, documento: f.documento, email: f.email, telefone: f.telefone, ativo: f.ativo })),
    ], "asc");
    await carregarPagina(ordenarPorColuna(linhas, colunaUnica, ordem.dir));
  } else if (total && (porNome || calculada || comAvulsos)) {
    const [todos, todosAvulsos] = await Promise.all([
      totalClientes ? prisma.cliente.findMany({ where, select: { id: true, nome: true, nomeFantasia: true }, ...(porNome || calculada ? {} : { orderBy }) }) : [],
      comAvulsos && whereAvulsos ? prisma.fornecedor.findMany({ where: whereAvulsos, select: { id: true, nome: true } }) : [],
    ]);
    const dir = ordem.campo === "nome" ? ordem.dir : "asc";
    let ids = porNome || calculada ? ordenarPorNomeExibido(todos, dir).map((c) => c.id) : todos.map((c) => c.id);
    if (ehOrdemDeVisita(ordem.campo)) {
      visitasDeTodos = await visitasDosClientes(empresaId, ids, session.user);
      ids = ordenarPorVisita(ids, visitasDeTodos, ordem.campo, ordem.dir);
    } else if (porAvaliacao) {
      ids = ordenarPorAvaliacao(ids, await satisfacaoDosClientes(empresaId, ids, session.user), ordem.dir);
    }
    let fila: { tipo: "cliente" | "fornecedor"; id: string }[] = ids.map((id) => ({ tipo: "cliente" as const, id }));
    if (todosAvulsos.length) {
      const nomes = new Map([...todos.map((c) => [`c:${c.id}`, c] as const), ...todosAvulsos.map((f) => [`f:${f.id}`, { id: f.id, nome: f.nome, nomeFantasia: null }] as const)]);
      const avulsosFila = todosAvulsos.map((f) => ({ tipo: "fornecedor" as const, id: f.id }));
      fila = porNome
        ? ordenarPorNomeExibido([...fila, ...avulsosFila].map((x) => ({ ...nomes.get(`${x.tipo === "cliente" ? "c" : "f"}:${x.id}`)!, id: `${x.tipo === "cliente" ? "c" : "f"}:${x.id}` })), dir)
          .map((x) => ({ tipo: x.id.startsWith("c:") ? "cliente" as const : "fornecedor" as const, id: x.id.slice(2) }))
        : [...fila, ...ordenarPorNomeExibido(todosAvulsos.map((f) => ({ ...f, nomeFantasia: null })), "asc").map((f) => ({ tipo: "fornecedor" as const, id: f.id }))];
    }
    await carregarPagina(fila);
  } else {
    clientes = total ? await prisma.cliente.findMany({ where, include: incluir, omit: SEM_LOGO, orderBy, ...janela(pagina, porPagina) }) : [];
    ordemPagina = clientes.map((c) => ({ tipo: "cliente" as const, id: c.id }));
  }
  const clientePorId = new Map(clientes.map((c) => [c.id, c]));
  const avulsoPorId = new Map(avulsos.map((f) => [f.id, f]));
  type Linha = { tipo: "cliente"; c: (typeof clientes)[number]; perfis: Perfis } | { tipo: "fornecedor"; f: (typeof avulsos)[number]; perfis: Perfis };
  const linhasLista: Linha[] = ordemPagina.flatMap((x): Linha[] => {
    if (x.tipo === "cliente") { const c = clientePorId.get(x.id); return c ? [{ tipo: "cliente", c, perfis: perfisDoCliente(c) }] : []; }
    const f = avulsoPorId.get(x.id); return f ? [{ tipo: "fornecedor", f, perfis: perfisDoFornecedor(f) }] : [];
  });
  // A seleção em massa: o id do cliente; quem é só fornecedor vai como "f:<id>" (só a troca de etiqueta o usa)
  const chaveSel = (l: Linha) => (l.tipo === "cliente" ? l.c.id : chaveDoAvulso(l.f.id));
  const idsDaPagina = clientes.map((c) => c.id);
  const [visitas, statusFinanceiroMap, satisfacao, comLogo] = await Promise.all([
    visitasDeTodos ?? visitasDosClientes(empresaId, idsDaPagina, session.user),
    // O status financeiro vira só o aviso de inadimplente ao lado do nome (calculado só para a página)
    calcularStatusFinanceiroEmLote(empresaId, idsDaPagina),
    // Satisfação = média das notas do aceite das OS de cada cliente (lib/clientes/satisfacao), só da página
    // PJ4.2 (decisão 14): com "Ver só os próprios" em OS, só as OS da pessoa
    satisfacaoDosClientes(empresaId, idsDaPagina, session.user),
    // A logo ao lado do nome, como no Field: aqui só quem tem; a imagem vem por /api/clientes/[id]/logo
    prisma.cliente.findMany({ where: { empresaId, id: { in: idsDaPagina }, logo: { startsWith: "data:image/" }, NOT: { logo: { startsWith: "data:image/heic" } } }, select: { id: true } }),
  ]);
  const temLogo = new Set(comLogo.map((c) => c.id));
  const logoDe = (c: { id: string; atualizadoEm: Date }) => (temLogo.has(c.id) ? `/api/clientes/${c.id}/logo?v=${c.atualizadoEm.getTime()}` : null);
  const podeEtiqueta = { cliente: p("clientes", "editar"), clienteCriar: podeCriar, fornecedor: podeFornecedor };
  // Na lista de ativos a barra não oferece Reativar; na de inativos, não oferece Inativar
  const situacao = situacaoDaLista(inativos);
  const foraDaBarra: AcaoItem[] = situacao === "ativo" ? ["reativar"] : situacao === "inativo" ? ["inativar"] : [];
  const visitasDe = (id: string) => visitas.get(id) ?? SEM_VISITAS;
  const inadimplente = (id: string) => statusFinanceiroMap[id] === "INADIMPLENTE";
  // No cartão, o tipo só aparece quando a aba aberta não o diz: em Todos, e em quem é cliente e fornecedor
  const tipoNoCartao = (perfis: Perfis) => (aba === "todos" || (perfis.cliente && perfis.fornecedor) ? textoDoTipo(perfis) : null);
  const telefones = new Map(clientes.map((c) => [c.id, telefoneDaLista(c.contatosCliente[0], c)]));


  // Lista vazia: o cabeçalho da tabela continua, com o aviso no lugar das linhas, como no Conta Azul (no celular, só o aviso)
  // CLI-10: sem cadastro nenhum (nem busca, nem filtro), o próximo passo fica ali mesmo
  const vazia = comFiltro
    ? <SemResultado busca={busca} />
    : (
      <PrimeiraVez frase={fraseVazia(aba === "fornecedores" ? "fornecedor" : aba === "clientes" ? "cliente" : "cliente ou fornecedor", { inativos: situacoes.inativo })}
        acao={(podeCriar || podeFornecedor) && (
          <span className="flex flex-wrap items-center justify-center gap-2">
            <AcaoVazio rotulo="Novo cadastro" href={hrefNovoCadastro(aba)} data-vazio-novo-cliente />
            {/* Quem vem da planilha começa por aqui, sem procurar o menu Importar */}
            {podeCriar && aba !== "fornecedores" && <ImportarPlanilha entidade="clientes" rotulo="Importar planilha" atualizarAoFechar />}
          </span>
        )} />
    );

  return (
    <SelecaoMassaProvider entidade="clientes" idsPagina={linhasLista.map(chaveSel)} total={total}>
    <ListaUrl chave="clientes" paramBusca="busca" qAtual={busca} rota="/clientes" navegacao={NAVEGACAO_CLIENTES}>
    <div className="space-y-3">
      <TopoListaClientes podeCriar={podeCriar} marcadores={marcadores} total={total} aba={aba} abas={abas} podeNovoCadastro={podeCriar || podeFornecedor} podeMapa={ve.clientes} situacoes={situacoes} lugares={lugares}>
      <div className="card overflow-hidden">
        <ConteudoUrl>
        {/* Celular: um cartão por cliente */}
        <LugarBarraCartoes tela="clientes" className="md:hidden" />
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {linhasLista.map((l) => {
            if (l.tipo === "fornecedor") return <CartaoFornecedor key={`f:${l.f.id}`} f={l.f} tipo={tipoNoCartao(l.perfis)} massa={massa} />;
            const c = l.c;
            const fone = telefones.get(c.id);
            return (
              <li key={c.id} data-cartao={c.id} className={cn("flex items-start gap-3 px-4 py-3", !c.ativo && "opacity-60")}>
                {massa && <span className="pt-0.5"><CheckboxLinha id={c.id} rotulo={nomeExibido(c)} /></span>}
                <AvatarCliente nome={nomeExibido(c)} logoUrl={logoDe(c)} size={32} />
                <div className="min-w-0 flex-1">
                  <Link prefetch={false} href={`/clientes/${c.id}`} className="font-semibold text-ink hover:text-primary-600 block truncate" title={nomeExibido(c)}>{nomeExibido(c)}</Link>
                  <DadosDoCartao itens={[tipoNoCartao(l.perfis), formatarCpfCnpj(c.cpfCnpj), c.segmento ? LABELS_SEGMENTO[c.segmento] ?? c.segmento : null]} />
                  {/* O telefone, os locais e as OS na mesma linha: cabem mais clientes na tela, com o toque de 44 px. Com
                      documento em cima, a linha passa por baixo dos três pontos e usa a largura toda */}
                  <div className={cn("-mb-2.5 flex flex-wrap items-center gap-x-3 text-xs min-h-[30px]", c.cpfCnpj?.trim() && "-mr-14")} data-linha-contato>
                    {fone && <LinkTelefone fone={fone} />}
                    {inadimplente(c.id) && <SeloInadimplente />}
                    <span className="text-ink-subtle">
                      {c._count.unidades} {c._count.unidades === 1 ? "local" : "locais"} · <LinkSePode prefetch={false} href={hrefOsDoCliente(c.id)} className="hover:text-primary-600 hover:underline" data-os-cliente>{c._count.ordensServico} OS</LinkSePode>
                    </span>
                    {!c.ativo && <span className="font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full">Inativo</span>}
                  </div>
                </div>
                <ClienteAcoes id={c.id} nome={nomeExibido(c)} ativo={c.ativo} />
              </li>
            );
          })}
        </ul>
        <TabelaProUrl
          vazia={vazia}
          tela="clientes" padrao="nome" colunasNoCabecalho atributos={{ "data-tabela-clientes": true }}
          barra={massa ? <BarraMassaClientes lugar="tabela" esconder={foraDaBarra} extra={<PerfisEmLote key="perfis" pode={podeEtiqueta} />} /> : undefined}
          colunas={[
            ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
            { id: "nome", titulo: "Nome", ordenar: "nome", obrigatoria: true, minimo: 230, reserva: 250 }, // cabem a logo, o nome, o aviso de inadimplente e o ícone do contrato, com qualquer coluna ligada
            // Tela única (22/12, retorno do Edione: discreto): "Tipo", estreita, texto simples (Cliente, Fornecedor ou
            // Cliente e fornecedor). Marcar ou desmarcar fica no cadastro aberto e, em lote, em Mais ações da seleção
            { id: "perfis", titulo: "Tipo", largura: 150, classe: "truncate" },
            { id: "documento", titulo: "CPF/CNPJ", largura: 178, encolhe: false, ordenar: "documento" },
            { id: "email", titulo: "E-mail", largura: 230, ordenar: "email", classe: "truncate" },
            { id: "telefone", titulo: "Telefone", largura: 156, encolhe: false, ordenar: "telefone" },
            { id: "situacao", titulo: "Situação", largura: 104, ordenar: "situacao" },
            // Do Field e só do Frivo, em "Colunas" (23/12: no padrão ficam as colunas do Conta Azul): as visitas
            // (atividades concluídas), a média de avaliação (as notas do aceite das OS), segmento, locais e OS
            { id: "primeiraVisita", titulo: "Primeira visita", largura: 132, ordenar: "primeiraVisita", oculta: true },
            { id: "ultimaVisita", titulo: "Última visita", largura: 124, ordenar: "ultimaVisita", oculta: true },
            { id: "visitas", titulo: "Total de visitas", largura: 132, alinhar: "centro", ordenar: "visitas", oculta: true },
            { id: "satisfacao", titulo: "Média de avaliação", largura: 150, ordenar: "satisfacao", oculta: true },
            { id: "segmento", titulo: "Segmento", largura: 140, ordenar: "segmento", classe: "truncate", oculta: true },
            // O id de antes (etiquetas): quem já ligou a coluna continua com ela
            { id: "etiquetas", titulo: "Marcadores", largura: 200, oculta: true },
            { id: "unidades", titulo: "Locais", largura: 96, alinhar: "centro", ordenar: "unidades", oculta: true },
            { id: "os", titulo: "OS", largura: 60, alinhar: "centro", ordenar: "os", oculta: true },
            { id: "acoes", titulo: "Ações", fixa: true, semTitulo: true, largura: 96, alinhar: "direita", classe: "py-0.5" },
          ]}
          linhas={linhasLista.map((l) => {
            if (l.tipo === "fornecedor") return linhaFornecedor(l.f, l.perfis, massa);
            const c = l.c;
            const nome = nomeExibido(c);
            const fone = telefones.get(c.id);
            return {
              id: c.id, atributos: { "data-cliente": c.id }, classe: c.ativo ? undefined : "opacity-60", href: `/clientes/${c.id}`, // a ficha em consulta; "Editar" é ação dela (e o lápis da linha)
              // A razão social (quando há fantasia) aparece inteira ao passar o mouse
              titulos: { nome: c.nomeFantasia ? `${c.nomeFantasia} · ${c.nome}` : c.nome, segmento: c.segmento ? (LABELS_SEGMENTO[c.segmento] ?? c.segmento) : undefined },
              celulas: {
                sel: massa ? <CheckboxLinha id={c.id} rotulo={nome} /> : null,
                nome: (
                  <span className={CELULA_NOME}>
                    <AvatarCliente nome={nome} logoUrl={logoDe(c)} size={24} />
                    <Link prefetch={false} href={`/clientes/${c.id}`} className={cn(PLANILHA.nome, "truncate min-w-[6rem] hover:text-primary-600")}>{nome}</Link>
                    {inadimplente(c.id) && <SeloInadimplente curto />}
                    {/* Tela única: o contrato só como ícone (a coluna Tipo tomou o espaço do selo) */}
                    {c._count.contratos > 0 && (
                      <span className="inline-flex items-center justify-center shrink-0 w-5 h-5 rounded-full bg-ok-claro text-ok-texto" title="Tem contrato ativo" data-selo-contrato>
                        <FileCheck className="w-3 h-3" aria-hidden /><span className="sr-only">Tem contrato ativo</span>
                      </span>
                    )}
                  </span>
                ),
                perfis: <span className={PLANILHA.apagado} data-tipo-cadastro>{textoDoTipo(l.perfis)}</span>,
                documento: c.cpfCnpj?.trim() ? <CopiarDocumento documento={c.cpfCnpj} className={cn(PLANILHA.apagado, "inline-flex items-center gap-1 min-w-0")} /> : VAZIO,
                email: <EmailDaLinha email={c.email} />,
                telefone: fone ? <LinkTelefone fone={fone} /> : VAZIO,
                situacao: <Situacao ativo={c.ativo} />,
                primeiraVisita: <DiaDaVisita dia={visitasDe(c.id).primeira} />,
                ultimaVisita: <DiaDaVisita dia={visitasDe(c.id).ultima} />,
                visitas: <span className={cn(PLANILHA.apagado, "tabular-nums")} data-total-visitas={visitasDe(c.id).total}>{visitasDe(c.id).total}</span>,
                segmento: c.segmento ? <span className={PLANILHA.apagado}>{LABELS_SEGMENTO[c.segmento] ?? c.segmento}</span> : <span className="text-ink-subtle">—</span>,
                etiquetas: <MarcadoresNaLista marcadores={c.marcadores.map((v) => v.marcador)} />,
                satisfacao: <SatisfacaoCelula resumo={satisfacao.get(c.id)} />,
                unidades: <span className={cn(PLANILHA.apagado, "tabular-nums")}>{c._count.unidades}</span>,
                // O número abre as OS do cliente (a lista de OS já filtrada)
                os: <LinkSePode prefetch={false} href={hrefOsDoCliente(c.id)} className={cn(PLANILHA.apagado, "tabular-nums hover:text-primary-600 hover:underline")} title={`Ver as OS de ${nome}`} data-os-cliente>{c._count.ordensServico}</LinkSePode>,
                acoes: <AcoesComBotao><ClienteAcoes id={c.id} nome={nome} ativo={c.ativo} /></AcoesComBotao>,
              },
            };
          })}
        />
        {linhasLista.length === 0 && <div className="md:hidden">{vazia}</div>}
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border">
          <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="cadastros" estilo="field" padrao={TAMANHO_OPERACIONAL} />
        </div>
      </div>
      </TopoListaClientes>
    </div>
    </ListaUrl>
    <BarraMassaClientes lugar="celular" esconder={foraDaBarra} extra={<PerfisEmLote key="perfis" pode={podeEtiqueta} />} />
    </SelecaoMassaProvider>
  );
}

/** O dia da visita (dd/mm/aaaa); sem visita, "-" como no Field */
function DiaDaVisita({ dia }: { dia: Date | null }) {
  return dia ? <span className={cn(PLANILHA.apagado, "tabular-nums")}>{formatarData(dia)}</span> : <span className="text-ink-subtle">-</span>;
}

type Avulso = { id: string; nome: string; documento: string | null; telefone: string | null; email: string | null; ativo: boolean; perfilFornecedor: boolean; marcadores: { marcador: { nome: string; cor: string } }[] };
const VAZIO = <span className="text-ink-subtle">-</span>;

/** Tela única: a linha de quem existe só como fornecedor (abre no mesmo formulário; sem visitas, OS nem locais) */
function linhaFornecedor(f: Avulso, perfis: Perfis, massa: boolean) {
  const href = hrefFornecedorAvulso(f.id);
  return {
    id: `f:${f.id}`, atributos: { "data-fornecedor-avulso": f.id }, classe: f.ativo ? undefined : "opacity-60", href,
    titulos: { nome: f.nome },
    celulas: {
      sel: massa ? <CheckboxLinha id={`f:${f.id}`} rotulo={f.nome} /> : null,
      nome: (
        <span className={CELULA_NOME}>
          <AvatarCliente nome={f.nome} size={24} />
          <Link prefetch={false} href={href} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{f.nome}</Link>
        </span>
      ),
      perfis: <span className={PLANILHA.apagado} data-tipo-cadastro>{textoDoTipo(perfis)}</span>,
      documento: f.documento ? <CopiarDocumento documento={f.documento} className={cn(PLANILHA.apagado, "inline-flex items-center gap-1 min-w-0")} /> : VAZIO,
      email: <EmailDaLinha email={f.email} />,
      situacao: <Situacao ativo={f.ativo} />,
      telefone: f.telefone ? <span className={cn(PLANILHA.apagado, "tabular-nums whitespace-nowrap")}>{formatarTelefone(f.telefone)}</span> : VAZIO,
      primeiraVisita: VAZIO, ultimaVisita: VAZIO, visitas: VAZIO, segmento: VAZIO, etiquetas: f.marcadores.length ? <MarcadoresNaLista marcadores={f.marcadores.map((v) => v.marcador)} /> : VAZIO, satisfacao: VAZIO, unidades: VAZIO, os: VAZIO,
      acoes: <AcoesComBotao><ClienteAcoes id={f.id} nome={f.nome} ativo={f.ativo} avulso /></AcoesComBotao>,
    },
  };
}

/** A linha de baixo do nome, no cartão do celular: o tipo (quando a aba não diz), o documento e o segmento */
function DadosDoCartao({ itens: [tipo, ...resto] }: { itens: (string | null | undefined)[] }) {
  const outros = resto.filter(Boolean).join(" · ");
  if (!tipo && !outros) return null;
  return <p className="text-xs text-ink-muted truncate">{tipo && <span data-tipo-cadastro>{tipo}</span>}{tipo && outros ? " · " : ""}{outros}</p>;
}

function CartaoFornecedor({ f, tipo, massa }: { f: Avulso; tipo: string | null; massa: boolean }) {
  const href = hrefFornecedorAvulso(f.id);
  return (
    <li data-cartao={`f:${f.id}`} data-fornecedor-avulso={f.id} className={cn("flex items-start gap-3 px-4 py-3", !f.ativo && "opacity-60")}>
      {massa && <span className="pt-0.5"><CheckboxLinha id={`f:${f.id}`} rotulo={f.nome} /></span>}
      <AvatarCliente nome={f.nome} size={32} />
      <div className="min-w-0 flex-1">
        <Link prefetch={false} href={href} className="font-semibold text-ink hover:text-primary-600 block truncate" title={f.nome}>{f.nome}</Link>
        <DadosDoCartao itens={[tipo, f.documento ? formatarCpfCnpj(f.documento) : null]} />
        {f.telefone && <p className="mt-0.5 text-xs text-ink-muted tabular-nums">{formatarTelefone(f.telefone)}</p>}
        {!f.ativo && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full">Inativo</span>
          </div>
        )}
      </div>
      <ClienteAcoes id={f.id} nome={f.nome} ativo={f.ativo} avulso />
    </li>
  );
}

const EmailDaLinha = ({ email }: { email: string | null }) => (email ? <span className={PLANILHA.apagado} title={email}>{email}</span> : VAZIO);
const Situacao = ({ ativo }: { ativo: boolean }) => <span className={ativo ? "pill-ok" : "pill-previsto"} data-situacao-cadastro>{ativo ? "Ativo" : "Inativo"}</span>;

/** A logo não vem na leitura da lista (é uma imagem inteira por cliente) */
const SEM_LOGO = { logo: true } satisfies Prisma.ClienteOmit;
/** A célula do nome mede a si mesma: com a coluna estreita, o aviso de inadimplente vira ícone e não corta o nome */
const CELULA_NOME = "flex w-full items-center gap-1.5 min-w-0 [container-type:inline-size]";

/** O status financeiro na lista é só o aviso: aparece quando há parcela vencida em aberto */
function SeloInadimplente({ curto = false }: { curto?: boolean }) {
  return (
    <span className={cn("inline-flex items-center justify-center shrink-0 text-[10px] font-bold rounded-full whitespace-nowrap", COR_STATUS_FINANCEIRO_CALC.INADIMPLENTE,
      curto ? "h-5 min-w-5 [@container(min-width:20rem)]:px-2" : "px-2 py-0.5")} title="Inadimplente: tem parcela vencida em aberto" data-inadimplente>
      {curto && <CircleAlert className="w-3 h-3 [@container(min-width:20rem)]:hidden" aria-hidden />}
      <span className={curto ? "sr-only [@container(min-width:20rem)]:not-sr-only" : undefined}>Inadimplente</span>
    </span>
  );
}

/** O telefone abre o WhatsApp (celular ou WhatsApp do contato) ou a ligação (fixo) */
function LinkTelefone({ fone }: { fone: TelefoneDaLista }) {
  const Icone = fone.whatsapp ? MessageCircle : Phone;
  const acao = fone.whatsapp ? "Abrir o WhatsApp" : "Ligar";
  return (
    <a
      href={fone.href} target={fone.whatsapp ? "_blank" : undefined} rel={fone.whatsapp ? "noopener noreferrer" : undefined}
      // QA-62: no celular, 44 px de altura para o toque (lib/listas/alvo-toque)
      className={cn(ALVO_TOQUE, "justify-start gap-1 text-ink-muted hover:text-primary-600 hover:underline whitespace-nowrap tabular-nums")}
      title={fone.contato ? `${acao} · ${fone.contato}` : acao} data-telefone-cliente={fone.whatsapp ? "whatsapp" : "ligar"}
    >
      <Icone className="w-3.5 h-3.5 shrink-0" aria-hidden /> {fone.texto}
    </a>
  );
}

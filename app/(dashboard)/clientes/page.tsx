import { BUSCA_SEM_ACENTO } from "@/lib/busca-sem-acento";
import { SelecaoMassaProvider, CheckboxLinha, CheckboxPagina } from "@/components/acoes-massa/selecao";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { temAcaoMassa } from "@/lib/acoes-massa/acoes";
import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { whereClientes } from "@/lib/listas/filtros";
import { formatarCpfCnpj, formatarData, cn, LABELS_SEGMENTO } from "@/lib/utils";
import { calcularStatusFinanceiroEmLote, COR_STATUS_FINANCEIRO_CALC } from "@/lib/status-financeiro";
import { Prisma } from "@prisma/client";
import Link from "next/link";
import { filtroOrdens, ordemSemVolumeDosOutros } from "@/lib/escopo/proprios";
import { Plus, FileCheck, Phone, MessageCircle } from "lucide-react";
import { TopoListaClientes } from "@/components/clientes/topo-lista-clientes";
import { etiquetasEmUso } from "@/lib/clientes/etiquetas-server";
import { visitasDosClientes } from "@/lib/clientes/visitas-server";
import { ehOrdemDeVisita, ordenarPorVisita, SEM_VISITAS } from "@/lib/clientes/visitas";
import { ordenarPorNomeExibido } from "@/lib/clientes/nome-exibido";

import { ClienteAcoes } from "@/components/clientes/cliente-acoes";
import { ExcluirCliente } from "@/components/clientes/excluir-cliente";
import { clientesExcluiveis } from "@/lib/clientes/exclusao-server";
import { selosDePerfil } from "@/lib/clientes/perfis";
import { CopiarDocumento } from "@/components/clientes/copiar-documento";
import { telefoneDaLista, type TelefoneDaLista } from "@/lib/clientes/lista";
import { hrefOsDoCliente } from "@/lib/navegacao/links-os";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida } from "@/lib/listagem";
import { ORDEM_CLIENTES, ORDEM_PADRAO_CLIENTES } from "@/lib/listas/ordenacao";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { ConteudoUrl, LimparBuscaUrl, ListaUrl, PaginacaoUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { PLANILHA } from "@/lib/planilha";
import { satisfacaoDosClientes } from "@/lib/clientes/satisfacao-server";
import { SatisfacaoCelula } from "@/components/clientes/satisfacao-cliente";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { busca = "", status = "", segmento = "", inativos = "", inadimplentes = "", etiqueta = "", perfil = "" } = sp;
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;
  const podeCriar = pode(session.user.permissoes, "clientes", "criar", session.user.role);
  const massa = temAcaoMassa(session.user.permissoes, session.user.role, "clientes");
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp);
  // COM-1.1: com "Ver só os próprios" em OS, ordenar pela contagem de OS revelaria o volume dos outros: vale o padrão
  const ordem = ordemSemVolumeDosOutros(session.user, lerOrdem(sp, ORDEM_CLIENTES));
  const orderBy = ordemPrisma(ordem, ORDEM_CLIENTES, ORDEM_PADRAO_CLIENTES) as Prisma.ClienteOrderByWithRelationInput[];

  // "Só inadimplentes" (e o status financeiro dos links antigos) filtra no banco: a lista não lê todos os clientes
  // para calcular um por um. "Mostrar inativos" mostra só os inativos.
  const { where } = whereClientes(empresaId, { busca, status, segmento, inativos, inadimplentes, etiqueta, perfil }, busca ? await BUSCA_SEM_ACENTO.clientes(empresaId, busca) : []);
  const podeExcluir = pode(session.user.permissoes, "clientes", "excluir", session.user.role);

  const incluir = {
    // COM-1.1: com "Ver só os próprios", a contagem de OS é só a das OS da pessoa (nada que revele o volume dos outros)
    // CLI-09: a contagem de locais é só a dos ativos (a mesma que a ficha mostra)
    _count: { select: { unidades: { where: { ativo: true } }, ordensServico: { where: filtroOrdens(session.user) }, contratos: { where: { status: "ATIVO" } } } },
    // O contato principal (ou o primeiro ativo): o telefone da coluna "Telefone"
    contatosCliente: { where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }], take: 1, select: { nome: true, telefone: true, whatsapp: true } },
    // Frente F, item 5: o perfil Fornecedor (o fornecedor ligado) para o selo da linha
    fornecedor: { select: { id: true } },
  } satisfies Prisma.ClienteInclude;

  // Primeira visita, Última visita e Total de visitas (como no Field): atividades concluídas das OS do cliente. Para
  // ordenar por elas, conta de todos os clientes do filtro e corta a página depois; senão, só da página.
  // VO-04: a coluna "Nome" mostra o fantasia; a ordem por nome (e o padrão) é pelo nome exibido, feita aqui pelo mesmo
  // caminho (ler id e nomes de todos do filtro, ordenar, cortar a página). O banco só ordenaria pela razão social.
  // Abertura da tela em duas ondas (docs/performance-abertura-telas.md): eram até 7 leituras uma depois da outra.
  // 1ª: a contagem, as etiquetas e (na ordem por nome ou por visita) os nomes de todos do filtro;
  // 2ª: o que depende só dos clientes da página (as linhas, as visitas, o status financeiro e a satisfação).
  const porNome = !ordem.campo || ordem.campo === "nome";
  const ordenaAqui = porNome || ehOrdemDeVisita(ordem.campo);
  const [total, etiquetas, todos] = await Promise.all([
    prisma.cliente.count({ where }),
    etiquetasEmUso(empresaId),
    ordenaAqui ? prisma.cliente.findMany({ where, select: { id: true, nome: true, nomeFantasia: true } }) : null,
  ]);
  const pagina = paginaValida(paginaPedida, porPagina, total);
  let idsPagina: string[] | null = null;
  let visitasDeTodos: Awaited<ReturnType<typeof visitasDosClientes>> | undefined;
  if (total && todos) {
    let ids = ordenarPorNomeExibido(todos, ordem.campo === "nome" ? ordem.dir : "asc").map((c) => c.id);
    if (ehOrdemDeVisita(ordem.campo)) {
      visitasDeTodos = await visitasDosClientes(empresaId, ids, session.user);
      ids = ordenarPorVisita(ids, visitasDeTodos, ordem.campo, ordem.dir);
    }
    const { skip, take } = janela(pagina, porPagina);
    idsPagina = ids.slice(skip, skip + take);
  }
  const ids = idsPagina;
  const clientes = !total ? []
    : ids
      ? await prisma.cliente.findMany({ where: { ...where, id: { in: ids } }, include: incluir })
        .then((linhas) => { const porId = new Map(linhas.map((c) => [c.id, c])); return ids.map((id) => porId.get(id)).filter((c): c is NonNullable<typeof c> => !!c); })
      : await prisma.cliente.findMany({ where, include: incluir, orderBy, ...janela(pagina, porPagina) });
  const idsDaPagina = clientes.map((c) => c.id);
  const [visitas, statusFinanceiroMap, satisfacao, excluiveis] = await Promise.all([
    visitasDeTodos ?? visitasDosClientes(empresaId, idsDaPagina, session.user),
    // O status financeiro vira só o aviso de inadimplente ao lado do nome (calculado só para a página)
    calcularStatusFinanceiroEmLote(empresaId, idsDaPagina),
    // Satisfação = média das notas do aceite das OS de cada cliente (lib/clientes/satisfacao), só da página
    // PJ4.2 (decisão 14): com "Ver só os próprios" em OS, só as OS da pessoa
    satisfacaoDosClientes(empresaId, idsDaPagina, session.user),
    // Frente F, item 5: "Excluir" só no cadastro sem nenhum histórico (só calcula para quem pode excluir)
    podeExcluir ? clientesExcluiveis(empresaId, idsDaPagina) : Promise.resolve(new Set<string>()),
  ]);
  const visitasDe = (id: string) => visitas.get(id) ?? SEM_VISITAS;
  const inadimplente = (id: string) => statusFinanceiroMap[id] === "INADIMPLENTE";
  const telefones = new Map(clientes.map((c) => [c.id, telefoneDaLista(c.contatosCliente[0], c)]));


  return (
    <SelecaoMassaProvider entidade="clientes" idsPagina={clientes.map((c) => c.id)} total={total}>
    <ListaUrl chave="clientes" paramBusca="busca" qAtual={busca} rota="/clientes">
    <div className="space-y-3">
      <TopoListaClientes podeCriar={podeCriar} etiquetas={etiquetas} total={total} />
      <div className="card overflow-hidden">
        <ConteudoUrl>
        {clientes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
            <p className="text-sm font-medium text-ink">Nenhum cliente encontrado</p>
            {busca && <p className="text-xs text-ink-muted">Nada combina com “{busca}”.</p>}
            <LimparBuscaUrl />
            {/* CLI-10: sem cliente nenhum (nem busca, nem filtro), o próximo passo fica ali mesmo */}
            {podeCriar && !busca && !segmento && !status && !inativos && !inadimplentes && !etiqueta && !perfil && (
              <Link href="/clientes/novo" data-vazio-novo-cliente className="mt-2 inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors">
                <Plus className="w-4 h-4" aria-hidden /> Novo cliente
              </Link>
            )}
          </div>
        ) : (
        <>
        {/* Celular: um cartão por cliente */}
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {clientes.map((c) => {
            const fone = telefones.get(c.id);
            return (
              <li key={c.id} data-cartao={c.id} className={cn("flex items-start gap-3 px-4 py-3", !c.ativo && "opacity-60")}>
                {massa && <span className="pt-0.5"><CheckboxLinha id={c.id} rotulo={c.nomeFantasia ?? c.nome} /></span>}
                <div className="min-w-0 flex-1">
                  <Link prefetch={false} href={`/clientes/${c.id}`} className="font-semibold text-ink hover:text-primary-600 block truncate">{c.nomeFantasia ?? c.nome}</Link>
                  <p className="text-xs text-ink-muted truncate">{formatarCpfCnpj(c.cpfCnpj)}{c.segmento ? ` · ${LABELS_SEGMENTO[c.segmento] ?? c.segmento}` : ""}</p>
                  {fone && <p className="mt-0.5 text-xs"><LinkTelefone fone={fone} /></p>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {inadimplente(c.id) && <SeloInadimplente />}
                    <span className="text-ink-subtle">
                      {c._count.unidades} {c._count.unidades === 1 ? "local" : "locais"} · <Link prefetch={false} href={hrefOsDoCliente(c.id)} className="hover:text-primary-600 hover:underline" data-os-cliente>{c._count.ordensServico} OS</Link>
                    </span>
                    {!c.ativo && <span className="font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full">Inativo</span>}
                    <SelosPerfil cliente={c} />
                    {/* Frente F, item 5: no cartão a lixeira fica no rodapé (a linha de ícones do topo não aperta o nome) */}
                    {excluiveis.has(c.id) && <ExcluirCliente id={c.id} nome={c.nomeFantasia ?? c.nome} rotulo className="inline-flex items-center gap-1 min-h-[44px] px-1.5 rounded text-[11px] font-semibold text-ink-muted" />}
                  </div>
                </div>
                <ClienteAcoes id={c.id} nome={c.nomeFantasia ?? c.nome} ativo={c.ativo} />
              </li>
            );
          })}
        </ul>
        <TabelaProUrl
          tela="clientes" padrao="nome" atributos={{ "data-tabela-clientes": true }}
          colunas={[
            ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
            { id: "nome", titulo: "Nome", ordenar: "nome", obrigatoria: true, minimo: 220 },
            { id: "documento", titulo: "CPF/CNPJ", largura: 178, ordenar: "documento" },
            // Como no Field: as visitas (atividades concluídas) e a média de avaliação (as notas do aceite das OS)
            { id: "primeiraVisita", titulo: "Primeira visita", largura: 132, ordenar: "primeiraVisita" },
            { id: "ultimaVisita", titulo: "Última visita", largura: 124, ordenar: "ultimaVisita" },
            { id: "visitas", titulo: "Total de visitas", largura: 132, alinhar: "centro", ordenar: "visitas" },
            { id: "satisfacao", titulo: "Média de avaliação", largura: 150 },
            // Só o Frivo: o telefone fica no padrão; segmento, locais e OS ligam em "Colunas"
            { id: "telefone", titulo: "Telefone", largura: 156 },
            { id: "segmento", titulo: "Segmento", largura: 140, ordenar: "segmento", classe: "truncate", oculta: true },
            { id: "etiquetas", titulo: "Etiquetas", largura: 180, classe: "truncate", oculta: true },
            { id: "unidades", titulo: "Locais", largura: 96, alinhar: "centro", ordenar: "unidades", oculta: true },
            { id: "os", titulo: "OS", largura: 60, alinhar: "centro", ordenar: "os", oculta: true },
            { id: "acoes", titulo: "Ações", fixa: true, semTitulo: true, largura: 192, alinhar: "direita", classe: "py-0.5" },
          ]}
          linhas={clientes.map((c) => {
            const nome = c.nomeFantasia ?? c.nome;
            const fone = telefones.get(c.id);
            return {
              id: c.id, atributos: { "data-cliente": c.id }, classe: c.ativo ? undefined : "opacity-60", href: `/clientes/${c.id}`, // a ficha em consulta; "Editar" é ação dela (e o lápis da linha)
              // A razão social (quando há fantasia) aparece inteira ao passar o mouse
              titulos: { nome: c.nomeFantasia ? `${c.nomeFantasia} · ${c.nome}` : c.nome, etiquetas: c.etiquetas?.length ? c.etiquetas.join(", ") : undefined, segmento: c.segmento ? (LABELS_SEGMENTO[c.segmento] ?? c.segmento) : undefined },
              celulas: {
                sel: massa ? <CheckboxLinha id={c.id} rotulo={nome} /> : null,
                nome: (
                  <span className="flex items-center gap-2 min-w-0">
                    <Link prefetch={false} href={`/clientes/${c.id}`} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{nome}</Link>
                    {!c.ativo && <span className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativo</span>}
                    {inadimplente(c.id) && <SeloInadimplente />}
                    <SelosPerfil cliente={c} />
                    {c._count.contratos > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-ok-claro text-ok-texto px-2 py-0.5 rounded-full whitespace-nowrap" title="Tem contrato ativo">
                        <FileCheck className="w-2.5 h-2.5" aria-hidden /> Contrato
                      </span>
                    )}
                  </span>
                ),
                documento: <CopiarDocumento documento={c.cpfCnpj} className={cn(PLANILHA.apagado, "inline-flex items-center gap-1 min-w-0")} />,
                telefone: fone ? <LinkTelefone fone={fone} /> : null,
                primeiraVisita: <DiaDaVisita dia={visitasDe(c.id).primeira} />,
                ultimaVisita: <DiaDaVisita dia={visitasDe(c.id).ultima} />,
                visitas: <span className={cn(PLANILHA.apagado, "tabular-nums")} data-total-visitas={visitasDe(c.id).total}>{visitasDe(c.id).total}</span>,
                segmento: c.segmento ? <span className={PLANILHA.apagado}>{LABELS_SEGMENTO[c.segmento] ?? c.segmento}</span> : <span className="text-ink-subtle">—</span>,
                etiquetas: c.etiquetas?.length ? <span className={PLANILHA.apagado} data-etiquetas-linha>{c.etiquetas.join(", ")}</span> : <span className="text-ink-subtle">—</span>,
                satisfacao: <SatisfacaoCelula resumo={satisfacao.get(c.id)} />,
                unidades: <span className={cn(PLANILHA.apagado, "tabular-nums")}>{c._count.unidades}</span>,
                // O número abre as OS do cliente (a lista de OS já filtrada)
                os: <Link prefetch={false} href={hrefOsDoCliente(c.id)} className={cn(PLANILHA.apagado, "tabular-nums hover:text-primary-600 hover:underline")} title={`Ver as OS de ${nome}`} data-os-cliente>{c._count.ordensServico}</Link>,
                acoes: <ClienteAcoes id={c.id} nome={nome} ativo={c.ativo} excluivel={excluiveis.has(c.id)} />,
              },
            };
          })}
        />
        </>
        )}
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border">
          <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="clientes" />
        </div>
      </div>
    </div>
    </ListaUrl>
    <BarraAcoesMassa />
    </SelecaoMassaProvider>
  );
}

/** O dia da visita (dd/mm/aaaa); sem visita, "-" como no Field */
function DiaDaVisita({ dia }: { dia: Date | null }) {
  return dia ? <span className={cn(PLANILHA.apagado, "tabular-nums")}>{formatarData(dia)}</span> : <span className="text-ink-subtle">-</span>;
}

/** Frente F, item 5: os perfis além de Cliente (Fornecedor, Transportadora), ao lado do nome */
function SelosPerfil({ cliente }: { cliente: Parameters<typeof selosDePerfil>[0] }) {
  return (
    <>
      {selosDePerfil(cliente).map((p) => (
        <span key={p} className="text-[10px] font-bold bg-primary-50 text-primary-700 px-2 py-0.5 rounded-full whitespace-nowrap" data-selo-perfil={p}>{p}</span>
      ))}
    </>
  );
}

/** O status financeiro na lista é só o aviso: aparece quando há parcela vencida em aberto */
function SeloInadimplente() {
  return (
    <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap", COR_STATUS_FINANCEIRO_CALC.INADIMPLENTE)} title="Tem parcela vencida em aberto" data-inadimplente>
      Inadimplente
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

"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, FileSpreadsheet, FileUp, Table2, Trash2, UserRoundCog, X } from "lucide-react";
import { BarraFiltros } from "@/components/listagem/barra-filtros";
import { BotaoNovo, BotoesTopo, CabecalhoLista, MaisAcoes, type BotaoDoTopo } from "@/components/listagem/cabecalho-lista";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { BuscaSimplesUrl, ConteudoUrl, ListaUrl, PaginacaoUrl, useListaUrl } from "@/components/listagem/lista-url";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { Dica } from "@/components/ui/dica";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { JanelaCancelar, JanelaTrocarQuemConta, useExcluirInventario } from "@/components/estoque/contagem/acoes-contagem";
import { ABAS_INVENTARIO, ROTULO_SITUACAO_CONTAGEM, type AbaInventario, type SituacaoContagem } from "@/lib/estoque/contagem";
import { urlDoAtalho, type PeriodoTela } from "@/lib/periodo";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData } from "@/lib/utils";

export interface LinhaInventario {
  id: string; numero: string; nome: string; situacao: SituacaoContagem; dataInventario: Date | string; concluidoEm: Date | string | null;
  local: string; categoria: string | null; responsavelId: string; responsavel: string; minha: boolean; planilha: boolean; itens: number; contados: number; recontar: number;
}
export interface ListaInventariosProps {
  linhas: LinhaInventario[]; contagem: Record<AbaInventario, number>; aba: AbaInventario; total: number; pagina: number; porPagina: number;
  periodo: PeriodoTela; q: string; gestor: boolean; pessoas: { id: string; nome: string }[]; voltar: ReactNode;
}

const TOM: Record<SituacaoContagem, TomStatus> = { ABERTA: "atencao", CONFERENCIA: "acento", APROVADA: "ok", CANCELADA: "previsto" };
const COR: Record<AbaInventario, string> = { concluidos: "text-ok-texto", andamento: "text-atencao-texto", todos: "text-acento" };
const NOVO_PLANILHA = { id: "planilha", rotulo: "Novo inventário via planilha", icone: FileSpreadsheet, href: "/estoque/contagens/nova?via=planilha", dados: { "data-novo-inventario-planilha": "" } };

export function ListaInventarios(props: ListaInventariosProps) {
  return <ListaUrl chave="inventarios" paramBusca="q" qAtual={props.q}><Corpo {...props} /></ListaUrl>;
}

const contar = (c: LinhaInventario) => c.minha && c.situacao === "ABERTA";
/** Quem conta vai direto para as quantidades; quem aprova, para o resumo */
const destino = (c: LinhaInventario, gestor: boolean) => (contar(c) ? `/estoque/contagens/${c.id}/contar` : gestor ? `/estoque/contagens/${c.id}` : null);
const Situacao = ({ c }: { c: LinhaInventario }) => (
  <StatusPill tom={TOM[c.situacao]} tamanho="sm" data-situacao={c.situacao}>{c.recontar ? `Recontar ${c.recontar}` : ROTULO_SITUACAO_CONTAGEM[c.situacao]}</StatusPill>
);
const dia = (d: Date | string | null) => (d ? formatarData(d) : "—");

function Corpo({ linhas, contagem, aba, total, pagina, porPagina, periodo, gestor, pessoas, voltar }: ListaInventariosProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const { navegar, setBusca, pendente } = useListaUrl();
  const botoes: BotaoDoTopo[] = gestor ? [NOVO_PLANILHA] : [];
  const vazia = (
    !contagem.todos && !sp.get("q") && periodo.tipo === "todos" ? (
      <PrimeiraVez frase={gestor ? "Nenhum inventário feito." : "Nenhum inventário a contar."}
        acao={gestor && <AcaoVazio rotulo="Novo inventário" href="/estoque/contagens/nova" />} />
    ) : (
      <SemResultado busca={sp.get("q")} frase={sp.get("q") ? undefined : contagem.todos ? "Nenhum inventário nesta aba." : gestor ? "Nenhum inventário no período." : "Nenhum inventário a contar no período."}
        onLimpar={() => { setBusca(""); navegar({ q: null, aba: null, pagina: null }); }}
        acao={periodo.tipo !== "todos" && <button type="button" onClick={() => navegar(urlDoAtalho("todos"))} className="text-sm text-primary-600 hover:underline" data-ver-todo-periodo>Ver todo o período</button>} />
    )
  );
  return (
    <div className="space-y-3" data-contagens>
      {voltar}
      <CabecalhoLista
        titulo="Inventários" total={total} carregando={pendente}
        ajuda={<Dica rotulo="Inventários" lado="direita" texto={gestor ? "A contagem do estoque: concluir ajusta o saldo. Quem conta vê só os dele e entra por aqui." : "Os inventários a contar."} />}
        maisAcoes={gestor ? <><BotoesTopo botoes={botoes} /><MaisAcoes acoes={[]} soCelular={[{ ...NOVO_PLANILHA, icone: FileUp }]} /></> : undefined}
        novo={gestor ? <BotaoNovo rotulo="Novo inventário" href="/estoque/contagens/nova" dados={{ "data-novo-inventario": "" }} /> : null}
      />
      <PainelDaLista>
      <BarraFiltros
        periodo={<BarraPeriodo periodo={periodo} navegar={navegar} permitirTodos rotulo="Período de criação" />}
        busca={<BuscaSimplesUrl placeholder="Pesquisar" rotulo="Pesquisar descrição, número ou local no período selecionado" />}
        paramBusca="q" navegar={navegar} filtros={[]}
      />
      <FaixaQuantidade rotuloAcessivel="Inventários por situação" ativa={aba} onEscolher={(id) => navegar({ aba: id === "todos" || id === aba ? null : id, pagina: null })}
        partes={ABAS_INVENTARIO.map((a) => ({ id: a.id, rotulo: a.label, cor: COR[a.id], q: contagem[a.id] }))} />
      {/* Sem overflow-hidden: o cabeçalho da tabela fica preso no alto ao rolar */}
      <div className="card">
        <ConteudoUrl>
          <TabelaPro
            tela="inventarios" colunasNoCabecalho cabecalhoPreso quebra="md" vazia={vazia}
            colunas={[
              { id: "data", titulo: "Data do inventário", largura: 150, obrigatoria: true },
              { id: "conclusao", titulo: "Data de conclusão", largura: 150 },
              { id: "nome", titulo: "Descrição", minimo: 200, obrigatoria: true, classe: "truncate" },
              { id: "numero", titulo: "Número", largura: 90 },
              { id: "local", titulo: "Local", largura: 180, classe: "truncate" },
              { id: "contados", titulo: "Contados", largura: 100, alinhar: "direita", dica: "Produtos contados e o total do inventário" },
              { id: "responsavel", titulo: "Quem conta", largura: 170, classe: "truncate" },
              { id: "situacao", titulo: "Situação", largura: 170, obrigatoria: true },
              { id: "acoes", titulo: "Ações", fixa: true, largura: 104, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
            ]}
            linhas={linhas.map((c) => {
              const href = destino(c, gestor);
              return {
                id: c.id, atributos: { "data-contagem": c.id }, ...(href && { aoAbrir: () => router.push(href) }),
                titulos: { nome: c.nome, local: c.local, responsavel: c.responsavel },
                celulas: {
                  data: <span className={PLANILHA.data}>{dia(c.dataInventario)}</span>,
                  conclusao: <span className={cn(PLANILHA.data, "text-ink-muted")} data-conclusao>{dia(c.concluidoEm)}</span>,
                  nome: href ? <Link href={href} className="font-medium text-ink hover:underline">{c.nome}</Link> : <span className="font-medium text-ink">{c.nome}</span>,
                  numero: <span className="text-ink-muted">{c.numero}</span>,
                  local: <span className="text-ink-muted">{c.local}{c.categoria ? ` · ${c.categoria}` : ""}</span>,
                  contados: <span className={cn(PLANILHA.numero, "text-ink-muted")}>{c.contados}/{c.itens}</span>,
                  responsavel: <span className="text-ink-muted">{c.responsavel}</span>,
                  situacao: <Situacao c={c} />,
                  acoes: <AcoesComBotao><Acoes c={c} gestor={gestor} pessoas={pessoas} /></AcoesComBotao>,
                },
              };
            })}
          />
          <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
            {linhas.length === 0 && <li>{vazia}</li>}
            {linhas.map((c) => {
              const href = destino(c, gestor);
              const corpo = (
                <>
                  <span className="flex items-start justify-between gap-2"><span className="text-sm font-semibold text-ink min-w-0 break-words">{c.nome}</span><Situacao c={c} /></span>
                  <span className="block text-xs text-ink-muted">{c.numero} · {c.local}{c.categoria ? ` · ${c.categoria}` : ""}</span>
                  <span className="block text-xs text-ink-muted">{dia(c.dataInventario)} · {c.contados}/{c.itens} contados · {c.responsavel}</span>
                  {c.concluidoEm && <span className="block text-xs text-ink-muted">Concluído em {dia(c.concluidoEm)}</span>}
                </>
              );
              return (
                <li key={c.id} className="px-4 py-3 flex items-start gap-2" data-cartao={c.id}>
                  {href ? <Link href={href} className="min-w-0 flex-1 space-y-0.5 touch-target">{corpo}</Link> : <div className="min-w-0 flex-1 space-y-0.5">{corpo}</div>}
                  <Acoes c={c} gestor={gestor} pessoas={pessoas} />
                </li>
              );
            })}
          </ul>
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40"><PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="inventários" /></div>
      </div>
      </PainelDaLista>
    </div>
  );
}

/** O Excluir fica à vista em todo inventário, como no Conta Azul; só o que ninguém começou sai de fato (excluirContagem) */
function motivoNaoExcluir(c: LinhaInventario): string | null {
  if (c.situacao === "APROVADA") return "O inventário concluído já ajustou o estoque e fica no histórico.";
  if (c.situacao === "CANCELADA") return "O inventário cancelado fica no histórico, com o motivo.";
  return c.contados > 0 ? "Já há produtos contados. Use Cancelar inventário, com o motivo." : null;
}

/** Ações da linha: abrir, o resumo, a planilha e, no inventário ainda aberto, trocar quem conta, cancelar ou excluir */
function Acoes({ c, gestor, pessoas }: { c: LinhaInventario; gestor: boolean; pessoas: { id: string; nome: string }[] }) {
  const [janela, setJanela] = useState<"cancelar" | "trocar" | null>(null);
  const { excluir, enviando } = useExcluirInventario(c);
  const aberto = c.situacao === "ABERTA", emAberto = aberto || c.situacao === "CONFERENCIA";
  if (!gestor && !contar(c)) return null;
  return (
    <>
      <MenuAcoes rotulo={`Ações de ${c.nome}`} largura="min-w-48" ocupado={enviando}>
        {(fechar) => (
          <>
            {contar(c) && <ItemMenu id="continuar" icone={ArrowRight} href={`/estoque/contagens/${c.id}/contar`}>{c.contados ? "Continuar" : "Contar"}</ItemMenu>}
            {gestor && <ItemMenu id="visualizar" icone={Eye} href={`/estoque/contagens/${c.id}`}>Visualizar</ItemMenu>}
            {gestor && !aberto && <ItemMenu id="resumo" icone={Table2} href={`/estoque/contagens/${c.id}#resumo`}>Ver resumo</ItemMenu>}
            {gestor && <ItemMenu id="exportar" icone={FileSpreadsheet} href={`/api/estoque/contagens/${c.id}/exportar`} download>Exportar planilha</ItemMenu>}
            {gestor && aberto && <ItemMenu id="trocar" icone={UserRoundCog} onClick={() => { fechar(); setJanela("trocar"); }}>Trocar quem conta</ItemMenu>}
            {gestor && emAberto && c.contados > 0 && <ItemMenu id="cancelar" icone={X} perigo onClick={() => { fechar(); setJanela("cancelar"); }}>Cancelar inventário</ItemMenu>}
            {gestor && <ItemMenu id="excluir" icone={Trash2} perigo desabilitado={!!motivoNaoExcluir(c)} motivo={motivoNaoExcluir(c)} onClick={() => { fechar(); void excluir(); }}>Excluir</ItemMenu>}
          </>
        )}
      </MenuAcoes>
      {janela === "cancelar" && <JanelaCancelar id={c.id} numero={c.numero} onFechar={() => setJanela(null)} />}
      {janela === "trocar" && <JanelaTrocarQuemConta id={c.id} numero={c.numero} responsavelId={c.responsavelId} pessoas={pessoas} onFechar={() => setJanela(null)} />}
    </>
  );
}

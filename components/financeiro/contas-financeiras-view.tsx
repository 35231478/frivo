"use client";

import { fraseVazia } from "@/lib/listagem/frase-vazia";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Archive, FileUp, Pencil, Plus, ReceiptText, RotateCcw, Settings2, Star, Trash2, Upload } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { tipoNaLista } from "@/lib/financeiro/contas-financeiras";
import { nomeCurtoBanco } from "@/lib/financeiro/bancos-marcas";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { CaixaPesquisa } from "@/components/listagem/linha-pesquisa";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { AcoesLinha, BOTAO_NOME } from "@/components/ui/acoes-linha";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { MenuTopoCelular } from "@/components/ui/menu-topo-celular";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { excluirContaFinanceira, mudarAtivoConta } from "@/components/financeiro/excluir-conta-financeira";
import { contaEncerrada } from "@/lib/financeiro/encerrar-conta";
import { LogoBanco } from "@/components/financeiro/logo-banco";
import type { ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";
import type { SituacaoBoletoConta } from "@/lib/financeiro/contas-bancarias-server";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { EditorContaFinanceira } from "@/components/cadastros/editores/editor-conta-financeira";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ConfigurarConciliacao } from "@/components/financeiro/conciliacao/configurar-conciliacao";
import type { PreferenciasComAutomatica } from "@/lib/financeiro/conciliacao";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/** Uma conta da lista (lib/financeiro/contas-financeiras-server › ContaFinanceiraTela) */
export type ContaDaLista = ItemCadastroTela & {
  bancoNome: string; tipo: string | null; saldo: number; padrao: boolean;
  codigoBanco?: string | null;
  contaPagamentoId: string | null;
  /** Parte 7: só quando a conta já teve extrato importado */
  conciliacao?: { pendencias: number } | null;
  /** A integração de boleto ligada à conta (null = a conta não emite boleto) */
  boleto?: SituacaoBoletoConta | null;
};

export interface ContasFinanceirasViewProps {
  contas: ContaDaLista[];
  emBranco: number;
  total: number;
  /** Criar, editar, excluir e inativar (Fluxo de caixa ou Configurações › gerenciar) */
  podeEditar: boolean;
  /** Abrir o detalhe da conta (o extrato: permissão Fluxo de caixa) */
  podeVerDetalhe: boolean;
  hoje: string;
  /** Configurar conciliação no topo (preferências da empresa); sem elas, o botão não aparece */
  preferencias?: PreferenciasComAutomatica | null;
}

type Coluna = "banco" | "nome" | "conciliacoes";
type Ordem = { col: Coluna; dir: "asc" | "desc" } | null;
type Aba = "ativas" | "inativas";
const ABAS: readonly { id: Aba; label: string }[] = [{ id: "ativas", label: "Ativas" }, { id: "inativas", label: "Inativas" }];

/** O nome da linha dos movimentos sem conta, no rodapé (o mesmo número de lib/financeiro/movimentos › emBranco) */
export const ROTULO_SEM_CONTA = "Lançamentos sem conta";
const DICA_SEM_CONTA = "Pagamentos e recebimentos registrados sem conta financeira. Entram no saldo de todas as contas.";

/** Os saldos do rodapé: cada conta ativa no grupo do seu tipo (o total é o do servidor, com os sem conta) */
export function saldosPorGrupo(contas: readonly Pick<ContaDaLista, "ativo" | "tipo" | "saldo">[]) {
  const lista = contas.filter((c) => c.ativo);
  const grupo = (f: (tipo: string) => boolean) => {
    const g = lista.filter((c) => f(c.tipo ?? ""));
    return { saldo: g.reduce((soma, c) => soma + c.saldo, 0), quantas: g.length };
  };
  return {
    bancos: grupo((t) => t !== "CAIXINHA" && t !== "CARTAO_CREDITO"),
    caixinha: grupo((t) => t === "CAIXINHA"),
    cartoes: grupo((t) => t === "CARTAO_CREDITO"),
  };
}

/** Sem diferença de acento nem de maiúscula (a busca pelo nome) */
const simples = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Contas financeiras (docs/fluxo-extrato/proposta.md, Parte 6), no padrão das listas do Financeiro: o cabeçalho com
 * Voltar e a ⓘ, as abas Ativas / Inativas (sempre à vista), a busca, a tabela (Banco com o selo, Nome da conta, Tipo,
 * Conciliações, Extrato bancário, Saldo atual em R$) e as ações da linha em ícones (Editar abre a gaveta do cadastro;
 * Excluir, ou Reativar na inativa). A linha abre a conta. No rodapé, os lançamentos sem conta e o saldo de todas.
 */
export function ContasFinanceirasView({ contas, emBranco, total, podeEditar, podeVerDetalhe, hoje, preferencias = null }: ContasFinanceirasViewProps) {
  // Importar o extrato do banco grava (a conciliação): fora do perfil somente leitura (Contador)
  const { somenteLeitura } = usePermissoes();
  const importa = podeVerDetalhe && !somenteLeitura;
  // O Caixinha não tem banco nem extrato (padrão Conta Azul); o que já importou um continua com o Importar
  const podeImportar = (c: ContaDaLista) => importa && c.ativo && (c.tipo !== "CAIXINHA" || !!c.conciliacao);
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<Aba>("ativas");
  const [ordem, setOrdem] = useState<Ordem>(null);
  const [editando, setEditando] = useState<ContaDaLista | "nova" | null>(null);
  const [configurando, setConfigurando] = useState(false);

  // Atalho "?novo=1" (o botão do Painel financeiro sem conta): abre o cadastro uma vez e tira o parâmetro
  const pathname = usePathname(), params = useSearchParams();
  const abriuDaUrl = useRef(false);
  useEffect(() => {
    if (abriuDaUrl.current || params?.get("novo") !== "1") return;
    abriuDaUrl.current = true;
    if (podeEditar) setEditando("nova");
    router.replace(pathname, { scroll: false });
  }, [params, pathname, podeEditar, router]);

  const ativas = contas.filter((c) => c.ativo);
  const grupos = useMemo(() => saldosPorGrupo(contas), [contas]);
  const inativas = contas.filter((c) => !c.ativo);
  const nomeBanco = (c: ContaDaLista) => nomeCurtoBanco(c.codigoBanco, c.bancoNome);
  const linhas = useMemo(() => {
    const q = simples(busca.trim());
    const base = contas.filter((c) => c.ativo === (aba === "ativas") && (!q || simples(c.nome).includes(q)));
    if (!ordem) return base;
    // Conciliações: quem nunca importou o extrato fica no fim, nos dois sentidos
    if (ordem.col === "conciliacoes") {
      const n = (c: ContaDaLista) => c.conciliacao?.pendencias ?? null;
      return [...base].sort((a, b) => {
        const x = n(a), y = n(b);
        return x === null || y === null ? Number(x === null) - Number(y === null) : (ordem.dir === "asc" ? x - y : y - x);
      });
    }
    const k = (c: ContaDaLista) => simples(ordem.col === "banco" ? nomeCurtoBanco(c.codigoBanco, c.bancoNome) : c.nome);
    return [...base].sort((a, b) => (ordem.dir === "asc" ? 1 : -1) * k(a).localeCompare(k(b), "pt-BR"));
  }, [contas, aba, busca, ordem]);

  const atualizar = () => router.refresh();
  // A conta abre no detalhe (extrato e conciliação); sem o Fluxo de caixa, na página da conta (informações e saldo)
  const hrefDetalhe = (c: ContaDaLista) => (podeVerDetalhe ? `/financeiro/contas-financeiras/${c.id}` : undefined);
  const hrefPagina = (c: ContaDaLista) => `/financeiro/contas-financeiras/${encodeURIComponent(c.id)}/editar`;

  async function excluir(c: ContaDaLista) {
    if (await excluirContaFinanceira(c)) atualizar();
  }
  async function mudarAtivo(c: ContaDaLista, ativo: boolean) {
    if (await mudarAtivoConta(c, ativo)) atualizar();
  }

  async function tornarPadrao(c: ContaDaLista) {
    const res = await fetch(`/api/cadastros/contas-bancarias/${encodeURIComponent(c.id)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ padrao: true }),
    }).catch(() => null);
    if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível mudar a conta padrão. Tente de novo.", "erro"); return; }
    toast(`${c.nome} é a conta padrão.`);
    atualizar();
  }

  const icone = "p-1.5 rounded text-ink-muted transition-colors";
  /** As ações com nome, no ⋮ da linha: ver o extrato, importar, tornar padrão, inativar e (na inativa) excluir */
  const MaisAcoes = ({ c }: { c: ContaDaLista }) => {
    const podePadrao = podeEditar && c.ativo && !c.padrao && (c.tipo === "CORRENTE" || !c.tipo);
    const temAlgo = podeVerDetalhe || podePadrao || podeEditar;
    if (!temAlgo) return null;
    return (
      <MenuAcoes rotulo={`Mais opções de ${c.nome}`} dadosGatilho={{ "data-mais-acoes-conta": c.id }}>
        {(fechar) => (
          <>
            {podeVerDetalhe && (
              <ItemMenu id={`extrato-${c.id}`} icone={ReceiptText} href={`/financeiro/contas-financeiras/${encodeURIComponent(c.id)}`} dados={{ "data-ver-extrato": c.id }}>Ver extrato</ItemMenu>
            )}
            {podeImportar(c) && (
              <ItemMenu id={`importar-${c.id}`} icone={FileUp} href={`/financeiro/contas-financeiras/${encodeURIComponent(c.id)}?aba=pendentes&importar=1`} dados={{ "data-importar-menu": c.id }}>Importar extrato</ItemMenu>
            )}
            {podePadrao && (
              <ItemMenu id={`padrao-${c.id}`} icone={Star} onClick={() => { fechar(); void tornarPadrao(c); }} dados={{ "data-tornar-padrao": c.id }}>Tornar padrão</ItemMenu>
            )}
            {podeEditar && c.ativo && (
              <ItemMenu id={`inativar-${c.id}`} icone={Archive} onClick={() => { fechar(); void mudarAtivo(c, false); }} dados={{ "data-inativar-conta": c.id }}>Inativar</ItemMenu>
            )}
            {/* A inativa sem uso também se exclui sem reativar antes (com lançamentos, vira Encerrada) */}
            {podeEditar && !c.ativo && !contaEncerrada(c) && (
              <ItemMenu id={`excluir-${c.id}`} icone={Trash2} perigo onClick={() => { fechar(); void excluir(c); }} dados={{ "data-excluir-conta": c.id }}>Excluir</ItemMenu>
            )}
          </>
        )}
      </MenuAcoes>
    );
  };
  const Acoes = ({ c }: { c: ContaDaLista }) => !podeEditar ? <MaisAcoes c={c} /> : (
    <AcoesLinha rotulo={c.nome}>
      <button type="button" onClick={() => setEditando(c)} data-editar-conta={c.id}
        className={cn(icone, "hover:text-primary-600 hover:bg-primary-50")} title={`Editar ${c.nome}`} aria-label={`Editar ${c.nome}`}>
        <Pencil className="w-4 h-4" aria-hidden />
      </button>
      {c.ativo ? (
        <button type="button" onClick={() => void excluir(c)} data-excluir-conta={c.id}
          className={cn(icone, "hover:text-atrasado hover:bg-atrasado-claro")} title={`Excluir ${c.nome}`} aria-label={`Excluir ${c.nome}`}>
          <Trash2 className="w-4 h-4" aria-hidden />
        </button>
      ) : (
        <button type="button" onClick={() => void mudarAtivo(c, true)} data-reativar-conta={c.id}
          className={cn(icone, "hover:text-ok hover:bg-surface-alt")} title={`Reativar ${c.nome}`} aria-label={`Reativar ${c.nome}`}>
          <RotateCcw className="w-4 h-4" aria-hidden />
        </button>
      )}
      <MaisAcoes c={c} />
    </AcoesLinha>
  );
  /** No computador, como no Conta Azul: Editar e Excluir com o nome escrito em cada linha; o resto fica em Ações ▾ */
  const AcoesComNome = ({ c }: { c: ContaDaLista }) => (
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()} data-acoes-com-nome>
      {podeEditar && (
        <button type="button" onClick={() => setEditando(c)} data-editar-conta={c.id} title={`Editar ${c.nome}`} aria-label={`Editar ${c.nome}`}
          className={cn(BOTAO_NOME, "text-primary-700 hover:border-primary-300 hover:bg-primary-50")}>Editar</button>
      )}
      {podeEditar && (c.ativo ? (
        <button type="button" onClick={() => void excluir(c)} data-excluir-conta={c.id} title={`Excluir ${c.nome}`} aria-label={`Excluir ${c.nome}`}
          className={cn(BOTAO_NOME, "text-primary-700 hover:border-atrasado hover:text-atrasado-texto hover:bg-atrasado-claro")}>Excluir</button>
      ) : (
        <button type="button" onClick={() => void mudarAtivo(c, true)} data-reativar-conta={c.id} title={`Reativar ${c.nome}`} aria-label={`Reativar ${c.nome}`}
          className={cn(BOTAO_NOME, "text-primary-700 hover:border-primary-300 hover:bg-primary-50")}>Reativar</button>
      ))}
      <MaisAcoes c={c} />
    </div>
  );
  /** No cartão do celular o nome aparece inteiro, em mais de uma linha se preciso */
  const Nome = ({ c, inteiro }: { c: ContaDaLista; inteiro?: boolean }) => (
    <span className={cn("inline-flex items-center gap-x-2 min-w-0", inteiro && "flex-wrap gap-y-0.5")}>
      <span className={cn("font-medium", inteiro ? "min-w-0 break-words" : "truncate", c.ativo ? "text-ink" : "text-ink-muted")}>{c.nome}</span>
      {c.padrao && <StatusPill tom="acento" tamanho="sm" data-padrao>Padrão</StatusPill>}
      {/* A Situação fica escondida: o boleto com problema aparece aqui */}
      {c.boleto && c.boleto.codigo !== "LIGADA" && (
        <span title={c.boleto.causa} className="shrink-0">
          <StatusPill tom={c.boleto.tom} tamanho="sm" data-boleto-alerta={c.boleto.codigo}>Boleto: {c.boleto.texto.toLowerCase()}</StatusPill>
        </span>
      )}
    </span>
  );
  const Banco = ({ c }: { c: ContaDaLista }) => (
    <span className="flex items-center gap-2 min-w-0" data-banco>
      <LogoBanco codigoBanco={c.codigoBanco} banco={c.bancoNome} semBanco={c.tipo === "CAIXINHA" ? "Caixinha, sem banco" : "Sem banco"} />
      <span className={cn("truncate", !nomeBanco(c) && PLANILHA.apagado)}>{nomeBanco(c) || "Sem banco"}</span>
    </span>
  );
  /** Tipo de conta: a conta antiga, sem tipo, mostra o traço de célula vazia */
  const Tipo = ({ c }: { c: ContaDaLista }) => {
    const t = tipoNaLista(c.tipo);
    return <span className={t ? undefined : PLANILHA.apagado} data-tipo>{t || "—"}</span>;
  };
  /** Situação: ativa ou inativa e, na conta que recebe boleto, a situação da integração do banco */
  const Situacao = ({ c }: { c: ContaDaLista }) => (
    <span className="inline-flex flex-wrap items-center gap-1" data-situacao-conta={c.ativo ? "ativa" : "inativa"}>
      <StatusPill tom={c.ativo ? "ok" : "previsto"} tamanho="sm">{c.ativo ? "Ativa" : contaEncerrada(c) ? "Encerrada" : "Inativa"}</StatusPill>
      {c.boleto && (
        <span title={c.boleto.causa}>
          <StatusPill tom={c.boleto.tom} tamanho="sm" data-boleto-conta={c.boleto.codigo}>
            {c.boleto.codigo === "LIGADA" ? "Recebe boleto" : `Boleto: ${c.boleto.texto.toLowerCase()}`}
          </StatusPill>
        </span>
      )}
    </span>
  );
  /** Conciliações: as pendências do extrato importado (vazio enquanto a conta nunca importou) */
  const Conciliacoes = ({ c }: { c: ContaDaLista }) => {
    if (!c.conciliacao) return <span className={PLANILHA.apagado}>—</span>;
    const n = c.conciliacao.pendencias;
    const selo = n > 0
      ? <StatusPill tom="atencao" tamanho="sm" data-pendencias={n}>{n} {n === 1 ? "pendência" : "pendências"}</StatusPill>
      : <StatusPill tom="ok" tamanho="sm" data-pendencias={0}>Sem pendências</StatusPill>;
    // "N pendências" abre as Conciliações pendentes da conta, como no Conta Azul
    return podeVerDetalhe
      ? <Link prefetch={false} href={`/financeiro/contas-financeiras/${encodeURIComponent(c.id)}?aba=pendentes`} onClick={(e) => e.stopPropagation()} className="alvo-44 hover:opacity-80" data-abrir-pendencias={c.id}>{selo}</Link>
      : selo;
  };
  /** Extrato bancário: "Importar" abre o detalhe da conta já com a janela de importar */
  const Importar = ({ c }: { c: ContaDaLista }) => !podeImportar(c) ? null : (
    <Link prefetch={false} href={`/financeiro/contas-financeiras/${c.id}?aba=pendentes&importar=1`} onClick={(e) => e.stopPropagation()} data-importar-extrato={c.id}
      className="alvo-44 inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:underline"><Upload className="w-3.5 h-3.5" aria-hidden /> Importar</Link>
  );
  const saldoCls = (v: number) => (v < 0 ? "text-atrasado" : "text-ink");
  const vazio = busca.trim() ? "Nenhuma conta encontrada" : aba === "ativas" ? "Nenhuma conta cadastrada. Use Nova conta financeira para incluir." : "Nenhuma conta inativa.";

  return (
    <div className="space-y-4" data-contas-financeiras>
      {/* No celular, o título menor deixa a ⓘ e os botões na mesma altura, até em 360 px */}
      <div className="max-sm:[&_h1]:text-xl max-sm:[&>div]:gap-x-2">
      <PageHeader
        title="Contas financeiras" backHref="/financeiro" acaoCurta
        dica="Onde o dinheiro da empresa fica: contas em banco, caixinhas e cartões. O saldo de cada uma sai dos lançamentos."
        actions={(podeEditar || (preferencias && podeVerDetalhe)) && (
          <>
            {/* Como no Conta Azul: Nova conta financeira e Configurar conciliação (a mesma janela de dentro da conta) */}
            {podeEditar && (
              <Button type="button" onClick={() => setEditando("nova")} data-nova-conta>
                <Plus className="w-4 h-4" aria-hidden /> <span>Nova<span className="max-sm:sr-only"> conta financeira</span></span>
              </Button>
            )}
            {preferencias && podeVerDetalhe && (
              <>
                <Button type="button" variant="secondary" className="max-md:hidden" onClick={() => setConfigurando(true)} data-configurar-conciliacao>
                  <Settings2 className="w-4 h-4" /> Configurar conciliação
                </Button>
                <MenuTopoCelular>
                  {(fechar) => <ItemMenu id="configurar-conciliacao" icone={Settings2} onClick={() => { fechar(); setConfigurando(true); }}>Configurar conciliação</ItemMenu>}
                </MenuTopoCelular>
              </>
            )}
          </>
        )}
      />
      </div>
      {preferencias && <ConfigurarConciliacao aberto={configurando} onFechar={() => setConfigurando(false)} preferencias={preferencias} />}

      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <AbasSituacao abas={ABAS} valor={aba} onChange={setAba} rotulo="Situação das contas" className="max-sm:basis-full"
            contagem={{ ativas: ativas.length, inativas: inativas.length }} />
          {/* No celular, o campo já diz "Nome da conta": o rótulo em cima fica só para leitor de tela */}
          <div className="contents max-sm:[&_label>span]:sr-only" data-busca-contas>
          <CaixaPesquisa rotulo="Pesquise pelo nome da conta" className="sm:w-80">
            <CampoBusca valor={busca} onChange={setBusca} placeholder="Nome da conta" rotulo="Pesquisar contas financeiras" />
          </CaixaPesquisa>
          </div>
          {/* No celular, o Ordenar fica ao lado da pesquisa, sem faixa própria */}
          {linhas.length > 0 && <LugarBarraCartoes tela="contas-financeiras" className="md:hidden min-h-11 min-w-[6.5rem] [&>div]:min-h-0 [&>div]:border-0 [&>div]:px-0" />}
        </div>

        {linhas.length === 0 ? (
          <div className="border border-surface-border rounded-lg">
            {busca.trim()
              ? <SemResultado busca={busca.trim()} onLimpar={() => setBusca("")} />
              : <PrimeiraVez frase={aba === "ativas" ? fraseVazia("conta", { feminino: true, inativos: inativas.length }) : "Nenhuma conta inativa."}
                  acao={podeEditar && aba === "ativas" && <AcaoVazio rotulo="Nova conta financeira" onClick={() => setEditando("nova")} />} />}
          </div>
        ) : (<>
          <ul className="md:hidden print:hidden border border-surface-border rounded-lg divide-y divide-surface-border" data-cartoes-contas>
            {linhas.map((c) => {
              // Link nenhum dentro do link do cartão (o HTML não aceita <a> dentro de <a>: o navegador desmonta e a
              // hidratação falha); as pendências e o Importar ficam na linha de baixo, fora do bloco que abre a conta
              const corpo = (
                <>
                  <span className="flex items-center gap-2 pr-9 text-xs text-ink-muted"><Banco c={c} /><span className="shrink-0">{tipoNaLista(c.tipo) || "—"}</span></span>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 flex"><Nome c={c} inteiro /></span>
                    <span className={cn("tabular-nums font-semibold shrink-0", saldoCls(c.saldo))}>{formatarMoeda(c.saldo)}</span>
                  </span>
                </>
              );
              const href = hrefDetalhe(c);
              return (
                <li key={c.id} data-cartao-conta={c.id} className="relative px-3 py-2.5 space-y-2">
                  {href ? <Link prefetch={false} href={href} className="block space-y-1">{corpo}</Link> : <div className="space-y-1">{corpo}</div>}
                  {/* A linha de baixo só existe na conta com extrato */}
                  {(c.conciliacao || podeImportar(c)) && (
                    <div className="flex items-center gap-3" data-extrato-da-conta>{c.conciliacao && <Conciliacoes c={c} />}<Importar c={c} /></div>
                  )}
                  <div className="absolute right-1 top-0 !mt-0"><Acoes c={c} /></div>
                </li>
              );
            })}
          </ul>
          <TabelaPro
            // No celular a tabela não aparece: sem a borda e a margem, não sobra uma linha solta embaixo dos cartões
            tela="contas-financeiras" colunasNoCabecalho
            className={cn("border border-surface-border rounded-lg overflow-hidden", "max-md:border-0 max-md:!mt-0 max-md:print:border max-md:print:!mt-4")}
            atributos={{ "data-tabela-contas": true }}
            ordenacao={{
              ativa: ordem?.col ?? null, dir: ordem?.dir ?? "asc",
              onOrdenar: (k) => setOrdem((o) => (o?.col === k ? (o.dir === "asc" ? { col: o.col, dir: "desc" } : null) : { col: k as Coluna, dir: "asc" })),
            }}
            colunas={[
              { id: "banco", titulo: "Banco", largura: 190, ordenar: "banco", obrigatoria: true },
              { id: "nome", titulo: "Nome da conta", ordenar: "nome", obrigatoria: true },
              // Sem espaço (zoom de 110 e 125%), depois de as colunas de texto encolherem: sai o Tipo, depois as Conciliações
              { id: "tipo", titulo: "Tipo de conta", largura: 130, saiSemEspaco: 1 },
              // Escondida, como no Conta Azul: as inativas já têm a aba delas (Colunas ▾ mostra)
              { id: "situacao", titulo: "Situação", largura: 160, oculta: true },
              { id: "conciliacoes", titulo: "Conciliações", largura: 140, ordenar: "conciliacoes", saiSemEspaco: 2 },
              // À vista, como no Conta Azul (docs/financeiro/auditoria-padrao-ca.md): o Importar do extrato em cada conta
              { id: "extrato", titulo: "Extrato bancário", largura: 130 },
              { id: "saldo", titulo: "Saldo atual", alinhar: "direita", largura: 150, dica: "O saldo de hoje: o saldo inicial mais o que entrou, menos o que saiu." },
              { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, grudada: true, largura: 224, alinhar: "direita", classe: "py-0.5" },
            ]}
            linhas={linhas.map((c) => ({
              id: c.id,
              href: hrefDetalhe(c),
              aoAbrir: !hrefDetalhe(c) && podeEditar ? () => router.push(hrefPagina(c)) : undefined,
              atributos: { "data-linha-conta": c.id },
              celulas: {
                banco: <Banco c={c} />,
                nome: <Nome c={c} />,
                tipo: <Tipo c={c} />,
                situacao: <Situacao c={c} />,
                conciliacoes: <Conciliacoes c={c} />,
                extrato: <Importar c={c} />,
                saldo: <span className={cn(PLANILHA.numero, saldoCls(c.saldo))} data-saldo>{formatarMoeda(c.saldo)}</span>,
                acoes: <AcoesComBotao><AcoesComNome c={c} /></AcoesComBotao>,
              },
            }))}
          />
        </>)}

        {aba === "ativas" && !busca.trim() && (
          <dl className="border border-surface-border rounded-lg text-sm [&_dd]:whitespace-nowrap" data-rodape-contas>
            {([["bancos", "Em bancos"], ["caixinha", "Em caixinha"], ["cartoes", "Cartões de crédito"]] as const).filter(([g]) => grupos[g].quantas > 0).map(([g, rotulo]) => (
              <div key={g} className="flex items-center justify-between gap-3 px-4 py-1.5 border-b border-surface-border" data-saldo-grupo={g}>
                <dt className="text-ink-muted">{rotulo} <span className="text-xs text-ink-subtle">({grupos[g].quantas})</span></dt>
                <dd className={cn("tabular-nums whitespace-nowrap", saldoCls(grupos[g].saldo))}>{formatarMoeda(grupos[g].saldo)}</dd>
              </div>
            ))}
            {/* Movimentos sem conta (o "(Em branco)" do Conta Azul): aparecem enquanto houver (pergunta 2) */}
            {emBranco !== 0 && (
              <div className="flex items-center justify-between gap-3 px-4 py-1.5 border-b border-surface-border" data-saldo-em-branco>
                <dt className="inline-flex items-center gap-1 text-ink-muted">{ROTULO_SEM_CONTA}<Dica texto={DICA_SEM_CONTA} rotulo={ROTULO_SEM_CONTA} /></dt>
                <dd className={cn("tabular-nums whitespace-nowrap", saldoCls(emBranco))}>{formatarMoeda(emBranco)}</dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 px-4 py-2" data-saldo-total>
              <dt className="font-semibold text-ink">Saldo de todas as contas</dt>
              <dd className={cn("tabular-nums whitespace-nowrap font-semibold", saldoCls(total))}>{formatarMoeda(total)}</dd>
            </div>
          </dl>
        )}
      </div>

      <EditorContaFinanceira
        aberto={editando !== null} item={editando === "nova" ? null : editando}
        onFechar={() => setEditando(null)}
        onSalvo={() => { toast(editando === "nova" ? "Conta criada." : "Conta salva."); setEditando(null); atualizar(); }}
        aoMudarFora={atualizar}
        contas={contas.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, ativo: c.ativo }))}
        hoje={hoje}
      />
    </div>
  );
}

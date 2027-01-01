"use client";

import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronLeft, Loader2, MoreHorizontal, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { conferirConexao } from "@/lib/ui/conexao";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { usePermissoes } from "@/components/providers/permissoes-provider";

type Icone = ComponentType<{ className?: string }>;

/** O intervalo em que a lista aberta e à vista se carrega de novo sozinha */
export const ATUALIZAR_LISTA_MS = 60_000;

/** A lista embaixo de uma OS aberta não relê: a OS se atualiza sozinha (os/ficha/usar-os-viva), sem mexer no que está sendo digitado */
function useReleituraDaLista() {
  const rota = useRouter();
  return useMemo(() => ({ refresh: () => { if (!document.querySelector("[data-painel-os]")) rota.refresh(); } }), [rota]);
}

/**
 * A lista se atualiza sozinha (por isso o alto não tem botão Atualizar): a cada minuto enquanto a aba está à vista e
 * assim que a pessoa volta para a aba. `router.refresh()` relê só os dados do servidor: busca, filtros, seleção e
 * rolagem ficam como estão. Sem internet não relê: a lista fica como está, com a faixa "Sem conexão desde…" no alto.
 */
export function useAtualizarSozinha(ligado = true, intervalo = ATUALIZAR_LISTA_MS) {
  const roteador = useReleituraDaLista();
  useEffect(() => {
    if (!ligado) return;
    let ultima = Date.now(), vivo = true;
    const atualizar = async () => {
      if (document.visibilityState !== "visible") return;
      ultima = Date.now();
      if (await conferirConexao() && vivo) roteador.refresh();
    };
    const t = setInterval(atualizar, intervalo);
    // Volta para a aba: relê na hora se passou um tempo (trocar de aba e voltar logo não recarrega)
    const aoVoltar = () => { if (document.visibilityState === "visible" && Date.now() - ultima > intervalo / 2) void atualizar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { vivo = false; clearInterval(t); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [ligado, intervalo, roteador]);
}

/** Onde abrem os campos escolhidos em "Mais filtros": embaixo da linha do cabeçalho, na largura toda */
const LugarDosCampos = createContext<HTMLElement | null>(null);
export const useLugarDosCampos = () => useContext(LugarDosCampos);

/** A linha da busca fora do cabeçalho (as abas de Clientes, por exemplo): os campos de "Mais filtros" abrem embaixo dela */
export function LinhaComFiltros({ children }: { children: ReactNode }) {
  const [lugar, setLugar] = useState<HTMLElement | null>(null);
  return (
    <>
      <LugarDosCampos.Provider value={lugar}>{children}</LugarDosCampos.Provider>
      <div ref={setLugar} className="empty:hidden print:hidden" data-lugar-campos />
    </>
  );
}

/**
 * O CABEÇALHO PADRÃO DAS LISTAS (uma linha só, como no Field):
 *   Operacional (Field):    Título  [total]  [Pesquisar…]                 [Filtrar] [Mais opções] [Novo X | ⌄]
 *   Demais (Conta Azul):    Título  [total]  [Pesquisar…] [Mais filtros ⌄]          [Mais opções] [Novo X | ⌄]
 * A busca é compacta e fica na mesma linha; no celular ela desce para a linha de baixo, com a largura toda.
 * Os filtros aplicados (FiltrosAplicados) e os contadores (ContadoresLista) ficam fora daqui: a lista começa logo
 * abaixo. Sem botão Atualizar: a lista se atualiza sozinha (useAtualizarSozinha).
 */
export function CabecalhoLista({ titulo, tituloCurto, voltar, ajuda, total, carregando, busca, filtros, maisFiltros, maisAcoes, novo, atualizarSozinha = true, className, larguraBusca = "sm:w-64 xl:w-80" }: {
  titulo: string;
  /** O título do celular, quando o inteiro empurra os botões para a linha de baixo */
  tituloCurto?: string;
  /** Página aberta de dentro de outra: a seta para ela, antes do título */
  voltar?: string;
  /** O ⓘ ao lado do título (Dica): o que a lista mostra, sem parágrafo na tela */
  ajuda?: ReactNode;
  /** O total de registros com os filtros de agora */
  total?: number;
  /** A lista está recarregando (troca de filtro, busca) */
  carregando?: boolean;
  /** O campo de busca (CampoBusca) */
  busca?: ReactNode;
  /** No operacional: o botão Filtrar (BotaoFiltros, components/listagem/filtros-lista) */
  filtros?: ReactNode;
  /** Nas listas que seguem o Conta Azul: o Mais filtros (components/listagem/mais-filtros), ao lado da busca */
  maisFiltros?: ReactNode;
  /** O menu Mais opções (MaisAcoes) */
  maisAcoes?: ReactNode;
  /** O botão primário Novo X (BotaoNovo) */
  novo?: ReactNode;
  atualizarSozinha?: boolean;
  className?: string;
  /** Largura da busca (numa gaveta, mais estreita, para o topo caber numa linha) */
  larguraBusca?: string;
}) {
  useAtualizarSozinha(atualizarSozinha);
  const [lugar, setLugar] = useState<HTMLElement | null>(null);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)} data-cabecalho-lista>
      <div className="flex items-center gap-2 min-w-0">
        {voltar && (
          <Link href={voltar} aria-label="Voltar" data-voltar className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-white hover:text-acento sm:size-9 print:hidden">
            <ChevronLeft className="w-5 h-5" aria-hidden />
          </Link>
        )}
        <h1 className="page-title truncate">{tituloCurto ? <><span className="max-sm:hidden">{titulo}</span><span className="sm:hidden">{tituloCurto}</span></> : titulo}</h1>
        {ajuda}
        {total != null && (
          <span className="text-xs font-semibold text-ink-muted bg-surface-alt border border-surface-border px-2.5 py-1 rounded-full tabular-nums" data-total-lista>
            {total.toLocaleString("pt-BR")}
          </span>
        )}
        {carregando && <Loader2 className="w-4 h-4 text-primary-500 animate-spin" aria-label="Carregando" />}
      </div>
      {(busca || maisFiltros) && (
        <div className="order-1 basis-full sm:order-none sm:basis-auto flex max-sm:flex-wrap items-center gap-2 min-w-0">
          {busca && <div className={cn("flex-1 sm:flex-none min-w-0", larguraBusca)} data-busca-lista>{busca}</div>}
          <LugarDosCampos.Provider value={lugar}>{maisFiltros}</LugarDosCampos.Provider>
        </div>
      )}
      <div className="ml-auto flex items-center gap-2 print:hidden">
        {filtros}
        {maisAcoes}
        {novo}
      </div>
      {maisFiltros && <div ref={setLugar} className="order-2 basis-full empty:hidden" data-lugar-campos />}
    </div>
  );
}

/** Uma ação do menu Mais opções (ou uma opção do Novo): link, download ou clique */
export interface AcaoLista {
  id: string;
  rotulo: string;
  icone: Icone;
  href?: string;
  /** O link baixa um arquivo (Exportar para o Excel) */
  download?: boolean;
  onClick?: () => void;
  /** Atributos data-* (os testes de cada tela) */
  dados?: Record<`data-${string}`, string | boolean>;
  /** Começa um grupo novo no menu (linha antes) */
  separar?: boolean;
  /** O porquê de estar desligada (sem isso, a ação está ativa) */
  desabilitado?: string | null;
}

function ItensAcoes({ acoes, fechar }: { acoes: AcaoLista[]; fechar: () => void }) {
  return (
    <>
      {acoes.map((a, i) => (
        <div key={a.id} role="none">
          {a.separar && i > 0 && <SeparadorMenu />}
          <ItemMenu
            id={a.id} icone={a.icone} href={a.href} download={a.download} dados={a.dados}
            desabilitado={!!a.desabilitado} motivo={a.desabilitado}
            onClick={() => { fechar(); a.onClick?.(); }}
          >
            {a.rotulo}
          </ItemMenu>
        </div>
      ))}
    </>
  );
}

export const BOTAO_SECUNDARIO = "inline-flex items-center max-lg:justify-center gap-1.5 h-9 max-lg:min-h-11 max-lg:min-w-11 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt";

/** Um botão do topo da lista; com `opcoes`, abre um menu ("Importar ▾") */
export interface BotaoDoTopo extends AcaoLista { opcoes?: AcaoLista[] }

/** As ações dos botões do topo em lista plana: no celular, onde os botões não cabem, elas vão para o Mais opções */
export const acoesDosBotoes = (botoes: BotaoDoTopo[]): AcaoLista[] => botoes.flatMap((b) => b.opcoes ?? [b]);

/**
 * Os botões do topo como no Conta Azul (Importar, Imprimir, Exportar): à vista no computador, na linha do título. No
 * celular somem e as mesmas ações entram no Mais opções (`soCelular`).
 */
export function BotoesTopo({ botoes }: { botoes: BotaoDoTopo[] }) {
  if (!botoes.length) return null;
  return (
    <div className="hidden md:flex items-center gap-2 print:hidden" data-botoes-topo>
      {botoes.map(({ icone: Icone, ...b }) => {
        const conteudo = <><Icone className="w-4 h-4" aria-hidden /> {b.rotulo}</>;
        if (b.opcoes) {
          return b.opcoes.length ? (
            <MenuAcoes key={b.id} rotulo={b.rotulo} largura="min-w-56" classeGatilho={BOTAO_SECUNDARIO} dadosGatilho={{ "data-botao-topo": b.id }}
              gatilho={<>{conteudo}<ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}>
              {(fechar) => <ItensAcoes acoes={b.opcoes!} fechar={fechar} />}
            </MenuAcoes>
          ) : null;
        }
        return b.href
          ? <a key={b.id} href={b.href} download={b.download || undefined} className={BOTAO_SECUNDARIO} data-botao-topo={b.id} {...b.dados}>{conteudo}</a>
          : <button key={b.id} type="button" onClick={b.onClick} disabled={!!b.desabilitado} title={b.desabilitado ?? undefined} className={cn(BOTAO_SECUNDARIO, "disabled:opacity-60")} data-botao-topo={b.id} {...b.dados}>{conteudo}</button>;
      })}
    </div>
  );
}

/**
 * O botão Mais opções (Importar planilha, Exportar para o Excel, QR Codes…). Sem ação, não aparece. `soCelular`: as ações
 * que no computador já são botões do topo (BotoesTopo).
 */
export function MaisAcoes({ acoes, rotulo = "Mais opções", soCelular = [] }: { acoes: AcaoLista[]; rotulo?: string; soCelular?: AcaoLista[] }) {
  if (!acoes.length && !soCelular.length) return null;
  if (soCelular.length) {
    return (
      <>
        <div className="md:hidden"><MaisAcoes rotulo={rotulo} acoes={[...soCelular, ...acoes]} /></div>
        {acoes.length > 0 && <div className="hidden md:block"><MaisAcoes rotulo={rotulo} acoes={acoes} /></div>}
      </>
    );
  }
  return (
    <MenuAcoes
      rotulo={rotulo} largura="min-w-56"
      gatilho={<><MoreHorizontal className="w-4 h-4" aria-hidden /><span className="hidden lg:inline">{rotulo}</span></>}
      classeGatilho={BOTAO_SECUNDARIO} dadosGatilho={{ "data-mais-acoes": "" }}
    >
      {(fechar) => <ItensAcoes acoes={acoes} fechar={fechar} />}
    </MenuAcoes>
  );
}

/**
 * O botão primário "Novo X". Com `opcoes`, vira botão dividido: o clique no texto cria do jeito de sempre e a seta abre
 * os outros jeitos (ex.: "Por foto" em Equipamentos).
 */
export function BotaoNovo({ rotulo, curto = "Novo", href, onClick, opcoes = [], dados }: {
  /** "Novo equipamento" (no celular fica só "Novo") */
  rotulo: string;
  /** O texto do celular, quando a lista tem mais de um botão de criar */
  curto?: string;
  href?: string;
  onClick?: () => void;
  opcoes?: AcaoLista[];
  dados?: Record<`data-${string}`, string | boolean>;
}) {
  // Somente leitura (contador, conta em encerramento): nada se cria, em nenhuma lista. O servidor recusa de qualquer jeito
  const { somenteLeitura } = usePermissoes();
  if (somenteLeitura) return null;
  const [classePrincipal, conteudo] = [
    cn("btn-primary shrink-0 h-9 py-0", opcoes.length > 0 && "rounded-r-none"),
    <><Plus className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">{rotulo}</span><span className="sm:hidden">{curto}</span></>,
  ];
  const principal = href
    ? <Link href={href} className={classePrincipal} title={rotulo} {...dados}>{conteudo}</Link>
    : <button type="button" onClick={onClick} className={classePrincipal} title={rotulo} {...dados}>{conteudo}</button>;
  if (!opcoes.length) return principal;
  return (
    <div className="inline-flex items-stretch shrink-0" data-botao-novo-dividido>
      {principal}
      <MenuAcoes
        rotulo={`Outros jeitos de ${rotulo.charAt(0).toLowerCase()}${rotulo.slice(1)}`} largura="min-w-56"
        gatilho={<ChevronDown className="w-4 h-4" aria-hidden />}
        classeGatilho="btn-primary h-9 py-0 px-2 rounded-l-none border-l border-white/30" dadosGatilho={{ "data-novo-opcoes": "" }}
      >
        {(fechar) => <ItensAcoes acoes={opcoes} fechar={fechar} />}
      </MenuAcoes>
    </div>
  );
}

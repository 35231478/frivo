"use client";

/**
 * A13 — PRIMEIRO ACESSO GUIADO no app do técnico (segunda rodada, item 6). Regras em lib/tecnico/primeiro-acesso.
 *
 *  - `ProvedorPrimeiroAcesso`: junta o que o servidor sabe (props da página: só marcas), o que o aparelho guardou
 *    (IndexedDB) e o que o aparelho diz agora (permissões, notificações, instalação) numa lista só, com a situação de
 *    cada item. Também diz se há atividade em andamento no aparelho (a mesma leitura das OS simultâneas).
 *  - `GuiaPrimeiroAcesso`: o passo a passo, só com o que falta, no lugar do Meu dia (a casca decide quando).
 *  - `TelaPrimeiroAcesso`: Perfil › Primeiro acesso, a situação de cada item; tocar abre o passo dele.
 *
 * UM JEITO SÓ: cada passo usa o que já existe — a assinatura é a "Minha assinatura" do Perfil; a foto, a mesma rota
 * e o mesmo recorte de "Meus dados"; as notificações e a instalação, as mesmas funções de Perfil › Avisos (P-02: são o
 * único pedido de instalar e ativar; o cartão dos primeiros dias saiu do Meu dia);
 * os dados de pagamento, a mesma tela só leitura; "Avisar o escritório" é uma mensagem no chat (a fila de sempre,
 * sem OS). A senha provisória já é trocada antes de o app abrir (lib/acesso/troca-obrigatoria).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Bell, Camera, ChevronRight, Download, KeyRound, Landmark, Loader2, MapPin, PenLine, RefreshCw, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { registrarVoltar } from "@/components/ui/camadas";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { cn } from "@/lib/utils";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO, CARTAO, GrupoApp, PILHA, TITULO_TELA, TopoSubtela } from "@/components/tecnico/grade";
import { MinhaAssinatura } from "@/components/tecnico/minha-assinatura";
import { DadosPagamentoApp } from "@/components/tecnico/dados-pagamento-app";
import { leituraDoAparelho } from "@/components/tecnico/simultaneas";
import { redimensionar } from "@/components/perfil/perfil-client";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { permissaoLocalizacao, posicaoAtual } from "@/lib/tecnico/geo";
import { appInstalado, ativarNesteAparelho, estadoDoAparelho, type EstadoPush } from "@/lib/push";
import { TEXTO_PASSO } from "@/lib/tecnico/primeiros-dias";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";
import { exigeNoAparelho, modoNoAparelho } from "@/lib/tecnico/localizacao-modo";
import { baixarMeuDia } from "@/lib/tecnico/saiu-do-dia";
import { chaveDiaBR } from "@/lib/fuso";
import {
  AVISO_MIN, CHAVE_PRIMEIRO_ACESSO, PORQUE_PASSO, PRIMEIRO_ACESSO_VAZIO, REGRAS_PRIMEIRO_ACESSO_PADRAO, ROTULO_ITEM, ROTULO_SITUACAO, TITULO_PASSO,
  avisoDaPermissao, contadorDoGuia, linhasLgpd, listaPrimeiroAcesso, mensagemAoEscritorio, MSG_SEM_PIX, passosDoGuia, resumoDoPerfil, situacaoDaPermissao, situacaoDasNotificacoes, textoLgpd, versaoLgpd,
  type EntradaLgpd, type GuardadoPrimeiroAcesso, type ItemNaLista, type ItemPrimeiroAcesso, type PrimeiroAcessoServidor, type RegrasPrimeiroAcesso,
  type SituacaoItem,
} from "@/lib/tecnico/primeiro-acesso";

interface EventoInstalar extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

type EstadoPermissao = PermissionState | "indisponivel" | "sem-suporte";
interface Aparelho { localizacao: EstadoPermissao; camera: EstadoPermissao; push: EstadoPush; instalado: boolean }

/** A permissão da câmera (sem a API de câmera: sem suporte; sem a Permissions API para câmera: indisponível) */
export async function permissaoCamera(): Promise<EstadoPermissao> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return "sem-suporte";
  if (!("permissions" in navigator) || !navigator.permissions?.query) return "indisponivel";
  try {
    return (await navigator.permissions.query({ name: "camera" as PermissionName })).state;
  } catch {
    return "indisponivel";
  }
}

async function lerAparelho(): Promise<Aparelho> {
  const semGps = typeof navigator === "undefined" || !navigator.geolocation;
  const [localizacao, camera, push] = await Promise.all([
    semGps ? Promise.resolve<EstadoPermissao>("sem-suporte") : permissaoLocalizacao(),
    permissaoCamera(),
    estadoDoAparelho().catch((): EstadoPush => ({ situacao: "desligado" })),
  ]);
  return { localizacao, camera, push, instalado: appInstalado() };
}

const iphone = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

interface Contexto {
  regras: RegrasPrimeiroAcesso;
  servidor: PrimeiroAcessoServidor;
  /** Todos os itens desta pessoa, com a situação (null = ainda lendo o aparelho) */
  lista: ItemNaLista[] | null;
  /** Os passos que o guia mostra agora */
  passos: ItemNaLista[];
  /** QA-14: o "N de M" do guia (o total fica guardado no aparelho) */
  contador: { n: number; total: number };
  /** Há atividade em andamento (sem pausa) no aparelho? null = ainda lendo */
  emAndamento: boolean | null;
  aparelho: Aparelho | null;
  entradaLgpd: EntradaLgpd;
  /** Guarda no aparelho (feito, permissão dada, "Agora não") */
  marcar: (m: Partial<GuardadoPrimeiroAcesso>) => Promise<void>;
  /** "Agora não" num recomendado (guardado no aparelho) */
  dispensar: (item: ItemPrimeiroAcesso) => Promise<void>;
  /** "Fazer depois" num obrigatório que precisava de sinal (só nesta abertura do app) */
  adiar: (item: ItemPrimeiroAcesso) => void;
  /** Lê de novo o aparelho (depois de permitir, ou ao voltar das configurações do celular) */
  reler: () => void;
  /** Registro que vai ao servidor (fila sem OS); com `aviso`, também a mensagem ao escritório no chat */
  registrar: (r: { item: "DADOS" | "PIX" | "LGPD"; resultado: "CONFERIDO" | "AVISOU" | "CIENTE"; versao?: string; texto?: string }) => Promise<string | null>;
  /** O pedido de instalação do navegador (Android/Chrome), quando ele ofereceu */
  instalar: (() => Promise<void>) | null;
  /** Perfil › Primeiro acesso: o passo aberto (o topo da tela volta para a lista, não para o Perfil) */
  passoAberto: ItemPrimeiroAcesso | null;
  abrirPasso: (item: ItemPrimeiroAcesso | null) => void;
}

const Ctx = createContext<Contexto | null>(null);

/** O contexto do primeiro acesso (null fora do provedor: peças soltas e testes antigos não mudam) */
export function usePrimeiroAcesso(): Contexto | null {
  return useContext(Ctx);
}

export function ProvedorPrimeiroAcesso({ servidor, children }: { servidor?: PrimeiroAcessoServidor | null; children: React.ReactNode }) {
  const { motor, config, usuario, avatar, estado } = useTecnico();
  const regras = config.primeiroAcesso ?? REGRAS_PRIMEIRO_ACESSO_PADRAO;
  const srv = servidor ?? PRIMEIRO_ACESSO_VAZIO;
  const ativo = regras.ativo && !!servidor;
  const [guardado, setGuardado] = useState<GuardadoPrimeiroAcesso | null>(null);
  const [aparelho, setAparelho] = useState<Aparelho | null>(null);
  const [adiados, setAdiados] = useState<string[]>([]);
  const [emAndamento, setEmAndamento] = useState<boolean | null>(null);
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [leitura, setLeitura] = useState(0);
  const reler = useCallback(() => setLeitura((n) => n + 1), []);
  const [passoAberto, abrirPasso] = useState<ItemPrimeiroAcesso | null>(null);

  // O que o aparelho guardou
  useEffect(() => {
    if (!motor || !ativo) return;
    let vivo = true;
    void motor.banco.ler<GuardadoPrimeiroAcesso>(CHAVE_PRIMEIRO_ACESSO).catch(() => null).then((g) => { if (vivo) setGuardado(g ?? {}); });
    return () => { vivo = false; };
  }, [motor, ativo]);

  // O que o aparelho diz agora; de novo quando o app volta à frente (a pessoa foi liberar nas configurações)
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    void lerAparelho().then((a) => { if (vivo) setAparelho(a); });
    const aoMostrar = () => { if (document.visibilityState === "visible") reler(); };
    document.addEventListener("visibilitychange", aoMostrar);
    return () => { vivo = false; document.removeEventListener("visibilitychange", aoMostrar); };
  }, [ativo, leitura, reler]);

  // O pedido de instalação do navegador chega uma vez, cedo: guardado aqui para o passo "Instale o app"
  useEffect(() => {
    if (!ativo) return;
    const aoPrompt = (e: Event) => { e.preventDefault(); setEvento(e as EventoInstalar); };
    const aoInstalar = () => reler();
    window.addEventListener("beforeinstallprompt", aoPrompt);
    window.addEventListener("appinstalled", aoInstalar);
    return () => { window.removeEventListener("beforeinstallprompt", aoPrompt); window.removeEventListener("appinstalled", aoInstalar); };
  }, [ativo, reler]);

  // Atividade em andamento no aparelho (a mesma leitura das OS simultâneas). Sem a lista do dia ainda e com sinal, ela
  // é baixada antes de decidir: o guia nunca abre por cima de quem tem serviço começado no servidor. Uma descida só (as
  // leituras seguintes esperam a mesma); com sinal e ainda sem a lista (o servidor não respondeu), não se sabe: espera.
  const baixando = useRef<Promise<unknown> | null>(null);
  useEffect(() => {
    if (!motor || !ativo) return;
    let vivo = true;
    void (async () => {
      const temLista = async () => !!(await motor.banco.ler("meuDia").catch(() => null));
      const comSinal = typeof navigator === "undefined" || navigator.onLine !== false;
      if (!(await temLista()) && comSinal) {
        baixando.current ??= baixarMeuDia(motor, () => chaveDiaBR(new Date())).catch(() => null);
        await baixando.current;
      }
      const r = await leituraDoAparelho(motor).catch(() => null);
      const semSaber = !r || (comSinal && !(await temLista()));
      if (vivo) setEmAndamento(semSaber ? null : r.ocupadas.length > 0);
    })();
    return () => { vivo = false; };
  }, [motor, ativo, estado.versao, leitura]);

  // QA-48: cada marcação junta na ÚLTIMA versão guardada (não na da tela que chamou). Antes, o passo que terminava
  // logo depois de o guia fixar o total ("1 de 8") gravava por cima a cópia antiga, sem o total, e o contador
  // recomeçava ("1 de 6")
  const ultimo = useRef<GuardadoPrimeiroAcesso | null>(null);
  ultimo.current = guardado;
  const marcar = useCallback(async (m: Partial<GuardadoPrimeiroAcesso>) => {
    const novo = { ...(ultimo.current ?? {}), ...m };
    ultimo.current = novo;
    setGuardado(novo);
    await motor?.banco.gravar(CHAVE_PRIMEIRO_ACESSO, novo).catch(() => {});
  }, [motor]);

  // P-02: o cartão dos primeiros dias saiu do Meu dia; o "Agora não" só tira o item do guia (antes ia também para ele)
  const dispensar = useCallback(async (item: ItemPrimeiroAcesso) => {
    await marcar({ dispensados: [...new Set([...(ultimo.current?.dispensados ?? []), item])] });
  }, [marcar]);

  const adiar = useCallback((item: ItemPrimeiroAcesso) => setAdiados((a) => [...new Set([...a, item])]), []);

  const entradaLgpd: EntradaLgpd = useMemo(() => ({
    empresa: usuario.empresaNome, rastrearLocalizacao: modoNoAparelho(config) === "ACOMPANHAR", exigirLocalizacao: exigeNoAparelho(config),
    marcaDaguaCoordenadas: config.marcaDagua && config.marcaDaguaCoordenadas, lancarDespesas: config.lancarDespesas, pix: srv.pixAplica,
    textoEmpresa: regras.textoLgpd,
  }), [usuario.empresaNome, config, srv.pixAplica, regras.textoLgpd]);
  const versao = useMemo(() => versaoLgpd(textoLgpd(entradaLgpd)), [entradaLgpd]);
  const modoLoc = modoNoAparelho(config);

  const registrar = useCallback(async (r: {
    item: "DADOS" | "PIX" | "LGPD"; resultado: "CONFERIDO" | "AVISOU" | "CIENTE"; versao?: string; texto?: string;
    /** O recado pronto (sem o "Conferi... e preciso de correção:" na frente): o do Pix sem dados (MSG_SEM_PIX) */
    mensagem?: string;
  }) => {
    if (!motor) return MSG_SEM_ESPACO;
    try {
      await motor.registrar([
        // "Avisar o escritório": a mensagem vai na conversa do técnico com o escritório (sem OS), pela fila de sempre
        ...(r.resultado === "AVISOU" && r.item !== "LGPD" ? [{ tipo: "comentario" as const, atividadeId: SEM_OS, dados: { clientId: novoClientId(), texto: r.mensagem ?? mensagemAoEscritorio(r.item, r.texto ?? "") } }] : []),
        { tipo: "primeiroAcesso" as const, atividadeId: SEM_OS, dados: { clientId: novoClientId(), item: r.item, resultado: r.resultado, ...(r.versao && { versao: r.versao }), ...(r.texto && { texto: r.texto }) } },
      ]);
    } catch {
      return MSG_SEM_ESPACO; // o aparelho não guardou: nunca finge que registrou
    }
    await marcar(r.item === "DADOS" ? { dados: Date.now() } : r.item === "PIX" ? { pix: Date.now() } : { lgpdVersao: r.versao });
    return null;
  }, [motor, marcar]);

  const instalar = useMemo(() => (evento ? async () => {
    await evento.prompt();
    await evento.userChoice.catch(() => null);
    setEvento(null);
    reler();
  } : null), [evento, reler]);

  const lista = useMemo(() => {
    if (!ativo) return [];
    if (!guardado || !aparelho) return null;
    const g = guardado;
    const s: Partial<Record<ItemPrimeiroAcesso, SituacaoItem>> = {
      dados: srv.dados || g.dados ? "feito" : "falta",
      senha: srv.trocarSenha ? "falta" : "feito",
      assinatura: !srv.temColaborador ? "indisponivel" : srv.assinatura || g.assinatura ? "feito" : "falta",
      localizacao: situacaoDaPermissao(aparelho.localizacao, !!g.localizacao),
      camera: situacaoDaPermissao(aparelho.camera, !!g.camera),
      lgpd: srv.lgpdVersao === versao || g.lgpdVersao === versao ? "feito" : "falta",
      pix: srv.pix || g.pix ? "feito" : "falta",
      notificacoes: situacaoDasNotificacoes(aparelho.push.situacao),
      instalar: aparelho.instalado ? "feito" : "falta",
      foto: avatar ? "feito" : "falta",
    };
    // P-01: a localização só entra quando a empresa usa (e obrigatória só no "Acompanhar no mapa")
    return listaPrimeiroAcesso(regras, s, { pix: srv.pixAplica, localizacao: modoLoc });
  }, [ativo, guardado, aparelho, srv, versao, avatar, regras, modoLoc]);

  const passos = useMemo(() => (lista ? passosDoGuia(lista, { dispensados: guardado?.dispensados, adiados }) : []), [lista, guardado?.dispensados, adiados]);

  // QA-14: o total do "N de M" fica no aparelho, fixado na primeira abertura do guia (antes vivia na tela do guia e
  // recomeçava a cada montagem: "1 de 7", "1 de 6", "1 de 5"). Terminado o guia, sai (um item novo depois começa do 1)
  const contador = useMemo(() => contadorDoGuia(guardado?.totalGuia, passos.length), [guardado?.totalGuia, passos.length]);
  useEffect(() => {
    if (!lista || !guardado) return;
    if (passos.length && contador.total !== guardado.totalGuia) void marcar({ totalGuia: contador.total });
    else if (!passos.length && !adiados.length && guardado.totalGuia !== undefined) void marcar({ totalGuia: undefined });
  }, [lista, guardado, passos.length, adiados.length, contador.total, marcar]);

  const valor = useMemo<Contexto>(() => ({
    regras: { ...regras, ativo }, servidor: srv, lista, passos, contador, emAndamento, aparelho, entradaLgpd, marcar, dispensar, adiar, reler, registrar, instalar,
    passoAberto, abrirPasso,
  }), [regras, ativo, srv, lista, passos, contador, emAndamento, aparelho, entradaLgpd, marcar, dispensar, adiar, reler, registrar, instalar, passoAberto]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/* ───────── o guia ───────── */

const ICONE: Record<ItemPrimeiroAcesso, LucideIcon> = {
  dados: UserRound, senha: KeyRound, assinatura: PenLine, localizacao: MapPin, camera: Camera, lgpd: ShieldCheck, pix: Landmark,
  notificacoes: Bell, instalar: Download, foto: UserRound,
};
/** Os passos que precisam do servidor na hora (sem sinal, o obrigatório pode ficar para depois) */
const PRECISA_DE_SINAL: ReadonlySet<ItemPrimeiroAcesso> = new Set(["dados", "assinatura", "pix", "foto", "notificacoes"]);

const BOTAO_DISCRETO = "w-full min-h-[44px] text-sm font-semibold text-ink-muted inline-flex items-center justify-center touch-target";

function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  useEffect(() => {
    const sim = () => setOnline(true), nao = () => setOnline(false);
    window.addEventListener("online", sim);
    window.addEventListener("offline", nao);
    return () => { window.removeEventListener("online", sim); window.removeEventListener("offline", nao); };
  }, []);
  return online;
}

/**
 * O GUIA: um passo por vez, só o que falta (obrigatórios primeiro). O recomendado tem "Agora não"; o obrigatório não,
 * a não ser que precise de sinal e não haja ("Fazer depois", só nesta abertura). `rodape`: as saídas da trava
 * (Sincronização e Sair), as mesmas das outras travas.
 */
export function GuiaPrimeiroAcesso({ rodape }: { rodape?: React.ReactNode }) {
  const pa = usePrimeiroAcesso();
  const online = useOnline();
  const [falhou, setFalhou] = useState<ItemPrimeiroAcesso | null>(null);
  // QA-14: o total vem do provedor, guardado no aparelho: não muda entre as telas nem ao reabrir o app
  const passos = pa?.passos ?? [];
  if (!pa || !passos.length) return null;
  const atual = passos[0];
  const { n, total } = pa.contador;
  const podeDepois = atual.modo === "OBRIGATORIO" && PRECISA_DE_SINAL.has(atual.item) && (!online || falhou === atual.item);
  return (
    <div className="space-y-4 pb-2" data-guia-primeiro-acesso data-passo={atual.item}>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-ink-muted" data-rotulo-guia>Primeiro acesso</span>
          <span className="font-semibold text-ink tabular-nums" data-contador-guia>{n} de {total}</span>
        </div>
        <div className="h-1.5 rounded-full bg-surface-linha overflow-hidden" aria-hidden>
          <div className="h-full rounded-full bg-acento transition-[width]" style={{ width: `${Math.round(((n - 1) / total) * 100)}%` }} />
        </div>
      </div>
      <h1 className={cn(TITULO_TELA, "flex items-center gap-2")} data-titulo-passo>
        {TITULO_PASSO[atual.item]}
        <Dica texto={porqueDoPasso(atual.item, atual.situacao)} rotulo={TITULO_PASSO[atual.item]} lado="esquerda" />
      </h1>
      <PassoPrimeiroAcesso key={atual.item} item={atual.item} situacao={atual.situacao} aoFalhar={() => setFalhou(atual.item)} />
      {atual.modo === "RECOMENDADO" && (
        <button type="button" onClick={() => void pa.dispensar(atual.item)} className={BOTAO_DISCRETO} data-agora-nao>Agora não</button>
      )}
      {podeDepois && (
        <button type="button" onClick={() => pa.adiar(atual.item)} className={BOTAO_DISCRETO} data-fazer-depois>Fazer quando tiver sinal</button>
      )}
      {rodape}
    </div>
  );
}

/* ───────── cada passo (o mesmo no guia e no Perfil) ───────── */

export function PassoPrimeiroAcesso({ item, situacao, aoFalhar }: { item: ItemPrimeiroAcesso; situacao: SituacaoItem; aoFalhar?: () => void }) {
  switch (item) {
    case "dados": return <PassoConferir item="DADOS" situacao={situacao} aoFalhar={aoFalhar} />;
    case "pix": return <PassoConferir item="PIX" situacao={situacao} aoFalhar={aoFalhar} />;
    case "senha": return <PassoSenha situacao={situacao} />;
    case "assinatura": return <PassoAssinatura />;
    case "localizacao": return <PassoPermissao tipo="localizacao" situacao={situacao} />;
    case "camera": return <PassoPermissao tipo="camera" situacao={situacao} />;
    case "lgpd": return <PassoLgpd situacao={situacao} />;
    case "notificacoes": return <PassoNotificacoes aoFalhar={aoFalhar} />;
    case "instalar": return <PassoInstalar situacao={situacao} />;
    case "foto": return <PassoFoto aoFalhar={aoFalhar} />;
  }
}

/** Uma linha de rótulo e valor (o mesmo desenho da conferência e da LGPD) */
function LinhaRotulo({ rotulo, valor, ...dados }: { rotulo: string; valor: React.ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <div className="px-4 py-2.5 flex gap-3 text-sm" {...dados}>
      <span className="w-24 shrink-0 font-semibold text-ink-muted">{rotulo}</span>
      <span className="min-w-0 flex-1 text-ink break-words">{valor}</span>
    </div>
  );
}

/** O ponto verde do "feito" (cor só para estado: o mesmo ponto da lista do Perfil) */
const PONTO_FEITO = <span className="w-2 h-2 shrink-0 rounded-full bg-success-600" aria-hidden />;

/** A situação feita, em uma linha (o ponto verde e o rótulo) */
function Feito({ texto, ...dados }: { texto: string } & Record<`data-${string}`, string | undefined>) {
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-ink" {...dados}>
      {PONTO_FEITO} {texto}
    </p>
  );
}

/** Uma linha de situação (rótulo à esquerda, situação à direita, o (i) quando há o que explicar), sem ícone de enfeite */
function LinhaSituacao({ rotulo, situacao, texto, dica, ...dados }: {
  rotulo: string; situacao: SituacaoItem; texto: string; dica?: { rotulo: string; texto: string } | null;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <section className={cn(CARTAO, "px-4 min-h-[56px] flex items-center gap-3")} {...dados}>
      <span className="min-w-0 flex-1 font-semibold text-ink">{rotulo}</span>
      <span className={cn("text-sm font-semibold inline-flex items-center gap-1.5", situacao === "bloqueado" ? "text-atrasado-texto" : situacao === "feito" ? "text-ink" : "text-ink-muted")}>
        {situacao === "feito" && PONTO_FEITO}
        {texto}
        {dica && <Dica rotulo={dica.rotulo} lado="esquerda" texto={dica.texto} />}
      </span>
    </section>
  );
}

/** Conferir os dados do cadastro (ou os de pagamento): só leitura, "Está tudo certo" ou "Avisar o escritório" */
function PassoConferir({ item, situacao, aoFalhar }: { item: "DADOS" | "PIX"; situacao: SituacaoItem; aoFalhar?: () => void }) {
  const pa = usePrimeiroAcesso();
  const [linhas, setLinhas] = useState<{ rotulo: string; valor: string }[] | null>(null);
  const [temDados, setTemDados] = useState<boolean | null | undefined>(undefined);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [avisando, setAvisando] = useState(false);
  const [texto, setTexto] = useState("");
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const falhar = useRef(aoFalhar);
  falhar.current = aoFalhar;

  useEffect(() => {
    if (item !== "DADOS") return;
    let vivo = true;
    setErro(false); setLinhas(null);
    buscarComPrazo("/api/tecnico/primeiro-acesso", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { dados: { rotulo: string; valor: string }[] }) => { if (vivo) setLinhas(d.dados); })
      .catch(() => { if (vivo) { setErro(true); falhar.current?.(); } });
    return () => { vivo = false; };
  }, [item, tentativa]);

  async function gravar(resultado: "CONFERIDO" | "AVISOU", pronto?: string) {
    if (!pa) return;
    if (resultado === "AVISOU" && !pronto && texto.trim().length < AVISO_MIN) { setMsg("Escreva o que precisa ser corrigido."); return; }
    setGravando(true); setMsg(null);
    const e = await pa.registrar({ item, resultado, ...(resultado === "AVISOU" && (pronto ? { texto: pronto, mensagem: pronto } : { texto: texto.trim() })) });
    setGravando(false);
    if (e) { setMsg(e); return; }
    setAvisando(false); setTexto("");
    toast(resultado === "AVISOU" ? "Aviso enviado ao escritório pelo chat." : "Conferido.");
  }

  const carregado = item === "DADOS" ? !!linhas : temDados !== undefined;
  const semDadosPix = item === "PIX" && temDados === false;
  return (
    <div className={PILHA} data-passo-conferir={item}>
      {item === "DADOS" ? (
        erro ? (
          <section className={cn(CARTAO, "p-4 space-y-1")} data-conferir-erro>
            <p className="text-sm text-ink-muted">Sem sinal: os dados não carregaram.</p>
            <button type="button" onClick={() => setTentativa((n) => n + 1)} className="-ml-1 text-sm font-semibold text-primary-700 inline-flex items-center gap-1 px-1 touch-target">
              <RefreshCw className="w-4 h-4" aria-hidden /> Tentar de novo
            </button>
          </section>
        ) : !linhas ? (
          <section className={cn(CARTAO, "p-4")}><Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" /></section>
        ) : (
          <section className={cn(CARTAO, "divide-y divide-surface-border")} data-dados-conferir>
            {linhas.map((l) => <LinhaRotulo key={l.rotulo} rotulo={l.rotulo} valor={l.valor || <span className="text-ink-subtle">Não informado</span>} data-linha-conferir={l.rotulo} />)}
          </section>
        )
      ) : (
        <DadosPagamentoApp aoCarregar={(t) => { setTemDados(t); if (t === null) falhar.current?.(); }} />
      )}
      {situacao === "feito" && <Feito texto="Conferido" data-conferido />}
      {carregado && !avisando && (
        <div className="space-y-2">
          {!semDadosPix && (
            <button type="button" onClick={() => void gravar("CONFERIDO")} disabled={gravando} className={BOTAO_PRINCIPAL} data-esta-certo>Está tudo certo</button>
          )}
          {/* Varredura g1-33: sem dados de Pix, o recado já é sabido: envia na hora, sem o campo para digitar */}
          <button type="button" onClick={() => (semDadosPix ? void gravar("AVISOU", MSG_SEM_PIX) : setAvisando(true))} disabled={gravando}
            className={semDadosPix ? BOTAO_PRINCIPAL : BOTAO_SECUNDARIO} data-avisar-escritorio>
            {semDadosPix && gravando && <Loader2 className="w-5 h-5 animate-spin" aria-hidden />}
            Avisar o escritório
          </button>
        </div>
      )}
      {avisando && (
        <section className={cn(CARTAO, "p-4 space-y-3")} data-aviso-escritorio>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-ink">{item === "PIX" ? "O que precisa mudar no pagamento" : "O que precisa corrigir"}</span>
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={1000} data-texto-aviso data-rascunho={texto ? "" : undefined}
              className="w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-base text-ink focus:outline-none focus:ring-2 focus:ring-acento" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { setAvisando(false); setTexto(""); setMsg(null); }} disabled={gravando} className={BOTAO_SECUNDARIO}>Cancelar</button>
            <button type="button" onClick={() => void gravar("AVISOU")} disabled={gravando} className={BOTAO_PRINCIPAL} data-enviar-aviso>Enviar</button>
          </div>
        </section>
      )}
      {msg && <p role="alert" className="text-sm text-atrasado" data-erro-passo>{msg}</p>}
    </div>
  );
}

/** A senha própria: trocada antes de o app abrir (o sistema exige). Aqui, só a situação e onde trocar de novo */
function PassoSenha({ situacao }: { situacao: SituacaoItem }) {
  return (
    <div className={PILHA} data-passo-senha>
      {/* Varredura g1-35: a situação "falta" neutra, como nos outros passos (âmbar é só prazo e Atenção) */}
      {situacao === "feito" ? <Feito texto="Senha própria em uso" /> : <p className="text-sm font-semibold text-ink" data-senha-pendente>Troca da senha pendente</p>}
      <button type="button" onClick={() => irPara({ ver: "perfil", sec: "dados" })} className={BOTAO_SECUNDARIO} data-trocar-senha>Trocar a senha em Meus dados</button>
    </div>
  );
}

/** A assinatura: a mesma "Minha assinatura" do Perfil (mesma rota, mesmo histórico) */
function PassoAssinatura() {
  const pa = usePrimeiroAcesso();
  return <div data-passo-assinatura><MinhaAssinatura onSalva={() => void pa?.marcar({ assinatura: Date.now() })} /></div>;
}

/** Localização ou câmera: pede a permissão do aparelho uma vez (o próprio navegador pergunta) */
function PassoPermissao({ tipo, situacao }: { tipo: "localizacao" | "camera"; situacao: SituacaoItem }) {
  const pa = usePrimeiroAcesso();
  const [pedindo, setPedindo] = useState(false);
  const [motivo, setMotivo] = useState<string | null>(null);
  const nome = tipo === "localizacao" ? "localização" : "câmera";

  async function permitir() {
    if (!pa) return;
    setPedindo(true); setMotivo(null);
    // G11: o estado ANTES do pedido, para avisar só quando a permissão mudou
    const antes = { estado: await (tipo === "localizacao" ? permissaoLocalizacao() : permissaoCamera()), situacao };
    let ok = false;
    if (tipo === "localizacao") {
      ok = !!(await posicaoAtual(15000));
      if (!ok && (await permissaoLocalizacao()) === "granted") ok = true; // permitiu, mas o GPS ainda não achou posição
      if (!ok) setMotivo("Localização não permitida neste aparelho.");
    } else {
      // Velocidade (g1-09): o módulo da câmera (com o leitor de QR) só carrega aqui, no toque, e não na abertura do app
      const { abrirCamera, causaSemCamera, pararCamera } = await import("@/lib/qr/leitor");
      try { pararCamera(await abrirCamera()); ok = true; } catch (e) { setMotivo(causaSemCamera(e)); }
    }
    if (ok) await pa.marcar(tipo === "localizacao" ? { localizacao: Date.now() } : { camera: Date.now() });
    const aviso = avisoDaPermissao(tipo, antes, ok);
    if (aviso) toast(aviso);
    setPedindo(false);
    pa.reler();
  }

  const rotulo = situacao === "feito" ? "Permitida" : situacao === "bloqueado" ? "Bloqueada" : situacao === "indisponivel" ? "Indisponível" : "Não permitida";
  return (
    <div className={PILHA} data-passo-permissao={tipo}>
      <LinhaSituacao rotulo={tipo === "localizacao" ? "Localização" : "Câmera"} situacao={situacao} texto={rotulo} data-situacao-permissao={situacao}
        dica={situacao === "bloqueado" ? { rotulo: `Como liberar a ${nome}`, texto: `Nas configurações do navegador (ou do celular, em Apps, Frivo), libere a ${nome} para este site e toque em Tentar de novo.` } : null} />
      {situacao !== "feito" && situacao !== "indisponivel" && (
        <button type="button" onClick={() => void permitir()} disabled={pedindo} className={BOTAO_PRINCIPAL} data-permitir={tipo}>
          {pedindo && <Loader2 className="w-5 h-5 animate-spin" aria-hidden />}
          {situacao === "bloqueado" ? "Tentar de novo" : tipo === "localizacao" ? "Permitir localização" : "Permitir câmera"}
        </button>
      )}
      {motivo && situacao !== "feito" && <p role="alert" className="text-sm text-atrasado" data-motivo-permissao>{motivo}</p>}
    </div>
  );
}

/** A ciência da LGPD: o que o app usa, em linhas; "Li e estou ciente" e Confirmar (o texto lido vai junto) */
function PassoLgpd({ situacao }: { situacao: SituacaoItem }) {
  const pa = usePrimeiroAcesso();
  const [ciente, setCiente] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!pa) return null;
  const linhas = linhasLgpd(pa.entradaLgpd);
  async function confirmar() {
    if (!pa) return;
    setGravando(true); setMsg(null);
    const texto = textoLgpd(pa.entradaLgpd);
    const e = await pa.registrar({ item: "LGPD", resultado: "CIENTE", versao: versaoLgpd(texto), texto });
    setGravando(false);
    if (e) setMsg(e);
  }
  return (
    <div className={PILHA} data-passo-lgpd>
      <section className={cn(CARTAO, "divide-y divide-surface-border")} data-linhas-lgpd>
        {linhas.map((l) => <LinhaRotulo key={l.rotulo} rotulo={l.rotulo} valor={l.valor} data-linha-lgpd={l.rotulo} />)}
      </section>
      {situacao === "feito" ? <Feito texto="Ciente" data-lgpd-ciente /> : (
        <>
          <label className={cn(CARTAO, "flex items-center gap-3 px-4 min-h-[56px] cursor-pointer")} data-li-ciente>
            <input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} className="w-5 h-5 accent-acento" />
            <span className="text-base font-semibold text-ink">Li e estou ciente</span>
          </label>
          <button type="button" onClick={() => void confirmar()} disabled={!ciente || gravando} className={BOTAO_PRINCIPAL} data-confirmar-lgpd>Confirmar</button>
        </>
      )}
      {msg && <p role="alert" className="text-sm text-atrasado">{msg}</p>}
    </div>
  );
}

/** Notificações: as mesmas funções de Perfil › Avisos (ativar neste aparelho) */
function PassoNotificacoes({ aoFalhar }: { aoFalhar?: () => void }) {
  const pa = usePrimeiroAcesso();
  const [ocupado, setOcupado] = useState(false);
  const push = pa?.aparelho?.push ?? null;
  if (!pa || !push) return <section className={cn(CARTAO, "p-4")}><Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" /></section>;
  async function ativar() {
    if (push?.situacao !== "inativo" || !pa) return;
    setOcupado(true);
    const erro = await ativarNesteAparelho(push.chave).catch(() => "Não foi possível ativar. Tente de novo.");
    setOcupado(false);
    if (erro) { toast(erro, "erro"); aoFalhar?.(); } else toast("Notificações ativadas neste aparelho.");
    pa.reler();
  }
  const s = situacaoDasNotificacoes(push.situacao);
  const passoPush = push.situacao === "instalar-iphone" ? "instalar-iphone" : push.situacao === "bloqueado" ? "bloqueado" : null;
  return (
    <div className={PILHA} data-passo-notificacoes={push.situacao}>
      <LinhaSituacao rotulo="Notificações" situacao={s}
        texto={push.situacao === "instalar-iphone" ? "Instale o app antes" : s === "feito" ? "Ligadas" : s === "bloqueado" ? "Bloqueadas" : s === "indisponivel" ? "Indisponíveis" : "Desligadas"}
        dica={passoPush ? { rotulo: "Como fazer", texto: TEXTO_PASSO[passoPush] } : null} />
      {push.situacao === "inativo" && <button type="button" onClick={() => void ativar()} disabled={ocupado} className={BOTAO_PRINCIPAL} data-ativar-notificacoes>Ativar</button>}
      {push.situacao === "bloqueado" && <button type="button" onClick={pa.reler} className={BOTAO_SECUNDARIO} data-tentar-notificacoes>Tentar de novo</button>}
    </div>
  );
}

/** Como instalar neste aparelho: no iPhone, o caminho do Safari; nos outros, o menu do navegador */
const comoInstalar = () => (iphone() ? TEXTO_PASSO["instalar-iphone"] : "No menu do navegador (os três pontos), toque em Instalar app ou Adicionar à tela inicial.");

/**
 * O (i) do título do passo: o porquê. Varredura g1-34: no Instalar ainda não feito, o "como instalar" vai junto, no
 * mesmo (i) (antes era um segundo (i) na linha da situação).
 */
function porqueDoPasso(item: ItemPrimeiroAcesso, situacao: SituacaoItem): string {
  return item === "instalar" && situacao !== "feito" ? `${PORQUE_PASSO.instalar} ${comoInstalar()}` : PORQUE_PASSO[item];
}

/** Instalar na tela inicial: o pedido do navegador quando ele oferece; o caminho (Safari ou menu) no (i) do título */
function PassoInstalar({ situacao }: { situacao: SituacaoItem }) {
  const pa = usePrimeiroAcesso();
  if (!pa) return null;
  return (
    <div className={PILHA} data-passo-instalar>
      <LinhaSituacao rotulo="Tela inicial" situacao={situacao} texto={situacao === "feito" ? "Instalado" : "Não instalado"} />
      {situacao !== "feito" && pa.instalar && <button type="button" onClick={() => void pa.instalar?.()} className={BOTAO_PRINCIPAL} data-instalar-app>Instalar</button>}
    </div>
  );
}

/** Foto de perfil: a mesma rota e o mesmo recorte de Meus dados; o topo do app acompanha na hora */
function PassoFoto({ aoFalhar }: { aoFalhar?: () => void }) {
  const { usuario, avatar, definirAvatar } = useTecnico();
  const entrada = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (entrada.current) entrada.current.value = "";
    if (!arquivo) return;
    setMsg(null);
    // As mesmas regras de Meus dados (tipo e tamanho), antes de recortar
    if (!["image/jpeg", "image/png", "image/webp"].includes(arquivo.type)) { setMsg("Use uma imagem JPG ou PNG."); return; }
    if (arquivo.size > 2 * 1024 * 1024) { setMsg("Imagem muito grande. Máximo 2 MB."); return; }
    const imagem = await redimensionar(arquivo).catch(() => null);
    if (!imagem) { setMsg("Não foi possível processar a imagem. Tente de novo."); return; }
    setEnviando(true);
    try {
      const r = await fetch("/api/perfil/avatar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imagem }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setMsg(d?.erro ?? "Não foi possível enviar a foto. Tente de novo."); return; }
      definirAvatar(d.avatar);
      toast("Foto salva.");
    } catch {
      setMsg("Sem sinal: a foto fica para quando o sinal voltar.");
      aoFalhar?.();
    } finally { setEnviando(false); }
  }
  return (
    <div className={PILHA} data-passo-foto>
      <section className={cn(CARTAO, "p-4 flex flex-col items-center gap-3")}>
        <AvatarTecnico nome={usuario.nome} fotoUrl={avatar} size={96} />
        <input ref={entrada} type="file" accept="image/png,image/jpeg,image/webp" onChange={escolher} className="hidden" data-arquivo-foto-guia />
        <button type="button" onClick={() => entrada.current?.click()} disabled={enviando} className={BOTAO_PRINCIPAL} data-escolher-foto>
          {enviando ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden /> : <Camera className="w-5 h-5" aria-hidden />} {avatar ? "Trocar foto" : "Tirar ou escolher foto"}
        </button>
      </section>
      {msg && <p role="alert" className="text-sm text-atrasado" data-erro-foto>{msg}</p>}
    </div>
  );
}

/* ───────── Perfil › Primeiro acesso ───────── */

/** A situação de cada item, como o Perfil mostra (sem cor, a não ser a falha: bloqueado no aparelho) */
function situacaoNaLinha(i: ItemNaLista): { texto: string; alerta: boolean } {
  return { texto: ROTULO_SITUACAO[i.situacao], alerta: i.situacao === "bloqueado" };
}

/** O valor da linha "Primeiro acesso" do Perfil ("Faltam 2", "Completo"); null = a linha não aparece */
export function usePrimeiroAcessoNoPerfil(): { texto: string; alerta: boolean } | null {
  const pa = usePrimeiroAcesso();
  if (!pa || !pa.regras.ativo || !pa.lista) return null;
  return resumoDoPerfil(pa.lista);
}

/**
 * O topo de Perfil › Primeiro acesso (o mesmo TopoSubtela das outras seções): na lista, volta ao Perfil; com um passo
 * aberto, o título é o do passo (com o porquê no (i)) e o voltar leva de volta à lista. Um voltar só na tela.
 */
export function TopoPrimeiroAcesso({ onVoltar }: { onVoltar: () => void }) {
  const pa = usePrimeiroAcesso();
  const aberto = pa?.passoAberto ?? null;
  if (!pa || !aberto) return <TopoSubtela voltar="Perfil" onVoltar={onVoltar} titulo={ROTULO_SECAO_PERFIL} />;
  return (
    <TopoSubtela voltar={ROTULO_SECAO_PERFIL} onVoltar={() => pa.abrirPasso(null)} titulo={TITULO_PASSO[aberto]}
      extra={<Dica texto={porqueDoPasso(aberto, pa.lista?.find((i) => i.item === aberto)?.situacao ?? "falta")} rotulo={TITULO_PASSO[aberto]} lado="esquerda" />} />
  );
}
const ROTULO_SECAO_PERFIL = "Primeiro acesso";

/**
 * Perfil › Primeiro acesso: os itens em dois grupos (Obrigatórios e Recomendados), cada um com a situação à direita.
 * Tocar abre o passo dele no lugar da lista; o voltar do topo (e o do aparelho) volta à lista.
 */
export function TelaPrimeiroAcesso() {
  const pa = usePrimeiroAcesso();
  const aberto = pa?.passoAberto ?? null;
  const abrirPasso = pa?.abrirPasso;
  // D15: o voltar do aparelho fecha o passo aberto (volta à lista)
  useEffect(() => (aberto && abrirPasso ? registrarVoltar({ fechar: () => abrirPasso(null) }) : undefined), [aberto, abrirPasso]);
  // Saiu da tela (Perfil, outra aba): o passo aberto fecha junto
  useEffect(() => () => abrirPasso?.(null), [abrirPasso]);
  if (!pa || !pa.lista) return <section className={cn(CARTAO, "p-4")}><Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" /></section>;
  const item = aberto ? pa.lista.find((i) => i.item === aberto) : null;
  if (item) {
    return (
      <div className={PILHA} data-primeiro-acesso-passo={item.item}>
        <PassoPrimeiroAcesso item={item.item} situacao={item.situacao} />
      </div>
    );
  }
  const grupos = [
    { titulo: "Obrigatórios", itens: pa.lista.filter((i) => i.modo === "OBRIGATORIO") },
    { titulo: "Recomendados", itens: pa.lista.filter((i) => i.modo === "RECOMENDADO") },
  ];
  return (
    <div className="space-y-5" data-tela-primeiro-acesso>
      {grupos.map((g) => (
        <GrupoApp key={g.titulo} titulo={g.titulo} data-grupo-primeiro-acesso={g.titulo}>
          {g.itens.map((i) => {
            const s = situacaoNaLinha(i);
            const Icone = ICONE[i.item];
            return (
              <button key={i.item} type="button" onClick={() => pa.abrirPasso(i.item)} data-item-primeiro-acesso={i.item} data-situacao={i.situacao}
                className="w-full min-h-[56px] px-4 py-2 flex items-center gap-3 text-left active:bg-surface-alt touch-target">
                <Icone className={cn("w-5 h-5 shrink-0", s.alerta ? "text-atrasado-texto" : "text-ink-muted")} aria-hidden />
                <span className={cn("min-w-0 flex-1 font-semibold truncate", s.alerta ? "text-atrasado-texto" : "text-ink")}>{ROTULO_ITEM[i.item]}</span>
                <span className={cn("shrink-0 text-sm font-semibold inline-flex items-center gap-1.5", s.alerta ? "text-atrasado-texto" : i.situacao === "feito" ? "text-ink" : "text-ink-muted")} data-situacao-item>
                  {i.situacao === "feito" && <span className="w-2 h-2 rounded-full bg-success-600" aria-hidden />}
                  {s.texto}
                </span>
                <ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />
              </button>
            );
          })}
        </GrupoApp>
      ))}
    </div>
  );
}

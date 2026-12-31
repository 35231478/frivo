"use client";

/**
 * A13 — PRIMEIRO ACESSO GUIADO no app do técnico (segunda rodada, item 6). Regras em lib/tecnico/primeiro-acesso.
 *
 *  - `ProvedorPrimeiroAcesso`: junta o que o servidor sabe (props da página: só marcas), o que o aparelho guardou
 *    (IndexedDB) e o que o aparelho diz agora (permissões, notificações, instalação) numa lista só, com a situação de
 *    cada item. Também diz se há atividade em andamento no aparelho (a mesma leitura das OS simultâneas).
 * As telas moram em primeiro-acesso-telas (só baixam quando abrem: a abertura do app não carrega a assinatura, a foto,
 * os dados de pagamento e o Perfil inteiro por causa delas):
 *  - `GuiaPrimeiroAcesso`: o passo a passo, só com o que falta, no lugar do Meu dia (a casca decide quando).
 *  - `TelaPrimeiroAcesso`: Perfil › Primeiro acesso, a situação de cada item; tocar abre o passo dele.
 *
 * UM JEITO SÓ: cada passo usa o que já existe — a assinatura é a "Minha assinatura" do Perfil; a foto, a mesma rota
 * e o mesmo recorte de "Meus dados"; as notificações e a instalação, as mesmas funções de Perfil › Avisos (P-02: são o
 * único pedido de instalar e ativar; o cartão dos primeiros dias saiu do Meu dia);
 * os dados de pagamento, a mesma tela só leitura; "Avisar o escritório" é uma mensagem no chat (a fila de sempre,
 * sem OS). A senha provisória já é trocada antes de o app abrir (lib/acesso/troca-obrigatoria).
 */
import { agoraMs } from "@/lib/tecnico/relogio";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTecnico } from "@/components/tecnico/contexto";
import { leituraDoAparelho } from "@/components/tecnico/simultaneas";
import { permissaoLocalizacao } from "@/lib/tecnico/geo";
import { appInstalado, estadoDoAparelho, type EstadoPush } from "@/lib/push";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";
import { exigeNoAparelho, modoNoAparelho } from "@/lib/tecnico/localizacao-modo";
import { baixarMeuDia } from "@/lib/tecnico/saiu-do-dia";
import { chaveDiaBR } from "@/lib/fuso";
import { MSG_INSTALADO, CHAVE_PRIMEIRO_ACESSO, PRIMEIRO_ACESSO_VAZIO, REGRAS_PRIMEIRO_ACESSO_PADRAO, contadorDoGuia, listaPrimeiroAcesso, mensagemAoEscritorio, MSG_SEM_PIX, passosDoGuia, resumoDoPerfil, situacaoDaPermissao, situacaoDasNotificacoes, textoLgpd, versaoLgpd, type EntradaLgpd, type GuardadoPrimeiroAcesso, type ItemNaLista, type ItemPrimeiroAcesso, type PrimeiroAcessoServidor, type RegrasPrimeiroAcesso, type SituacaoItem } from "@/lib/tecnico/primeiro-acesso";
import { acabouDeInstalar, aoMudarInstalacao, pedidoDeInstalacao, pedirInstalacao } from "@/lib/pwa/instalacao";
import { toast } from "@/components/ui/avisos";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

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
  /** "Fazer depois" num obrigatório que não deu para fazer agora: sem sinal ou permissão negada (só nesta abertura) */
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
  const [podeInstalar, setPodeInstalar] = useState(false);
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

  // O pedido de instalação do navegador chega uma vez, cedo (até no login): fica guardado em lib/pwa/instalacao.
  // Instalado com a aba aberta, ela continua sendo a aba: a marca no aparelho diz que o passo está feito
  useEffect(() => {
    if (!ativo || !guardado) return;
    const ler = () => {
      setPodeInstalar(!!pedidoDeInstalacao());
      if (acabouDeInstalar() && !ultimo.current?.instalado) { void marcar({ instalado: Date.now() }); toast(MSG_INSTALADO); }
    };
    ler();
    return aoMudarInstalacao(ler);
  }, [ativo, guardado === null]); // eslint-disable-line react-hooks/exhaustive-deps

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
        baixando.current ??= baixarMeuDia(motor, () => chaveDiaBR(agoraMs())).catch(() => null);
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

  const instalar = useMemo(() => (podeInstalar ? async () => { await pedirInstalacao().catch(() => false); } : null), [podeInstalar]);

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
      instalar: aparelho.instalado || g.instalado ? "feito" : "falta",
      foto: avatar ? "feito" : "falta",
    };
    // P-01: a localização só entra quando a empresa usa (e obrigatória só no "Acompanhar no mapa")
    return listaPrimeiroAcesso(regras, s, { pix: srv.pixAplica, localizacao: modoLoc });
  }, [ativo, guardado, aparelho, srv, versao, avatar, regras, modoLoc]);

  const passos = useMemo(() => (lista ? passosDoGuia(lista, { dispensados: guardado?.dispensados, adiados, semPush: aparelho?.push.situacao === "instalar-iphone" }) : []), [lista, guardado?.dispensados, adiados, aparelho?.push.situacao]);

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

/** O valor da linha "Primeiro acesso" do Perfil ("Faltam 2", "Completo"); null = a linha não aparece */
export function usePrimeiroAcessoNoPerfil(): { texto: string; alerta: boolean } | null {
  const pa = usePrimeiroAcesso();
  if (!pa || !pa.regras.ativo || !pa.lista) return null;
  return resumoDoPerfil(pa.lista);
}

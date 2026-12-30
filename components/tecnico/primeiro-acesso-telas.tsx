"use client";

/** A13: as telas do primeiro acesso (o guia, cada passo e Perfil › Primeiro acesso). As regras de uso estão em primeiro-acesso. */
import { useEffect, useRef, useState } from "react";
import { Bell, Camera, ChevronRight, Download, KeyRound, Landmark, Loader2, MapPin, PenLine, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { registrarVoltar } from "@/components/ui/camadas";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { cn } from "@/lib/utils";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO, CARTAO, GrupoApp, PILHA, TITULO_TELA, TopoSubtela } from "@/components/tecnico/grade";
import { MinhaAssinatura } from "@/components/tecnico/minha-assinatura";
import { DadosPagamentoApp } from "@/components/tecnico/dados-pagamento-app";
import { redimensionar } from "@/components/perfil/perfil-client";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { permissaoLocalizacao, posicaoAtual } from "@/lib/tecnico/geo";
import { ativarNesteAparelho } from "@/lib/push";
import { comoLiberar, ondeAbriu } from "@/lib/tecnico/liberar-permissao";
import { TEXTO_PASSO } from "@/lib/tecnico/primeiros-dias";
import { AVISO_MIN, PORQUE_PASSO, ROTULO_ITEM, ROTULO_SITUACAO, TITULO_PASSO, avisoDaPermissao, comoInstalar, linhasLgpd, MSG_SEM_PIX, situacaoDasNotificacoes, textoLgpd, versaoLgpd, type ItemNaLista, type ItemPrimeiroAcesso, type SituacaoItem } from "@/lib/tecnico/primeiro-acesso";
import { permissaoCamera, usePrimeiroAcesso } from "@/components/tecnico/primeiro-acesso";

/* ───────── o guia ───────── */

const iphone = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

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
  const semSinal = PRECISA_DE_SINAL.has(atual.item) && (!online || falhou === atual.item);
  // Permissão negada: o navegador não pergunta de novo, e a pessoa ficava presa aqui sem ver o dia. Segue para as visitas
  // (a foto sai pela câmera do celular, e a chegada pelo botão); o passo volta na próxima abertura e fica no Perfil
  const negada = (atual.item === "camera" || atual.item === "localizacao") && (atual.situacao === "bloqueado" || falhou === atual.item);
  const podeDepois = atual.modo === "OBRIGATORIO" && (semSinal || negada);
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
        <button type="button" onClick={() => pa.adiar(atual.item)} className={BOTAO_DISCRETO} data-fazer-depois>{negada ? "Fazer depois" : "Fazer quando tiver sinal"}</button>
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
    case "localizacao": return <PassoPermissao tipo="localizacao" situacao={situacao} aoFalhar={aoFalhar} />;
    case "camera": return <PassoPermissao tipo="camera" situacao={situacao} aoFalhar={aoFalhar} />;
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
  // Quem cadastra os colaboradores corrige a própria ficha, sem avisar ninguém
  const ficha = useTecnico().usuario.escritorio?.ficha;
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
    // Conferido: a tela seguinte já responde (o aviso cobria o título dela)
    if (resultado === "AVISOU") toast("Aviso enviado ao escritório pelo chat.");
  }

  const carregado = item === "DADOS" ? !!linhas : temDados !== undefined;
  const semDadosPix = item === "PIX" && temDados === false;
  return (
    <div className={PILHA} data-passo-conferir={item}>
      {item === "DADOS" ? (
        erro ? (
          <section className={CARTAO}><ErroAoCarregar compacto onde="app" oque="os dados" motivo="Sem sinal." onTentar={() => setTentativa((n) => n + 1)} data-conferir-erro /></section>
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
          {ficha && item === "DADOS" ? (
            <a href={ficha} className={BOTAO_SECUNDARIO} data-corrigir-na-ficha>Editar na ficha</a>
          ) : <button type="button" onClick={() => (semDadosPix ? void gravar("AVISOU", MSG_SEM_PIX) : setAvisando(true))} disabled={gravando}
            className={semDadosPix ? BOTAO_PRINCIPAL : BOTAO_SECUNDARIO} data-avisar-escritorio>
            {semDadosPix && gravando && <Loader2 className="w-5 h-5 animate-spin" aria-hidden />}
            Avisar o escritório
          </button>}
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
function PassoPermissao({ tipo, situacao, aoFalhar }: { tipo: "localizacao" | "camera"; situacao: SituacaoItem; aoFalhar?: () => void }) {
  const pa = usePrimeiroAcesso();
  const [pedindo, setPedindo] = useState(false);
  const [motivo, setMotivo] = useState<string | null>(null);

  async function permitir() {
    if (!pa) return;
    setPedindo(true); setMotivo(null);
    // G11: o estado ANTES do pedido, para avisar só quando a permissão mudou
    const antes = { estado: await (tipo === "localizacao" ? permissaoLocalizacao() : permissaoCamera()), situacao };
    let ok = false;
    if (tipo === "localizacao") {
      ok = !!(await posicaoAtual(15000));
      if (!ok && (await permissaoLocalizacao()) === "granted") ok = true; // permitiu, mas o GPS ainda não achou posição
      if (!ok) setMotivo("Localização não permitida neste celular.");
    } else {
      // Velocidade (g1-09): o módulo da câmera (com o leitor de QR) só carrega aqui, no toque, e não na abertura do app
      const { abrirCamera, causaSemCamera, pararCamera } = await import("@/lib/qr/leitor");
      try { pararCamera(await abrirCamera()); ok = true; } catch (e) {
        // Negada: o mesmo aviso da localização (o caminho para liberar está logo acima)
        setMotivo((await permissaoCamera()) === "denied" ? "Câmera não permitida neste celular." : causaSemCamera(e));
      }
    }
    if (ok) await pa.marcar(tipo === "localizacao" ? { localizacao: Date.now() } : { camera: Date.now() });
    const aviso = avisoDaPermissao(tipo, antes, ok);
    if (aviso) toast(aviso);
    if (!ok) aoFalhar?.();
    setPedindo(false);
    pa.reler();
  }

  const rotulo = situacao === "feito" ? "Permitida" : situacao === "bloqueado" ? "Bloqueada" : situacao === "indisponivel" ? "Indisponível" : "Não permitida";
  return (
    <div className={PILHA} data-passo-permissao={tipo}>
      <LinhaSituacao rotulo={tipo === "localizacao" ? "Localização" : "Câmera"} situacao={situacao} texto={rotulo} data-situacao-permissao={situacao} />
      {/* Negada: o caminho para liberar fica à vista (estava só no (i)) */}
      {(situacao === "bloqueado" || (motivo && situacao === "falta")) && <p className="px-1 text-base text-ink" data-como-liberar>{comoLiberar(tipo, ondeAbriu())}</p>}
      {situacao !== "feito" && situacao !== "indisponivel" && (
        <button type="button" onClick={() => void permitir()} disabled={pedindo} className={BOTAO_PRINCIPAL} data-permitir={tipo}>
          {pedindo && <Loader2 className="w-5 h-5 animate-spin" aria-hidden />}
          {situacao === "bloqueado" || motivo ? "Tentar de novo" : tipo === "localizacao" ? "Permitir localização" : "Permitir câmera"}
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
    if (erro) { toast(erro, "erro"); aoFalhar?.(); } else toast("Notificações ativadas neste celular.");
    pa.reler();
  }
  const s = situacaoDasNotificacoes(push.situacao);
  return (
    <div className={PILHA} data-passo-notificacoes={push.situacao}>
      <LinhaSituacao rotulo="Notificações" situacao={s}
        texto={push.situacao === "instalar-iphone" ? "Instale o app antes" : s === "feito" ? "Ligadas" : s === "bloqueado" ? "Bloqueadas" : s === "indisponivel" ? "Indisponíveis" : "Desligadas"}
        dica={push.situacao === "instalar-iphone" ? { rotulo: "Como fazer", texto: TEXTO_PASSO["instalar-iphone"] } : null} />
      {push.situacao === "bloqueado" && <p className="px-1 text-base text-ink" data-como-liberar>{comoLiberar("notificacoes", ondeAbriu())}</p>}
      {push.situacao === "inativo" && <button type="button" onClick={() => void ativar()} disabled={ocupado} className={BOTAO_PRINCIPAL} data-ativar-notificacoes>Ativar</button>}
      {push.situacao === "bloqueado" && <button type="button" onClick={pa.reler} className={BOTAO_SECUNDARIO} data-tentar-notificacoes>Tentar de novo</button>}
    </div>
  );
}

/**
 * O (i) do título do passo: o porquê. Varredura g1-34: no Instalar ainda não feito, o "como instalar" vai junto, no
 * mesmo (i) (antes era um segundo (i) na linha da situação).
 */
function porqueDoPasso(item: ItemPrimeiroAcesso, situacao: SituacaoItem): string {
  return item === "instalar" && situacao !== "feito" ? `${PORQUE_PASSO.instalar} ${comoInstalar(iphone())}` : PORQUE_PASSO[item];
}

/** Instalar na tela inicial: o pedido do navegador quando ele oferece; o caminho (Safari ou menu) no (i) do título */
function PassoInstalar({ situacao }: { situacao: SituacaoItem }) {
  const pa = usePrimeiroAcesso();
  const { email } = useTecnico().usuario;
  if (!pa) return null;
  return (
    <div className={PILHA} data-passo-instalar>
      <LinhaSituacao rotulo="Tela inicial" situacao={situacao} texto={situacao === "feito" ? "Instalado" : "Não instalado"} />
      {/* No iPhone o app instalado pede a entrada de novo: o e-mail do convite à vista, para não procurar */}
      {situacao !== "feito" && iphone() && email && <section className={CARTAO}><LinhaRotulo rotulo="E-mail" valor={email} data-email-de-acesso="" /></section>}
      {situacao !== "feito" && pa.instalar && <button type="button" onClick={() => void pa.instalar?.()} className={BOTAO_PRINCIPAL} data-instalar-app>Instalar</button>}
      {/* 23/12: sem o botão do navegador, a tela não dizia o que fazer (o caminho estava só no (i)) */}
      {situacao !== "feito" && !pa.instalar && <p className="px-1 text-base text-ink" data-como-instalar>{comoInstalar(iphone())}</p>}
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
    // 23/12: sem limite de tamanho aqui. A foto da câmera passa de 2 MB, e o recorte já manda uma imagem pequena
    if (!["image/jpeg", "image/png", "image/webp"].includes(arquivo.type)) { setMsg("Use uma imagem JPG ou PNG."); return; }
    const imagem = await redimensionar(arquivo).catch(() => null);
    if (!imagem) { setMsg("Não foi possível processar a imagem. Tente de novo."); return; }
    setEnviando(true);
    try {
      const r = await buscarComPrazo("/api/perfil/avatar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imagem }) });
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

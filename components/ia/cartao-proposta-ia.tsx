"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, ClipboardCheck, Loader2, Paperclip, Undo2, X } from "lucide-react";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { LIMITE_ENVIO_JSON, prepararDataUrl } from "@/lib/anexos-enviar";
import { chaveHojeBR, horaBR } from "@/lib/fuso";
import { mudancaDaLinha, SEM_DESFAZER } from "@/lib/ia/desfazer";
import type { EdicaoOs, FormularioOs } from "@/lib/ia/abrir-os";
import { montarEdicao, type FormularioFechar } from "@/lib/ia/fechar-os";
import { AprendidosDoCartao, PerguntaDaMemoria } from "@/components/ia/memoria-no-cartao";
import { faltasDoCartao, montarEdicaoOrcar, type FaltasOrcar, type FormularioOrcar } from "@/lib/ia/orcar";
import { abrirValido, feitoValido, type FeitoIA, type PropostaIA } from "@/lib/ia/proposta";

/**
 * Frivo IA, Fase 5: o CARTÃO da proposta (nível 2). O chat preparou; aqui a pessoa confere e decide. Só o Confirmar
 * grava (app/api/ia/acoes), pela mesma rota da tela. Sem conexão, o Confirmar espera a conexão voltar, sem travar a
 * conversa; erro do servidor volta no cartão, que continua com os botões.
 *
 * O que muda aparece de um lado para o outro (o valor de antes e o novo). Depois de gravado, o Desfazer aparece quando
 * há volta exata, por 30 minutos, e também pede confirmação; sem volta, o cartão avisa ANTES do Confirmar.
 */

/** Os campos da OS nova só carregam quando há um cartão dela: o painel do chat está em todas as telas */
const FormularioAbrirOs = dynamic(() => import("@/components/ia/formulario-abrir-os").then((m) => m.FormularioAbrirOs), {
  ssr: false, loading: () => <Loader2 className="my-4 h-5 w-5 animate-spin text-ink-subtle" aria-label="Carregando" />,
});

const FormularioFecharOs = dynamic(() => import("@/components/ia/formulario-fechar-os").then((m) => m.FormularioFecharOs), {
  ssr: false, loading: () => <Loader2 className="my-4 h-5 w-5 animate-spin text-ink-subtle" aria-label="Carregando" />,
});
const FormularioOrcarIA = dynamic(() => import("@/components/ia/formulario-orcar").then((m) => m.FormularioOrcarIA), {
  ssr: false, loading: () => <Loader2 className="my-4 h-5 w-5 animate-spin text-ink-subtle" aria-label="Carregando" />,
});
const PassosFeitos = dynamic(() => import("@/components/ia/formulario-fechar-os").then((m) => m.PassosFeitos), { ssr: false });

export type DesfechoProposta =
  | { situacao: "feita"; feito: FeitoIA }
  | { situacao: "cancelada" }
  | { situacao: "encerrada"; motivo: string; /** O registro que a primeira confirmação gravou */ href?: string };

export type PropostaNaConversa = PropostaIA & { desfecho?: DesfechoProposta };

/** Sem resposta do servidor neste tempo, o cartão volta a aceitar o clique (gravar duas vezes o servidor não deixa) */
const ESPERA_MS = 20_000;
/** O banco, a prefeitura e o pacote do contador respondem mais devagar que uma gravação comum */
const ESPERA_LONGA: Partial<Record<PropostaIA["tipo"], number>> = { gerar_boleto: 60_000, enviar_boleto: 60_000, emitir_nota: 60_000, enviar_contador: 280_000, fechar_os: 280_000 };

/** O arquivo que cada cartão pede (lib/ia/proposta: `arquivo`) */
const ARQUIVO = {
  cupom: { botao: "Anexar foto do cupom", obrigatorio: "Anexar foto do cupom (obrigatória)", aceita: "image/*", tipos: TIPOS_IMAGEM, erro: "Anexe a foto do cupom (JPG, PNG, WEBP ou HEIC)." },
  documento: { botao: "Anexar comprovante", obrigatorio: "Anexar comprovante", aceita: "image/*,application/pdf", tipos: ["application/pdf", ...TIPOS_IMAGEM], erro: "Anexe um PDF ou uma imagem (JPG, PNG, WEBP ou HEIC)." },
  ofx: { botao: "Escolher arquivo OFX", obrigatorio: "Escolher arquivo OFX", aceita: ".ofx", tipos: [], erro: "Escolha o arquivo OFX do banco." },
} as const;

/** O extrato vai como veio do banco: o servidor confere o conteúdo ao importar */
async function lerOfx(f: File): Promise<{ ok: true; nome: string; dataUrl: string } | { ok: false; erro: string }> {
  if (!/\.ofx$/i.test(f.name) || !f.size) return { ok: false, erro: ARQUIVO.ofx.erro };
  if (f.size > LIMITE_ENVIO_JSON) return { ok: false, erro: "O arquivo passa de 3 MB. Exporte um período menor." };
  const bytes = new Uint8Array(await f.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { ok: true, nome: f.name, dataUrl: `data:application/x-ofx;base64,${btoa(s)}` };
}
const MSG_SEM_CONEXAO = "Sem conexão. Confirme quando a conexão voltar.";
const MSG_SEM_RESPOSTA = "Sem resposta. Confira na tela antes de tentar de novo.";

function useConectado() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const ler = () => setOn(typeof navigator === "undefined" || navigator.onLine !== false);
    ler();
    window.addEventListener("online", ler);
    window.addEventListener("offline", ler);
    return () => { window.removeEventListener("online", ler); window.removeEventListener("offline", ler); };
  }, []);
  return on;
}

/** O texto do desfecho que volta no histórico da conversa (o modelo sabe o que já foi feito) */
export function textoDoDesfecho(p: PropostaNaConversa): string {
  const d = p.desfecho;
  if (!d) return `[${p.titulo}: aguardando confirmação na tela]`;
  if (d.situacao === "feita") return `[${p.titulo}: confirmado na tela. ${d.feito.texto}${d.feito.desfeito ? ` Depois, desfeito: ${d.feito.desfeito}` : ""}]`;
  if (d.situacao === "cancelada") return `[${p.titulo}: cancelado na tela, nada foi gravado]`;
  return `[${p.titulo}: ${d.motivo}]`;
}

/** Manda o selo. A resposta tem o "feito" ou o motivo; `fecha` = não adianta tentar de novo com este selo */
async function mandarSelo(corpo: Record<string, unknown>, espera: number, rota = "/api/ia/acoes"): Promise<{ feito: FeitoIA } | { erro: string; fecha: boolean; href?: string }> {
  const ctrl = new AbortController();
  const prazo = setTimeout(() => ctrl.abort(), espera);
  try {
    const res = await fetch(rota, { method: "POST", headers: { "Content-Type": "application/json" }, signal: ctrl.signal, body: JSON.stringify(corpo) });
    const j = await res.json().catch(() => ({}));
    const feito = res.ok ? feitoValido(j?.feito) : null;
    if (feito) return { feito };
    // Vencida, já confirmada ou sem permissão: o cartão fecha com o motivo (preparar de novo é pelo chat)
    return { erro: typeof j?.erro === "string" ? j.erro : "Não foi possível salvar. Tente de novo.", fecha: [403, 404, 409, 410].includes(res.status), ...(typeof j?.href === "string" && j.href.startsWith("/") && { href: j.href }) };
  } catch {
    return { erro: ctrl.signal.aborted ? MSG_SEM_RESPOSTA : MSG_SEM_CONEXAO, fecha: false };
  } finally {
    clearTimeout(prazo);
  }
}

/** Uma linha do cartão: quando muda algo que já existia, o valor de antes e o novo lado a lado */
function LinhaDoCartao({ linha }: { linha: string }) {
  const m = mudancaDaLinha(linha);
  if (!m) return <li className="break-words">{linha}</li>;
  return (
    <li className="break-words" data-mudanca>
      {m.campo}: <span className="text-ink-muted line-through">{m.de}</span>
      <ArrowRight className="mx-1 inline h-3.5 w-3.5 text-ink-muted" aria-label="para" />
      <span className="font-semibold">{m.para}</span>
    </li>
  );
}

/** O Desfazer do que foi gravado: some na hora em que deixa de valer e só grava com o Confirmar dele */
function DesfazerDoCartao({ feito, aoDesfazer }: { feito: FeitoIA; aoDesfazer: (texto: string) => void }) {
  const volta = feito.desfazer;
  const conectado = useConectado();
  const [vale, setVale] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [fechado, setFechado] = useState(false);
  const ate = volta?.ate ?? 0;
  useEffect(() => {
    const falta = ate - Date.now();
    setVale(falta > 0);
    if (falta <= 0) return;
    const t = setTimeout(() => setVale(false), Math.min(falta, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [ate]);

  async function desfazer() {
    if (!volta || gravando || !conectado) return;
    setGravando(true); setErro(null);
    const r = await mandarSelo({ token: volta.token }, ESPERA_MS);
    setGravando(false);
    if ("feito" in r) aoDesfazer(r.feito.texto);
    else { setErro(r.erro); setFechado(r.fecha); }
  }

  if (feito.desfeito) return <p className="mt-2 flex items-start gap-1.5 text-ink" data-desfeito><Undo2 className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden />{feito.desfeito}</p>;
  const aviso = erro && <p className="mt-2 text-atrasado-texto" role="alert" data-erro-desfazer>{erro}</p>;
  if (!volta || !vale || fechado) return aviso || null;
  if (!aberto) {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-x-2">
        <button type="button" onClick={() => setAberto(true)} data-desfazer
          className="inline-flex min-h-10 items-center gap-1.5 rounded-card border border-surface-border bg-white px-3 py-2 text-ink hover:bg-surface-alt">
          <Undo2 className="h-4 w-4" aria-hidden />Desfazer
        </button>
        <span className="text-xs text-ink-muted">Até {horaBR(new Date(volta.ate))}</span>
      </p>
    );
  }
  return (
    <div className="mt-2 rounded-card border border-surface-border bg-white p-3" data-confirma-desfazer>
      <p className="text-ink">{volta.texto}</p>
      {aviso}
      {!conectado && !erro && <p className="mt-2 text-ink-muted">{MSG_SEM_CONEXAO}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => void desfazer()} disabled={gravando || !conectado} data-confirmar-desfazer
          className="inline-flex min-h-10 items-center gap-1.5 rounded-card bg-primary-600 px-3 py-2 font-medium text-white hover:bg-primary-700 disabled:opacity-50">
          {gravando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Desfazer
        </button>
        <button type="button" onClick={() => { setAberto(false); setErro(null); }} disabled={gravando}
          className="min-h-10 rounded-card border border-surface-border bg-white px-3 py-2 text-ink hover:bg-surface-alt disabled:opacity-50">Manter</button>
      </div>
    </div>
  );
}

export function CartaoPropostaIA({ proposta, aoMudar, aoEditar, aoAbrir, rota }: {
  proposta: PropostaNaConversa;
  aoMudar: (d: DesfechoProposta) => void;
  /** Nova OS, Concluir OS e Novo orçamento: o que a pessoa editou no cartão, para a conversa guardar */
  aoEditar?: (x: { formulario: FormularioOs } | { fechamento: FormularioFechar } | { orcar: FormularioOrcar }) => void;
  aoAbrir?: () => void;
  /** O cartão que veio do WhatsApp confirma na rota dele, que guarda o selo no servidor */
  rota?: string;
}) {
  const conectado = useConectado();
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // A foto do cupom fica só neste cartão aberto: não vai para o modelo nem para o histórico da conversa
  const [foto, setFoto] = useState<{ nome: string; dataUrl: string } | null>(null);
  const faltaFoto = proposta.comprovante === "obrigatorio" && !foto;
  const pede = ARQUIVO[proposta.arquivo ?? "cupom"];
  const d = proposta.desfecho;
  // Nova OS: os campos do cartão, editáveis até o Confirmar
  const [formulario, setFormulario] = useState(proposta.formulario);
  // Fechar a OS: os passos e o que a pessoa marcou
  const [fechamento, setFechamento] = useState(proposta.fechamento);
  // Novo orçamento: os itens, o preço e as condições
  const [orcar, setOrcar] = useState(proposta.orcar);
  const [faltasOrcar, setFaltasOrcar] = useState<FaltasOrcar | null>(null);
  const [pronto, setPronto] = useState(false);
  // Avisar o cliente: sempre começa desmarcada
  const [caixa, setCaixa] = useState(false);
  const montar = useRef<(() => EdicaoOs | null) | null>(null);
  const editavel = !d && !!formulario;
  const passos = !d ? fechamento : undefined;
  const orcando = !d ? orcar : undefined;
  const espera = (editavel && !pronto) || (!!passos && !passos.passos.some((p) => p.marcado));
  const faltou = d?.situacao === "feita" && d.feito.passos?.some((p) => p.situacao === "faltou");
  const linhas = (d?.situacao === "feita" && d.feito.linhas) || proposta.linhas;
  const avisos = editavel ? formulario.avisos.map((a) => a.texto) : d?.situacao === "feita" && (d.feito.linhas || d.feito.passos) ? [] : proposta.avisos;

  async function anexar(e: ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0];
    e.target.value = "";
    if (!arq) return;
    const p = proposta.arquivo === "ofx" ? await lerOfx(arq) : await prepararDataUrl(arq, { tipos: pede.tipos, mensagemTipo: pede.erro, imagemPrecisaAbrir: true });
    if (!p.ok) { setErro(p.erro); return; }
    setFoto({ nome: p.nome, dataUrl: p.dataUrl }); setErro(null);
  }

  async function confirmar() {
    if (gravando || !conectado || faltaFoto || espera) return;
    const edicao = editavel ? montar.current?.() : undefined;
    const escolhas = passos ? montarEdicao(passos, chaveHojeBR()) : undefined;
    if (edicao === null || escolhas === null) { setErro(passos ? "Complete ou desmarque o passo com aviso." : "Confira os campos marcados."); return; }
    const orcamento = orcando ? montarEdicaoOrcar(orcando) : undefined;
    if (orcando && !orcamento) { setFaltasOrcar(faltasDoCartao(orcando)); setErro("Confira os campos marcados."); return; }
    setGravando(true); setErro(null);
    const r = await mandarSelo({ token: proposta.token, ...(edicao && { edicao }), ...(escolhas && { fechamento: escolhas }), ...(orcamento && { orcar: orcamento }), ...(caixa && { caixa }), ...(foto && { comprovante: foto.dataUrl }), ...(foto && proposta.arquivo && { arquivoNome: foto.nome.slice(0, 200) }) }, ESPERA_LONGA[proposta.tipo] ?? ESPERA_MS, rota);
    setGravando(false);
    if ("feito" in r) aoMudar({ situacao: "feita", feito: r.feito });
    else if (r.fecha) aoMudar({ situacao: "encerrada", motivo: r.erro, ...(r.href && { href: r.href }) });
    else setErro(r.erro);
  }

  return (
    <div className="mt-3 rounded-card border border-surface-border bg-surface-alt/60 p-3 text-sm" data-proposta-ia={proposta.tipo}>
      <p className="flex items-center gap-1.5 font-semibold text-ink">
        <ClipboardCheck className="w-4 h-4 shrink-0 text-acento" aria-hidden />{proposta.titulo}
      </p>
      {editavel ? (
        <FormularioAbrirOs valor={formulario} montar={montar} aoFicarPronto={() => setPronto(true)} travado={gravando}
          onChange={(f) => { setFormulario(f); setErro(null); aoEditar?.({ formulario: f }); }} />
      ) : passos ? (
        <FormularioFecharOs valor={passos} travado={gravando} aoAbrir={aoAbrir} onChange={(f) => { setFechamento(f); setErro(null); aoEditar?.({ fechamento: f }); }} />
      ) : orcando ? (
        <FormularioOrcarIA valor={orcando} travado={gravando} faltas={faltasOrcar}
          onChange={(f) => { setOrcar(f); setErro(null); if (faltasOrcar) setFaltasOrcar(faltasDoCartao(f)); aoEditar?.({ orcar: f }); }} />
      ) : d?.situacao === "feita" && d.feito.passos ? (
        <PassosFeitos passos={d.feito.passos} aoAbrir={aoAbrir} />
      ) : (
        <ul className="mt-1.5 space-y-0.5 pl-[1.375rem] text-ink">
          {linhas.map((l) => <LinhaDoCartao key={l} linha={l} />)}
        </ul>
      )}
      {!d && !!proposta.aprendidos?.length && <AprendidosDoCartao textos={proposta.aprendidos} />}
      {!!proposta.registros?.length && (
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 pl-[1.375rem]" data-registros-proposta>
          {proposta.registros.map((r) => (
            <Link key={r.href} href={r.href} onClick={aoAbrir} className="text-acento hover:underline">Abrir {r.rotulo}</Link>
          ))}
        </p>
      )}
      {avisos.map((a) => (
        <p key={a} className="mt-1.5 flex items-start gap-1.5 text-atencao-texto" data-aviso-proposta>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{a}
        </p>
      ))}

      {d?.situacao === "feita" ? (
        <>
        <div className={`mt-3 flex items-start gap-1.5 ${faltou ? "text-atencao-texto" : "text-ok-texto"}`} data-proposta-feita>
          {faltou ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
          <p className="flex min-w-0 flex-wrap gap-x-2 gap-y-1">
            <span data-feito-texto>{d.feito.texto}</span>
            {d.feito.href && <Link href={d.feito.href} onClick={aoAbrir} className="text-acento hover:underline" data-abrir-feito>Abrir</Link>}
            {d.feito.abrir && abrirValido(d.feito.abrir.url) && (
              <a href={d.feito.abrir.url} target="_blank" rel="noopener noreferrer" className="text-acento hover:underline" data-abrir-mensagem>{d.feito.abrir.rotulo}</a>
            )}
            {d.feito.mensagens?.filter((m) => abrirValido(m.url)).map((m) => (
              <a key={m.url} href={m.url} target="_blank" rel="noopener noreferrer" className="text-acento hover:underline" data-abrir-mensagem>{m.rotulo}</a>
            ))}
          </p>
        </div>
        <DesfazerDoCartao feito={d.feito} aoDesfazer={(desfeito) => aoMudar({ situacao: "feita", feito: { ...d.feito, desfazer: undefined, pergunta: undefined, desfeito } })} />
        {d.feito.pergunta && <PerguntaDaMemoria pergunta={d.feito.pergunta} aoResponder={(resposta) => aoMudar({ situacao: "feita", feito: { ...d.feito, pergunta: { ...d.feito.pergunta!, resposta } } })} />}
        </>
      ) : d?.situacao === "cancelada" ? (
        <p className="mt-3 text-ink-muted" data-proposta-cancelada>Cancelado. Nada foi gravado.</p>
      ) : d?.situacao === "encerrada" ? (
        <p className="mt-3 text-ink-muted" data-proposta-encerrada>{d.motivo}{d.href && <> <Link href={d.href} onClick={aoAbrir} className="text-acento hover:underline" data-abrir-feito>Abrir</Link></>}</p>
      ) : (
        <>
          {proposta.caixa && (
            <div className="mt-2" data-caixa-do-cartao>
              <label className={`flex min-h-10 items-center gap-2 ${proposta.caixa.motivo ? "text-ink-muted" : "text-ink"}`}>
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-frivo-600" checked={caixa} disabled={gravando || !!proposta.caixa.motivo} onChange={(e) => setCaixa(e.target.checked)} data-avisar-cliente />
                {proposta.caixa.rotulo}
              </label>
              <p className="break-words pl-6 text-xs text-ink-muted">{proposta.caixa.motivo ?? `Para: ${proposta.caixa.detalhe}`}</p>
            </div>
          )}
          {erro && <p className="mt-2 text-atrasado-texto" role="alert" data-erro-proposta>{erro}</p>}
          {!conectado && !erro && <p className="mt-2 text-ink-muted" data-proposta-offline>{MSG_SEM_CONEXAO}</p>}
          {proposta.comprovante && (foto ? (
            <p className="mt-3 flex items-center gap-2 text-ink" data-comprovante-anexado>
              <Paperclip className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden /><span className="truncate">{foto.nome || "Arquivo"}</span>
              <button type="button" onClick={() => setFoto(null)} disabled={gravando} aria-label="Tirar o arquivo" className="rounded p-1 hover:bg-surface-page"><X className="w-4 h-4" aria-hidden /></button>
            </p>
          ) : (
            <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-card border border-surface-border bg-white px-3 py-2 text-ink hover:bg-surface-alt focus-within:ring-2 focus-within:ring-primary-500">
              <Paperclip className="w-4 h-4" aria-hidden />{faltaFoto ? pede.obrigatorio : pede.botao}
              <input type="file" accept={pede.aceita} className="sr-only" onChange={anexar} data-anexar-comprovante />
            </label>
          ))}
          {SEM_DESFAZER[proposta.tipo] && <p className="mt-2 text-ink-muted" data-sem-desfazer>{SEM_DESFAZER[proposta.tipo]}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void confirmar()} disabled={gravando || !conectado || faltaFoto || espera} data-confirmar-proposta
              className="inline-flex items-center gap-1.5 rounded-card bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50">
              {gravando && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}Confirmar
            </button>
            <button type="button" onClick={() => aoMudar({ situacao: "cancelada" })} disabled={gravando} data-cancelar-proposta
              className="rounded-card border border-surface-border bg-white px-3 py-2 text-sm text-ink hover:bg-surface-alt disabled:opacity-50">
              Cancelar
            </button>
            <span className="text-xs text-ink-muted">Nada é gravado antes do Confirmar.</span>
          </div>
        </>
      )}
    </div>
  );
}

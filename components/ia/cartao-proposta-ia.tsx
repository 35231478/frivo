"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { AlertTriangle, Check, ClipboardCheck, Loader2, Paperclip, X } from "lucide-react";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { LIMITE_ENVIO_JSON, prepararDataUrl } from "@/lib/anexos-enviar";
import { abrirValido, type FeitoIA, type PropostaIA } from "@/lib/ia/proposta";

/**
 * Frivo IA, Fase 5: o CARTÃO da proposta (nível 2). O chat preparou; aqui a pessoa confere e decide. Só o Confirmar
 * grava (app/api/ia/acoes), pela mesma rota da tela. Sem conexão, o Confirmar espera a conexão voltar, sem travar a
 * conversa; erro do servidor volta no cartão, que continua com os botões.
 */

export type DesfechoProposta =
  | { situacao: "feita"; feito: FeitoIA }
  | { situacao: "cancelada" }
  | { situacao: "encerrada"; motivo: string };

export type PropostaNaConversa = PropostaIA & { desfecho?: DesfechoProposta };

/** Sem resposta do servidor neste tempo, o cartão volta a aceitar o clique (gravar duas vezes o servidor não deixa) */
const ESPERA_MS = 20_000;
/** O banco, a prefeitura e o pacote do contador respondem mais devagar que uma gravação comum */
const ESPERA_LONGA: Partial<Record<PropostaIA["tipo"], number>> = { gerar_boleto: 60_000, enviar_boleto: 60_000, emitir_nota: 60_000, enviar_contador: 280_000 };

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
const MSG_SEM_RESPOSTA = "Sem resposta do servidor. Confira na tela antes de tentar de novo.";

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
  if (d.situacao === "feita") return `[${p.titulo}: confirmado na tela. ${d.feito.texto}]`;
  if (d.situacao === "cancelada") return `[${p.titulo}: cancelado na tela, nada foi gravado]`;
  return `[${p.titulo}: ${d.motivo}]`;
}

export function CartaoPropostaIA({ proposta, aoMudar, aoAbrir }: {
  proposta: PropostaNaConversa;
  aoMudar: (d: DesfechoProposta) => void;
  aoAbrir?: () => void;
}) {
  const conectado = useConectado();
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // A foto do cupom fica só neste cartão aberto: não vai para o modelo nem para o histórico da conversa
  const [foto, setFoto] = useState<{ nome: string; dataUrl: string } | null>(null);
  const faltaFoto = proposta.comprovante === "obrigatorio" && !foto;
  const pede = ARQUIVO[proposta.arquivo ?? "cupom"];
  const d = proposta.desfecho;

  async function anexar(e: ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0];
    e.target.value = "";
    if (!arq) return;
    const p = proposta.arquivo === "ofx" ? await lerOfx(arq) : await prepararDataUrl(arq, { tipos: pede.tipos, mensagemTipo: pede.erro, imagemPrecisaAbrir: true });
    if (!p.ok) { setErro(p.erro); return; }
    setFoto({ nome: p.nome, dataUrl: p.dataUrl }); setErro(null);
  }

  async function confirmar() {
    if (gravando || !conectado || faltaFoto) return;
    setGravando(true); setErro(null);
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), ESPERA_LONGA[proposta.tipo] ?? ESPERA_MS);
    try {
      const res = await fetch("/api/ia/acoes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: proposta.token, ...(foto && { comprovante: foto.dataUrl, ...(proposta.arquivo && { arquivoNome: foto.nome.slice(0, 200) }) }) }), signal: ctrl.signal,
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j?.feito && typeof j.feito.texto === "string") {
        const abrir = j.feito.abrir && typeof j.feito.abrir.rotulo === "string" && abrirValido(j.feito.abrir.url) ? { rotulo: j.feito.abrir.rotulo as string, url: j.feito.abrir.url as string } : null;
        aoMudar({ situacao: "feita", feito: { texto: j.feito.texto, ...(typeof j.feito.href === "string" && j.feito.href.startsWith("/") && { href: j.feito.href }), ...(abrir && { abrir }) } });
        return;
      }
      const msg = typeof j?.erro === "string" ? j.erro : "Não foi possível salvar. Tente de novo.";
      // Vencida, já confirmada ou sem permissão: o cartão fecha com o motivo (preparar de novo é pelo chat)
      if (res.status === 409 || res.status === 410 || res.status === 403) aoMudar({ situacao: "encerrada", motivo: msg });
      else setErro(msg);
    } catch {
      setErro(ctrl.signal.aborted ? MSG_SEM_RESPOSTA : MSG_SEM_CONEXAO);
    } finally {
      clearTimeout(prazo);
      setGravando(false);
    }
  }

  return (
    <div className="mt-3 rounded-card border border-surface-border bg-surface-alt/60 p-3 text-sm" data-proposta-ia={proposta.tipo}>
      <p className="flex items-center gap-1.5 font-semibold text-ink">
        <ClipboardCheck className="w-4 h-4 shrink-0 text-acento" aria-hidden />{proposta.titulo}
      </p>
      <ul className="mt-1.5 space-y-0.5 pl-[1.375rem] text-ink">
        {proposta.linhas.map((l) => <li key={l} className="break-words">{l}</li>)}
      </ul>
      {!!proposta.registros?.length && (
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 pl-[1.375rem]" data-registros-proposta>
          {proposta.registros.map((r) => (
            <Link key={r.href} href={r.href} onClick={aoAbrir} className="text-acento hover:underline">Abrir {r.rotulo}</Link>
          ))}
        </p>
      )}
      {proposta.avisos.map((a) => (
        <p key={a} className="mt-1.5 flex items-start gap-1.5 text-atencao-texto" data-aviso-proposta>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{a}
        </p>
      ))}

      {d?.situacao === "feita" ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-ok-texto" data-proposta-feita>
          <Check className="w-4 h-4 shrink-0" aria-hidden /><span data-feito-texto>{d.feito.texto}</span>
          {d.feito.href && <Link href={d.feito.href} onClick={aoAbrir} className="text-acento hover:underline" data-abrir-feito>Abrir</Link>}
          {d.feito.abrir && abrirValido(d.feito.abrir.url) && (
            <a href={d.feito.abrir.url} target="_blank" rel="noopener noreferrer" className="text-acento hover:underline" data-abrir-mensagem>{d.feito.abrir.rotulo}</a>
          )}
        </p>
      ) : d?.situacao === "cancelada" ? (
        <p className="mt-3 text-ink-muted" data-proposta-cancelada>Cancelado. Nada foi gravado.</p>
      ) : d?.situacao === "encerrada" ? (
        <p className="mt-3 text-ink-muted" data-proposta-encerrada>{d.motivo}</p>
      ) : (
        <>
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
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void confirmar()} disabled={gravando || !conectado || faltaFoto} data-confirmar-proposta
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

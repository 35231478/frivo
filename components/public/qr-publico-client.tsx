"use client";

import { useCallback, useState } from "react";
import { MessageCircle, Globe, ClipboardList, FileText, Wrench, CalendarClock, MapPin, CheckCircle2, Copy, Upload, X, ShieldCheck } from "lucide-react";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { MSG_VIDEO_DESLIGADO, pareceVideo } from "@/lib/portal/video";
import { mensagemDaFoto, reduzirImagem, FOTO_GALERIA } from "@/lib/imagem-cliente";
import { loginComDestino } from "@/lib/portal/senha-provisoria";

type Botao = "login" | "form" | null;
type Dados = {
  token: string;
  empresaNome: string;
  logo: string | null;
  boasVindas: string;
  cor: string;
  equipamento: { nome: string; tipo: string; marca: string; modelo: string | null; numeroSerie: string | null } | null;
  /** O cadastro deste equipamento está inativo: os dados podem não ser os atuais */
  inativo?: boolean;
  localizacao: { unidade: string | null; local: string | null } | null;
  historico: { id: string; numero: string; data: string; tipo: string; tecnico: string | null; status: { label: string; cor: string } }[];
  historicoOculto: boolean;
  /** Atalho para o histórico completo no sistema (só para a equipe interna logada). */
  linkEquipe?: string | null;
  proxima: { data: string; tipo: string } | null;
  /** PMOC PR C (C2): a situação do PMOC do equipamento (datas já em dd/mm/aaaa); null sem plano em vigor */
  pmoc?: { vigenteAte: string; rtNome: string | null; rtRegistro: string | null; ultima: string | null; proxima: string | null; documento?: { href: string; todos: string | null; entrar: boolean } | null } | null;
  botoes: { whatsapp: string | null; site: string | null; chamado: Botao; orcamento: Botao };
};

export function QrPublicoClient({ dados }: { dados: Dados }) {
  // O formulário fica MONTADO depois da primeira abertura: fechar ou alternar o tipo
  // não descarta o que a pessoa já digitou (Y14 — rascunho preservado).
  const [tipoForm, setTipoForm] = useState<"CHAMADO" | "ORCAMENTO" | null>(null);
  const [aberto, setAberto] = useState(false);
  const form = aberto ? tipoForm : null;
  const setForm = (t: "CHAMADO" | "ORCAMENTO" | null) => {
    if (t === null) { setAberto(false); return; }
    setTipoForm(t);
    setAberto(true);
  };

  return (
    <div className="min-h-screen bg-surface-page">
      {/* Cabeçalho */}
      {/* A cor da empresa marca o topo; o texto fica em tinta, com contraste garantido */}
      <header className="bg-white border-b border-surface-border border-t-4 px-5 pt-8 pb-8" style={{ borderTopColor: dados.cor }}>
        <div className="max-w-md mx-auto text-center">
          {/* Com logo, o nome vem logo abaixo: a imagem não repete o nome para o leitor de tela */}
          {dados.logo && <img src={dados.logo} alt="" className="h-14 mx-auto object-contain mb-3 rounded-lg" />}
          <h1 className={dados.logo ? "font-semibold text-ink" : "font-display text-2xl font-bold text-ink"}>{dados.empresaNome}</h1>
          {dados.boasVindas && <p className="text-sm text-ink-muted mt-2">{dados.boasVindas}</p>}
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 mt-5 pb-10 space-y-4">
        {dados.inativo && (
          <p role="status" className="rounded-card border border-atencao/30 bg-atencao-claro px-4 py-3 text-sm text-atencao-texto" data-qr-inativo>
            <span className="font-semibold">Cadastro inativo.</span> Os dados podem estar desatualizados.
          </p>
        )}

        {/* Dados do equipamento */}
        {dados.equipamento && (
          <section className="bg-white rounded-card border border-surface-border shadow-sm p-5">
            <div className="flex items-center gap-2 mb-3 text-ink">
              <Wrench className="w-4 h-4 text-primary-600" />
              <h2 className="font-semibold">{dados.equipamento.nome}</h2>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <Info termo="Tipo" valor={dados.equipamento.tipo} />
              <Info termo="Marca" valor={dados.equipamento.marca} />
              {dados.equipamento.modelo && <Info termo="Modelo" valor={dados.equipamento.modelo} />}
              {dados.equipamento.numeroSerie && <Info termo="Nº de série" valor={dados.equipamento.numeroSerie} />}
            </dl>
          </section>
        )}

        {/* Localização */}
        {dados.localizacao && (dados.localizacao.unidade || dados.localizacao.local) && (
          <section className="bg-white rounded-card border border-surface-border shadow-sm p-5">
            <div className="flex items-center gap-2 mb-2 text-ink">
              <MapPin className="w-4 h-4 text-primary-600" />
              <h2 className="font-semibold">Local</h2>
            </div>
            <p className="text-sm text-ink-muted">
              {[dados.localizacao.unidade, dados.localizacao.local].filter(Boolean).join(" · ")}
            </p>
          </section>
        )}

        {/* PMOC PR C (C2): a situação do PMOC deste equipamento */}
        {dados.pmoc && (
          <section className="bg-white rounded-card border border-surface-border shadow-sm p-5" data-qr-pmoc>
            <div className="flex items-center gap-2 mb-2 text-ink">
              <ShieldCheck className="w-4 h-4 text-ok-texto" />
              <h2 className="font-semibold">Coberto pelo PMOC</h2>
            </div>
            <p className="text-sm text-ink" data-qr-pmoc-vigencia>Plano em vigor até {dados.pmoc.vigenteAte}</p>
            {dados.pmoc.rtNome && (
              <p className="text-sm text-ink-muted" data-qr-pmoc-rt>Responsável técnico: {dados.pmoc.rtNome}{dados.pmoc.rtRegistro && ` · ${dados.pmoc.rtRegistro}`}</p>
            )}
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-ink-muted">Última manutenção do plano</dt><dd className="text-ink" data-qr-pmoc-ultima>{dados.pmoc.ultima ?? "Nenhuma ainda"}</dd></div>
              <div><dt className="text-xs text-ink-muted">Próxima prevista</dt><dd className="text-ink" data-qr-pmoc-proxima>{dados.pmoc.proxima ?? "Nenhuma prevista"}</dd></div>
            </dl>
            {dados.pmoc.documento && (
              <div className="mt-4 space-y-2">
                <a href={dados.pmoc.documento.href} {...(dados.pmoc.documento.entrar ? {} : { target: "_blank", rel: "noopener noreferrer" })} data-qr-pmoc-documento
                  className="flex items-center justify-center gap-2 w-full rounded-lg bg-primary-500 text-white px-4 py-3 text-sm font-semibold shadow-sm">
                  <FileText className="w-4 h-4" aria-hidden /> {dados.pmoc.documento.entrar ? "Documento do PMOC (entrar)" : "Documento do PMOC deste local"}
                </a>
                {dados.pmoc.documento.todos && (
                  <a href={dados.pmoc.documento.todos} data-qr-pmoc-todos className="flex items-center justify-center w-full min-h-11 rounded-lg border border-surface-border px-4 text-sm font-semibold text-ink hover:bg-surface-page">Documentos deste local</a>
                )}
              </div>
            )}
          </section>
        )}

        {/* Próxima manutenção (QA-30: a data que o cartão do PMOC já mostra não sai de novo) */}
        {dados.proxima && dados.proxima.data !== dados.pmoc?.proxima && (
          <section className="bg-white rounded-card border border-surface-border shadow-sm p-5">
            <div className="flex items-center gap-2 mb-2 text-ink">
              <CalendarClock className="w-4 h-4 text-primary-600" />
              <h2 className="font-semibold">Próxima manutenção</h2>
            </div>
            <p className="text-sm text-ink">{dados.proxima.data}</p>
            <p className="text-xs text-ink-muted">{dados.proxima.tipo}</p>
          </section>
        )}

        {/* Histórico */}
        {dados.historico.length > 0 && (
          <section className="bg-white rounded-card border border-surface-border shadow-sm p-5">
            <div className="flex items-center gap-2 mb-3 text-ink">
              <ClipboardList className="w-4 h-4 text-primary-600" />
              <h2 className="font-semibold">Histórico de manutenções</h2>
            </div>
            <ul className="space-y-3">
              {dados.historico.map((h) => (
                <li key={h.id} className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" style={{ color: h.status.cor }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-ink truncate">{h.tipo}</p>
                      <span className="text-xs text-ink-muted shrink-0">{h.data}</span>
                    </div>
                    {h.tecnico && <p className="text-xs text-ink-muted">Técnico: {h.tecnico}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {dados.historicoOculto && (
          <p className="text-center text-xs text-ink-muted">O histórico completo está disponível para clientes logados no portal.</p>
        )}
        {dados.linkEquipe && (
          <a href={dados.linkEquipe} className="flex items-center justify-center gap-2 w-full rounded-lg border border-primary-200 bg-primary-50 text-primary-700 px-4 py-3 text-sm font-semibold">
            <ClipboardList className="w-4 h-4" /> Histórico completo no sistema (equipe)
          </a>
        )}

        {/* Formulário inline — montado de vez após a primeira abertura (rascunho preservado) */}
        {tipoForm && (
          <div hidden={!aberto}>
            <FormularioSolicitacao tipo={tipoForm} token={dados.token} onFechar={() => setForm(null)} />
          </div>
        )}

        {/* Botões de ação */}
        <div className="space-y-2.5 pt-1">
          {dados.botoes.whatsapp && (
            <a href={dados.botoes.whatsapp} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 w-full rounded-lg bg-white border border-surface-border text-ink hover:bg-surface-page px-4 py-3 text-sm font-semibold">
              <MessageCircle className="w-4 h-4" /> Falar conosco
            </a>
          )}
          {/* Y14: com o formulário aberto, some o botão do tipo ativo — fica UM chamado à ação
              (o Enviar do próprio formulário); o outro botão só troca o tipo, sem perder o texto. */}
          {dados.botoes.chamado && form !== "CHAMADO" && (
            dados.botoes.chamado === "login" ? (
              <a href={loginComDestino("/portal/chamados/novo")} className="flex items-center justify-center gap-2 w-full rounded-lg bg-primary-500 text-white px-4 py-3 text-sm font-semibold shadow-sm">
                <ClipboardList className="w-4 h-4" /> Abrir chamado (entrar)
              </a>
            ) : (
              <button data-abrir-chamado onClick={() => setForm("CHAMADO")} className="flex items-center justify-center gap-2 w-full rounded-lg bg-primary-500 text-white px-4 py-3 text-sm font-semibold shadow-sm">
                <ClipboardList className="w-4 h-4" /> Abrir chamado
              </button>
            )
          )}
          {dados.botoes.orcamento && form !== "ORCAMENTO" && (
            dados.botoes.orcamento === "login" ? (
              <a href="/portal/login" className="flex items-center justify-center gap-2 w-full rounded-lg bg-white border border-primary-500 text-primary-600 px-4 py-3 text-sm font-semibold">
                <FileText className="w-4 h-4" /> Solicitar orçamento (entrar)
              </a>
            ) : (
              <button data-abrir-orcamento onClick={() => setForm("ORCAMENTO")} className="flex items-center justify-center gap-2 w-full rounded-lg bg-white border border-primary-500 text-primary-600 px-4 py-3 text-sm font-semibold">
                <FileText className="w-4 h-4" /> Solicitar orçamento
              </button>
            )
          )}
          {dados.botoes.site && (
            <a href={dados.botoes.site} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 w-full rounded-lg bg-white border border-surface-border text-ink px-4 py-3 text-sm font-semibold">
              <Globe className="w-4 h-4" /> Nosso site
            </a>
          )}
        </div>

        <p className="text-center text-[11px] text-ink-subtle pt-2">{dados.empresaNome}</p>
      </main>
    </div>
  );
}

function Info({ termo, valor }: { termo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{termo}</dt>
      <dd className="text-ink">{valor}</dd>
    </div>
  );
}

interface FotoQr { nome: string; tipo: string; tamanho: number; conteudo: string }

/** QA-25: a mesma frase da rota (app/api/qr/[token]/chamado) */
const SEM_CONTATO = "Informe um e-mail ou um telefone para a equipe responder.";

function FormularioSolicitacao({ tipo, token, onFechar }: { tipo: "CHAMADO" | "ORCAMENTO"; token: string; onFechar: () => void }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [descricao, setDescricao] = useState("");
  const [fotos, setFotos] = useState<FotoQr[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const titulo = tipo === "ORCAMENTO" ? "Solicitar orçamento" : "Abrir chamado";

  // C2: a pessoa está NA FRENTE do problema — mesma compressão do chamado do portal
  async function addFotos(files: FileList | null) {
    if (!files) return;
    setErro("");
    const novas: FotoQr[] = [];
    for (const f of Array.from(files).slice(0, 6)) {
      if (pareceVideo(f)) { setErro(MSG_VIDEO_DESLIGADO); continue; }
      try {
        const { imagem } = await reduzirImagem(f, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade);
        novas.push({ nome: f.name, tipo: "image/jpeg", tamanho: imagem.bytes, conteudo: imagem.dataUrl });
      } catch (e) {
        setErro(`“${f.name}”: ${mensagemDaFoto(e, "não foi possível abrir. Envie fotos JPG, PNG ou WEBP.")}`);
      }
    }
    setFotos((p) => [...p, ...novas].slice(0, 6));
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    // QA-25: a confirmação promete o contato "pelos dados informados": ao menos um dado de contato
    if (!email.trim() && !telefone.trim()) { setErro(SEM_CONTATO); return; }
    setErro(""); setEnviando(true);
    try {
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}/chamado`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, nome, email, telefone, descricao, fotos }),
      });
      const d = await res.json();
      if (!res.ok) { setErro(d.erro ?? "Não foi possível enviar. Tente de novo."); return; }
      setOk(d.chamadoNumero ?? "");
      // Enviado: o rascunho cumpriu o papel
      setNome(""); setEmail(""); setTelefone(""); setDescricao(""); setFotos([]);
    } catch { setErro(MSG_SEM_CONEXAO); } finally { setEnviando(false); }
  }

  async function copiarProtocolo() {
    if (!ok) return;
    try { await navigator.clipboard.writeText(ok); setCopiado(true); setTimeout(() => setCopiado(false), 2500); }
    catch { /* sem clipboard (http antigo): o protocolo segue visível para anotar */ }
  }

  // O formulário sai e a confirmação entra: o foco vai junto (o leitor de tela lê o protocolo)
  const focar = useCallback((el: HTMLElement | null) => el?.focus({ preventScroll: true }), []);

  // Y17: confirmação com protocolo COPIÁVEL e o próximo passo dito com todas as letras
  if (ok !== null) {
    return (
      <section ref={focar} tabIndex={-1} data-confirmacao-qr className="focus:outline-none bg-white rounded-card border border-ok/20 shadow-sm p-5 text-center">
        <CheckCircle2 className="w-8 h-8 text-ok-texto mx-auto mb-2" />
        <p className="font-semibold text-ink">Solicitação enviada.</p>
        {ok && (
          <>
            <p className="text-sm text-ink-muted mt-2">Protocolo</p>
            <p data-protocolo className="font-mono text-lg font-bold text-ink">{ok}</p>
            <button type="button" data-copiar-protocolo onClick={copiarProtocolo} className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-primary-500 text-primary-600 px-4 text-sm font-semibold">
              <Copy className="w-3.5 h-3.5" /> {copiado ? "Copiado" : "Copiar protocolo"}
            </button>
          </>
        )}
        <p className="text-sm text-ink-muted mt-3">
          Guarde o protocolo. A equipe recebe a solicitação e entra em contato pelos dados informados.
        </p>
        <button onClick={() => { setOk(null); onFechar(); }} className="mt-1 min-h-[44px] px-4 text-sm text-primary-600 hover:underline">Fechar</button>
      </section>
    );
  }

  const inputCls = "mt-1 w-full bg-white border border-surface-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10";
  const labelCls = "block text-sm font-semibold text-ink";

  return (
    <section data-form-qr className="bg-white rounded-card border border-surface-border shadow-sm p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold text-ink">{titulo}</h2>
        <button type="button" onClick={onFechar} aria-label="Fechar formulário" className="-m-2.5 p-2.5 text-ink-muted hover:text-ink"><X className="w-5 h-5" /></button>
      </div>
      {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 mb-3">{erro}</div>}
      <form onSubmit={enviar} className="space-y-3">
        <label className={labelCls}>
          Nome <span className="text-atrasado">*</span>
          <input className={inputCls} autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} required />
        </label>
        <p className="text-xs text-ink-muted -mb-1" data-dica-contato>Informe ao menos um contato: e-mail ou telefone.</p>
        <label className={labelCls}>
          E-mail
          <input className={inputCls} type="email" inputMode="email" autoComplete="email" placeholder="nome@empresa.com.br" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={labelCls}>
          Telefone / WhatsApp
          <input className={inputCls} type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 99999-0000" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        </label>
        <label className={labelCls}>
          {tipo === "ORCAMENTO" ? "Descreva o que precisa orçar" : "Descreva o problema"} <span className="text-atrasado">*</span>
          <textarea className={inputCls} rows={3} placeholder={tipo === "ORCAMENTO" ? "Ex.: limpeza de três aparelhos" : "Ex.: pingando, sem gelar, com ruído"} value={descricao} onChange={(e) => setDescricao(e.target.value)} required />
        </label>
        <div>
          <span className={labelCls}>Fotos (opcional)</span>
          <div className="mt-1 flex flex-wrap gap-2">
            {fotos.map((f, i) => (
              <div key={i} data-foto-qr className="relative w-20 h-20 rounded-lg overflow-hidden border border-surface-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.conteudo} alt={f.nome} className="w-full h-full object-cover" />
                <button type="button" onClick={() => setFotos((p) => p.filter((_, j) => j !== i))} aria-label={`Excluir foto ${f.nome}`} className="absolute top-0 right-0 w-9 h-9 flex items-start justify-end p-1"><span className="bg-black/60 text-white rounded-full p-1"><X className="w-3.5 h-3.5" /></span></button>
              </div>
            ))}
            {fotos.length < 6 && (
              <label className="w-20 h-20 rounded-lg border-2 border-dashed border-surface-border flex flex-col items-center justify-center text-ink-muted cursor-pointer hover:border-primary-300 focus-within:border-primary-500 focus-within:ring-4 focus-within:ring-primary-500/10">
                <Upload className="w-5 h-5" aria-hidden />
                <span className="text-xs">Adicionar</span>
                <input type="file" accept="image/*" multiple className="sr-only" aria-label="Adicionar fotos" onChange={(e) => addFotos(e.target.files)} />
              </label>
            )}
          </div>
        </div>
        <button type="submit" disabled={enviando} className="w-full min-h-[44px] rounded-lg bg-primary-500 text-white px-4 text-sm font-semibold disabled:opacity-60">
          {enviando ? "Enviando…" : "Enviar"}
        </button>
      </form>
    </section>
  );
}

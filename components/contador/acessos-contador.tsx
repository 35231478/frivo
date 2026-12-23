"use client";

import { useState } from "react";
import { AlertTriangle, Copy, MailCheck, Send, UserPlus, UserX, Users } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { mensagemDoConvite } from "@/lib/acesso/convite-estado";
import {
  LIMITE_CONTADORES, REGRA_DO_LIMITE, ROTULO_SITUACAO_CONTADOR, acoesDoContador, type SituacaoContador, type SituacaoDoLimite,
} from "@/lib/contador/acessos";
import type { ContadorTela } from "@/lib/contador/acessos-server";
import { formatarData, formatarDataHora, whatsappLink } from "@/lib/utils";

const TOM: Record<SituacaoContador, TomStatus> = { ATIVO: "ok", PENDENTE: "atencao", EXPIRADO: "atrasado", REVOGADO: "previsto" };

/** O que volta do convite (novo ou reenviado): o link só vem enquanto a pessoa nunca criou a senha */
interface Convite { contador: ContadorTela; link?: string; expiraEm?: string; emailEnviado?: boolean; erroEmail?: string; reativado?: boolean }

/**
 * Acesso e contador, PR 4: Configurações › Contador. A lista dos contadores com acesso (ativos e pendentes), o convite
 * por e-mail (no máximo LIMITE_CONTADORES), reenviar e revogar. O contador entra com o perfil somente leitura: consulta
 * o financeiro e o fiscal, sem alterar nada.
 */
/**
 * `exigeDoisFatores`: o perfil Contador da empresa exige a verificação em duas etapas (ou ainda não existe e vai nascer
 * exigindo, decisão do Edione de 22/12). Perfil antigo sem a exigência: a tela não promete o que não acontece.
 */
export function AcessosContador({ inicial, limiteInicial, empresaNome, exigeDoisFatores = false }: { inicial: ContadorTela[]; limiteInicial: SituacaoDoLimite; empresaNome: string; exigeDoisFatores?: boolean }) {
  const [contadores, setContadores] = useState(inicial);
  const [limite, setLimite] = useState(limiteInicial);
  const [convidando, setConvidando] = useState(false);
  const [convite, setConvite] = useState<Convite | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erroLinha, setErroLinha] = useState<{ id: string; erro: string } | null>(null);

  const trocar = (c: ContadorTela) =>
    setContadores((cs) => (cs.some((x) => x.id === c.id) ? cs.map((x) => (x.id === c.id ? c : x)) : [...cs, c].sort((a, b) => a.nome.localeCompare(b.nome))));

  async function acao(id: string, corpo: Record<string, unknown>) {
    setOcupado(id); setErroLinha(null);
    try {
      const res = await fetch(`/api/contadores/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErroLinha({ id, erro: d.erro ?? "Não foi possível concluir. Tente de novo." }); return null; }
      return d;
    } catch { setErroLinha({ id, erro: "Sem conexão. Tente de novo." }); return null; } finally { setOcupado(null); }
  }

  async function reenviar(c: ContadorTela) {
    const d = await acao(c.id, { acao: "reenviar" });
    if (!d) return;
    trocar(d.contador);
    setConvite(d);
  }

  async function revogar(c: ContadorTela) {
    const ok = await confirmar({
      titulo: "Revogar o acesso do contador?",
      mensagem: `${c.nome} perde o acesso na hora. Nada é apagado; para devolver o acesso, convide o mesmo e-mail.`,
      confirmarTexto: "Revogar acesso", perigo: true,
    });
    if (!ok) return;
    const d = await acao(c.id, { acao: "revogar" });
    if (!d) return;
    setContadores((cs) => cs.filter((x) => x.id !== c.id));
    setLimite(d.limite);
    if (convite?.contador.id === c.id) setConvite(null);
    toast(`Acesso de ${c.nome} revogado.`);
  }

  return (
    <div className="space-y-5" data-contadores>
      <p className="text-sm text-ink-muted">
        O contador cria a própria senha pelo link do convite.
        {exigeDoisFatores && <span className="block mt-1" data-contador-2fa>No primeiro acesso, ele também liga a verificação em duas etapas (código do celular).</span>}
      </p>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-ink-muted" data-contadores-uso>
          <span className="font-medium text-ink tabular-nums">{limite.usados} de {limite.limite}</span> contadores com acesso
          {" "}<Dica texto={REGRA_DO_LIMITE} rotulo="Quem conta no limite" className="align-middle" />
        </p>
        {!convidando && (
          <button type="button" className="btn-primary" onClick={() => { setConvidando(true); setConvite(null); }} disabled={limite.cheio} data-convidar-contador>
            <UserPlus className="w-4 h-4" aria-hidden /> Convidar contador
          </button>
        )}
      </div>
      {limite.cheio && !convidando && (
        <p className="text-sm text-ink-muted" data-contadores-cheio>
          A empresa já tem {LIMITE_CONTADORES} contadores com acesso. Revogue um para convidar outro.
        </p>
      )}

      {convite && <AvisoDoConvite convite={convite} empresaNome={empresaNome} onFechar={() => setConvite(null)} />}

      {convidando && (
        <FormConvite
          onCancelar={() => setConvidando(false)}
          onConvidado={(d) => { trocar(d.contador); setLimite(d.limite); setConvite(d); setConvidando(false); }}
        />
      )}

      <section className="rounded-card border border-surface-border" data-contadores-lista>
        {!contadores.length ? (
          <div className="px-5 py-8 text-center" data-contadores-vazio>
            <Users className="w-8 h-8 mx-auto text-ink-muted" aria-hidden />
            <p className="mt-2 text-sm font-medium text-ink">Nenhum contador com acesso</p>
            <p className="text-sm text-ink-muted">Convide o contador da empresa pelo e-mail dele.</p>
          </div>
        ) : contadores.map((c) => {
          const pode = acoesDoContador(c);
          return (
            <div key={c.id} className="border-b border-surface-linha last:border-0 px-4 sm:px-5 py-3 space-y-2" data-contador={c.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{c.nome}</p>
                  <p className="text-xs text-ink-muted truncate">{c.email}</p>
                  <p className="text-xs text-ink-muted mt-0.5" data-contador-detalhe>{detalhe(c)}</p>
                </div>
                <StatusPill tom={TOM[c.situacao]} tamanho="sm" data-contador-situacao={c.situacao}>{ROTULO_SITUACAO_CONTADOR[c.situacao]}</StatusPill>
              </div>
              <div className="flex items-center gap-4 flex-wrap text-sm">
                {pode.reenviar && (
                  <button type="button" className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline disabled:opacity-50"
                    onClick={() => reenviar(c)} disabled={ocupado === c.id} data-reenviar-contador>
                    <Send className="w-4 h-4" aria-hidden /> Reenviar convite
                  </button>
                )}
                {pode.revogar && (
                  <button type="button" className="inline-flex items-center gap-1 font-medium text-atrasado-texto hover:underline disabled:opacity-50"
                    onClick={() => revogar(c)} disabled={ocupado === c.id} data-revogar-contador>
                    <UserX className="w-4 h-4" aria-hidden /> Revogar acesso
                  </button>
                )}
              </div>
              {erroLinha?.id === c.id && <p className="text-sm text-atrasado-texto" role="alert" data-contador-erro>{erroLinha.erro}</p>}
            </div>
          );
        })}
      </section>
    </div>
  );
}

function detalhe(c: ContadorTela): string {
  if (c.situacao === "ATIVO") return c.ultimoAcesso ? `Último acesso em ${formatarData(c.ultimoAcesso)}` : "Já criou a senha; ainda não entrou";
  if (!c.convite) return "";
  const por = c.convite.enviadoPor ? ` por ${c.convite.enviadoPor}` : "";
  if (c.situacao === "PENDENTE") return `Convite de ${formatarData(c.convite.enviadoEm)}${por}, vale até ${formatarDataHora(c.convite.expiraEm)}`;
  return `O convite de ${formatarData(c.convite.enviadoEm)} venceu. Reenvie para o contador criar a senha.`;
}

function FormConvite({ onCancelar, onConvidado }: { onCancelar: () => void; onConvidado: (d: Convite & { limite: SituacaoDoLimite }) => void }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const locais: Record<string, string> = {};
    if (nome.trim().length < 2) locais.nome = "Informe o nome do contador.";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) locais.email = "Informe um e-mail válido.";
    setErros(locais); setErro(null);
    if (Object.keys(locais).length) return;
    setEnviando(true);
    try {
      const res = await fetch("/api/contadores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, email }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErros(d.campos ?? {}); setErro(d.campos ? null : d.erro ?? "Não foi possível convidar. Tente de novo."); return; }
      onConvidado(d);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <form onSubmit={enviar} className="rounded-card border border-surface-border p-4 sm:p-5 space-y-4" noValidate data-form-contador>
      <p className="text-sm font-medium text-ink">Convidar contador</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Nome" name="nome" error={erros.nome} required>
          <Input id="nome" name="nome" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" maxLength={120} />
        </FormField>
        <FormField label="E-mail" name="email" error={erros.email} required hint="O convite chega neste e-mail">
          <Input id="email" name="email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" maxLength={200} />
        </FormField>
      </div>
      {erro && <p className="text-sm text-atrasado-texto" role="alert" data-form-contador-erro>{erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancelar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="btn-primary" disabled={enviando} data-enviar-convite-contador>
          <Send className="w-4 h-4" aria-hidden /> {enviando ? "Enviando…" : "Enviar convite"}
        </button>
      </div>
    </form>
  );
}

function AvisoDoConvite({ convite, empresaNome, onFechar }: { convite: Convite; empresaNome: string; onFechar: () => void }) {
  const { contador, link, expiraEm, emailEnviado, erroEmail, reativado } = convite;
  const texto = link && expiraEm ? mensagemDoConvite({ nome: contador.nome, empresa: empresaNome, link, expiraEm }) : null;
  async function copiar() {
    if (!texto) return;
    try { await navigator.clipboard.writeText(texto); toast("Link copiado."); } catch { toast("Não foi possível copiar. Tente de novo.", "erro"); }
  }
  return (
    <div className="rounded-card border border-surface-border bg-surface-alt p-4 space-y-2" role="status" data-aviso-convite-contador>
      <p className="text-sm text-ink flex items-start gap-2">
        {link && !emailEnviado
          ? <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-atencao-texto" aria-hidden />
          : <MailCheck className="w-4 h-4 mt-0.5 shrink-0 text-ok-texto" aria-hidden />}
        <span>
          {!link && reativado
            ? <>Acesso de <strong>{contador.nome}</strong> reativado. Ele entra com a senha que já tinha (ou pelo “Esqueci minha senha”).</>
            : emailEnviado
              ? <>Convite enviado para <strong>{contador.email}</strong>. O link vale até {formatarDataHora(expiraEm)}.</>
              : <>O e-mail não saiu{erroEmail ? ` (${erroEmail.replace(/\.+$/, "")})` : ""}. Copie o link e mande para {contador.nome}; ele vale até {formatarDataHora(expiraEm)}.</>}
        </span>
      </p>
      <div className="flex items-center gap-4 flex-wrap text-sm">
        {texto && (
          <>
            <button type="button" className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline" onClick={copiar} data-copiar-link-contador>
              <Copy className="w-4 h-4" aria-hidden /> Copiar link
            </button>
            <a className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline" href={whatsappLink(null, texto)} target="_blank" rel="noreferrer" data-whatsapp-contador>
              <Send className="w-4 h-4" aria-hidden /> Mandar pelo WhatsApp
            </a>
          </>
        )}
        <button type="button" className="font-medium text-ink-muted hover:underline" onClick={onFechar}>Fechar</button>
      </div>
    </div>
  );
}

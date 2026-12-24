"use client";

import { confirmar } from "@/components/ui/avisos";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { PERMISSOES_PORTAL, whatsappLink } from "@/lib/utils";
import { mensagemDoAcesso } from "@/lib/portal/senha-provisoria";
import { KeyRound, Mail, MessageCircle, Check, AlertCircle, ShieldOff, Copy, RefreshCw, Ban, LockOpen } from "lucide-react";
import { PERMISSOES_SO_DO_ADMINISTRADOR, type PapelPortal } from "@/lib/portal/escopo-local";
import { contemTexto } from "@/lib/portal/pessoas";
import { LOCAIS_SEM_BUSCA } from "@/components/portal/seletor-de-local";

export interface AcessoChange {
  temAcesso: boolean;
  senhaProvisoria: string | null;
  acessoConcedidoEm: string | null;
  /** O papel ou os locais mudaram (deste contato ou do Administrador anterior): a lista relê os contatos */
  papelMudou?: boolean;
  /** #607, item e: bloqueado pela empresa (null = não bloqueado). Ausente = não mudou */
  acessoBloqueadoEm?: string | null;
}

/** Os locais do contato na tela: "todos" (Administrador, ou sem papel como os de hoje) ou só alguns (Usuário de local) */
type Alcance = "TODOS" | "ALGUNS";

interface Props {
  clienteId: string;
  contatoId: string;
  contatoNome: string;
  emailInicial?: string | null;
  whatsappInicial?: string | null;
  temAcesso: boolean;
  acessoConcedidoEmInicial?: string | Date | null;
  permissoesIniciais?: Record<string, boolean> | null;
  /** Acessos por local (#607, PR 3): o papel gravado (vazio = todos os locais, como sempre foi) */
  papelInicial?: PapelPortal | null;
  locaisIniciais?: { unidadeId: string; padrao: boolean }[];
  /** Os locais ativos do cliente. Sem nenhum, a escolha de locais não aparece */
  locaisDoCliente?: { id: string; nome: string }[];
  /** #607, item e: a empresa bloqueou o acesso (a senha fica; não ocupa vaga no limite) */
  bloqueadoInicial?: boolean;
  onChange?: (info: AcessoChange) => void;
}

/** CLI-07: o aviso depois do convite (a validade vem do servidor, a mesma do convite de usuário interno). */
export function textoConviteEnviado(email: string, validadeHoras?: number | null): string {
  return `Convite enviado para ${email}. O link de criar a senha vale ${validadeHoras ?? "algumas"} horas.`;
}

export function PortalAcessoContato({
  clienteId, contatoId, contatoNome, emailInicial, whatsappInicial,
  temAcesso: temAcessoInicial, acessoConcedidoEmInicial, permissoesIniciais, onChange,
  papelInicial = null, locaisIniciais = [], locaisDoCliente = [], bloqueadoInicial = false,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [email, setEmail] = useState(emailInicial ?? "");
  const [temAcesso, setTemAcesso] = useState(temAcessoInicial);
  const [bloqueado, setBloqueado] = useState(bloqueadoInicial);
  // A senha provisória é GERADA pelo sistema e só existe aqui logo depois de gerada: o servidor guarda
  // apenas o hash. Fechou o quadro ou recarregou a tela, ela some (gera-se outra, se precisar).
  const [senhaProvisoria, setSenhaProvisoria] = useState<string | null>(null);
  const [copiou, setCopiou] = useState(false);
  // Anotação C8 (16/12): o caminho é o convite (o contato cria a própria senha pelo link do e-mail). A senha provisória
  // fica em "Avançado" e só aparece sozinha quando o e-mail do convite não sai.
  const [avancado, setAvancado] = useState(false);
  // UX-5 (C1): acesso NOVO já nasce vendo o essencial — inclusive as FATURAS (o portal
  // existe para o boleto se entregar sozinho). O gestor desmarca o que não quiser.
  const PERMISSOES_PADRAO_CONCESSAO: Record<string, boolean> = {
    verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true,
    verFinanceiro: true, verBoletos: true, verValores: true,
  };
  const [perms, setPerms] = useState<Record<string, boolean>>(
    permissoesIniciais ?? (temAcessoInicial ? {} : PERMISSOES_PADRAO_CONCESSAO),
  );
  // Locais (#607, PR 3). O papel só vai no pedido quando alguém mexe aqui: o contato de hoje continua sem papel
  // Sem papel (os contatos de hoje): nenhuma opção marcada; o contato vê todos os locais, como sempre foi
  // Rede com muitos locais: a lista ganha busca, e o que já foi marcado fica à vista
  const [buscaLocal, setBuscaLocal] = useState("");
  const muitosLocais = locaisDoCliente.length > LOCAIS_SEM_BUSCA;
  const locaisVisiveis = muitosLocais ? locaisDoCliente.filter((l) => contemTexto(l.nome, buscaLocal)) : locaisDoCliente;
  const [alcance, setAlcance] = useState<Alcance | null>(papelInicial === "LOCAL" ? "ALGUNS" : papelInicial === "ADMINISTRADOR" ? "TODOS" : null);
  const [locais, setLocais] = useState<string[]>(locaisIniciais.map((l) => l.unidadeId));
  const [localPadrao, setLocalPadrao] = useState<string | null>(locaisIniciais.find((l) => l.padrao)?.unidadeId ?? locaisIniciais[0]?.unidadeId ?? null);
  const [mexeuNoPapel, setMexeuNoPapel] = useState(false);
  // Já há um Administrador: quem salva escolhe o que acontece com ele
  const [adminAtual, setAdminAtual] = useState<{ id: string; nome: string } | null>(null);
  const soDoAdministrador = (chave: string) => alcance === "ALGUNS" && (PERMISSOES_SO_DO_ADMINISTRADOR as readonly string[]).includes(chave);
  const [salvando, setSalvando] = useState(false);
  const [acao, setAcao] = useState<"salvar" | "gerar" | "convite" | "revogar" | "bloqueio" | null>(null);
  const [fb, setFb] = useState<{ t: "ok" | "erro"; m: string } | null>(null);

  const linkPortal = typeof window !== "undefined" ? `${window.location.origin}/portal/login` : "/portal/login";

  function notificar(info: Partial<AcessoChange>) {
    onChange?.({ temAcesso, senhaProvisoria, acessoConcedidoEm: null, ...info });
  }

  async function salvar(administradorAnterior?: "LOCAL" | "REVOGAR") {
    setFb(null);
    if (!email) { setFb({ t: "erro", m: "Informe o e-mail de acesso." }); return; }
    if (mexeuNoPapel && alcance === "ALGUNS" && !locais.length) { setFb({ t: "erro", m: "Escolha ao menos um local." }); return; }
    setSalvando(true); setAcao("salvar");
    try {
      const papel = mexeuNoPapel && alcance ? { papel: alcance === "ALGUNS" ? "LOCAL" : "ADMINISTRADOR", locais: alcance === "ALGUNS" ? locais : [], localPadrao } : {};
      const res = await fetch(`/api/clientes/${clienteId}/contatos/${contatoId}/acesso-portal`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, ativo: true, permissoes: perms, ...papel, ...(administradorAnterior ? { administradorAnterior } : {}) }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        if (e.administradorAtual) { setAdminAtual(e.administradorAtual); return; }
        setFb({ t: "erro", m: e.erro ?? "Não foi possível salvar. Tente de novo." }); return;
      }
      const papelMudou = mexeuNoPapel || !!administradorAnterior;
      setAdminAtual(null); setMexeuNoPapel(false);
      const data = await res.json().catch(() => ({}));
      setTemAcesso(true);
      // Convite enviado: a senha provisória não aparece (o link do e-mail basta). Sem e-mail, ela é a alternativa.
      if (data.senhaProvisoria && !data.conviteEnviado) { setSenhaProvisoria(data.senhaProvisoria); setCopiou(false); }
      // CLI-07: acesso novo sai com o convite por e-mail; se o e-mail não saiu, a senha provisória e o WhatsApp ficam
      setFb(!data.senhaProvisoria ? { t: "ok", m: "Acesso atualizado." }
        : data.conviteEnviado ? { t: "ok", m: textoConviteEnviado(email, data.validadeConviteHoras) }
        : { t: "erro", m: `Acesso liberado, mas o convite por e-mail não saiu (${String(data.conviteErro ?? "erro no envio").replace(/\.$/, "")}). Repasse a senha provisória abaixo ou pelo WhatsApp.` });
      onChange?.({ temAcesso: true, senhaProvisoria: data.conviteEnviado ? null : data.senhaProvisoria ?? null, acessoConcedidoEm: data.acessoConcedidoEm ?? null, papelMudou });
    } catch { setFb({ t: "erro", m: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); setAcao(null); }
  }

  async function gerarNova() {
    if (!(await confirmar({ mensagem: "Gerar uma nova senha provisória? A senha atual deixa de valer e o contato cria uma nova no próximo acesso.", confirmarTexto: "Gerar nova senha" }))) return;
    setFb(null); setSalvando(true); setAcao("gerar");
    try {
      const res = await fetch(`/api/clientes/${clienteId}/contatos/${contatoId}/acesso-portal`, { method: "POST" });
      if (!res.ok) { const e = await res.json().catch(() => ({})); setFb({ t: "erro", m: e.erro ?? "Não foi possível gerar a senha. Tente de novo." }); return; }
      const data = await res.json();
      setTemAcesso(true); setSenhaProvisoria(data.senhaProvisoria ?? null); setCopiou(false);
      setFb({ t: "ok", m: "Senha provisória gerada. Repasse ao contato." });
      onChange?.({ temAcesso: true, senhaProvisoria: data.senhaProvisoria ?? null, acessoConcedidoEm: data.acessoConcedidoEm ?? null });
    } catch { setFb({ t: "erro", m: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); setAcao(null); }
  }

  async function enviarConvite() {
    setFb(null); setSalvando(true); setAcao("convite");
    try {
      const res = await fetch(`/api/clientes/${clienteId}/contatos/${contatoId}/acesso-portal/convite`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setFb({ t: "erro", m: data.erro ?? "Convite não enviado." }); return; }
      setFb({ t: "ok", m: textoConviteEnviado(data.email ?? email, data.validadeHoras) });
    } catch { setFb({ t: "erro", m: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); setAcao(null); }
  }

  async function copiar() {
    if (!senhaProvisoria) return;
    try { await navigator.clipboard.writeText(senhaProvisoria); setCopiou(true); } catch { setFb({ t: "erro", m: "Não foi possível copiar. Selecione a senha e copie." }); }
  }

  async function revogar() {
    if (!(await confirmar({ titulo: "Revogar o acesso ao portal?", mensagem: "A senha do contato deixa de valer e ele não entra mais no portal. Um convite novo libera o acesso.", perigo: true, confirmarTexto: "Revogar acesso" }))) return;
    setSalvando(true); setAcao("revogar");
    try {
      const res = await fetch(`/api/clientes/${clienteId}/contatos/${contatoId}/acesso-portal`, { method: "DELETE" });
      if (res.ok) {
        setTemAcesso(false); setSenhaProvisoria(null); setBloqueado(false);
        setFb({ t: "ok", m: "Acesso revogado." });
        onChange?.({ temAcesso: false, senhaProvisoria: null, acessoConcedidoEm: null, acessoBloqueadoEm: null });
      } else {
        const e = await res.json().catch(() => ({}));
        setFb({ t: "erro", m: e.erro ?? "Não foi possível revogar o acesso. Tente de novo." });
      }
    } catch { setFb({ t: "erro", m: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); setAcao(null); }
  }

  /**
   * Bloquear (#607, item e): o contato não entra e a sessão aberta cai; a senha, o papel e os locais ficam, e a vaga
   * fica livre (decisão de 18/12). O Administrador do cliente não desbloqueia. Desbloquear volta como estava, sem convite novo, se o limite tiver vaga.
   */
  async function trocarBloqueio(bloquear: boolean) {
    if (bloquear && !(await confirmar({
      mensagem: `Bloquear o acesso de ${contatoNome}? Não entra no portal até ser desbloqueado. A vaga fica livre.`,
      perigo: true, confirmarTexto: "Bloquear acesso",
    }))) return;
    setFb(null); setSalvando(true); setAcao("bloqueio");
    try {
      const res = await fetch(`/api/clientes/${clienteId}/contatos/${contatoId}/acesso-portal/bloqueio`, { method: bloquear ? "POST" : "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setFb({ t: "erro", m: data.erro ?? "Não foi possível salvar. Tente de novo." }); return; }
      setBloqueado(bloquear); setSenhaProvisoria(null);
      setFb({ t: "ok", m: bloquear ? "Acesso bloqueado." : "Acesso desbloqueado." });
      notificar({ acessoBloqueadoEm: data.acessoBloqueadoEm ?? null });
    } catch { setFb({ t: "erro", m: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); setAcao(null); }
  }

  const msgConvite = mensagemDoAcesso({ contatoNome, link: linkPortal, email, senha: senhaProvisoria });
  const wpp = whatsappInicial ? whatsappLink(whatsappInicial, msgConvite) : `https://wa.me/?text=${encodeURIComponent(msgConvite)}`;

  if (!aberto) {
    return (
      <Button type="button" variant="secondary" onClick={() => setAberto(true)} className="text-xs h-7 px-2.5">
        <KeyRound className="w-3 h-3" /> {temAcesso ? "Gerenciar acesso ao portal" : "Dar acesso ao portal"}
      </Button>
    );
  }

  return (
    <div className="mt-2 border border-primary-200 bg-primary-50/30 rounded-lg p-3 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-primary-700 flex items-center gap-1.5">
          {/* PC-23: a situação (Acesso ativo / Aguardando 1º acesso) fica só no selo do contato, por fora: aqui ela contradizia */}
          <KeyRound className="w-3.5 h-3.5" /> Acesso ao portal
        </p>
        <button type="button" onClick={() => setAberto(false)} className="text-xs text-ink-muted hover:text-ink min-h-[44px] min-w-[44px] -my-3 px-2" data-fechar-acesso>Fechar</button>
      </div>

      {fb && (
        <div className={fb.t === "ok" ? "bg-success-50 border border-success-200 text-success-700 text-xs rounded px-2 py-1.5 flex items-center gap-1.5" : "bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-xs rounded px-2 py-1.5 flex items-center gap-1.5"}>
          {fb.t === "ok" ? <Check className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />} {fb.m}
        </div>
      )}

      {/* A senha provisória (aparece só ao liberar ou gerar nova; o e-mail de login é o campo abaixo, um só) */}
      {temAcesso && senhaProvisoria && (
        <div className="bg-white border border-surface-border rounded-lg p-2.5">
          <p className="text-[11px] font-semibold text-ink-muted">Senha provisória</p>
          <div data-senha-provisoria>
            <div className="flex items-center gap-2">
              <span className="text-sm font-mono text-ink select-all" data-senha-gerada>{senhaProvisoria}</span>
              <button type="button" onClick={copiar} className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:text-primary-800 min-h-[32px] px-1" data-copiar-senha>
                {copiou ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copiou ? "Copiada" : "Copiar"}
              </button>
            </div>
            <p className="text-[11px] text-atencao-texto">Aparece só agora. O contato cria a própria senha no 1º acesso.</p>
          </div>
        </div>
      )}

      {/* E-mail de login: um campo só (a senha é gerada pelo sistema ao liberar) */}
      <div>
        <label className="text-[11px] font-semibold text-ink" htmlFor={`email-login-${contatoId}`}>E-mail de login</label>
        <Input id={`email-login-${contatoId}`} value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="email@cliente.com" data-email-login />
      </div>

      {locaisDoCliente.length > 0 && (
        <fieldset data-locais-acesso>
          <legend className="text-[11px] font-semibold text-ink mb-1">Locais</legend>
          <div className="space-y-1">
            <label className="flex items-start gap-2 text-sm text-ink min-h-[32px]">
              <input type="radio" name={`alcance-${contatoId}`} checked={alcance === "TODOS"} onChange={() => { setAlcance("TODOS"); setMexeuNoPapel(true); }} className="mt-1" data-alcance="TODOS" />
              <span>Todos os locais <span className="text-xs text-ink-muted">(Administrador: um por cliente)</span></span>
            </label>
            <label className="flex items-start gap-2 text-sm text-ink min-h-[32px]">
              <input type="radio" name={`alcance-${contatoId}`} checked={alcance === "ALGUNS"} onChange={() => { setAlcance("ALGUNS"); setMexeuNoPapel(true); }} className="mt-1" data-alcance="ALGUNS" />
              <span>Só alguns locais <span className="text-xs text-ink-muted">(Usuário de local)</span></span>
            </label>
          </div>
          {alcance === null && (
            <p className="text-[11px] text-ink-muted mt-1" data-sem-papel>Sem papel: vê todos os locais, como sempre foi. Escolha uma opção para usar os acessos por local.</p>
          )}
          {alcance === "ALGUNS" && (
            <div className="mt-2 ml-6 space-y-1" data-escolha-locais>
              {muitosLocais && (
                <div className="space-y-1" data-busca-locais>
                  <Input type="search" value={buscaLocal} onChange={(e) => setBuscaLocal(e.target.value)} placeholder="Pesquisar local" aria-label="Pesquisar local" autoComplete="off"
                    onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                  <p className="text-[11px] text-ink-muted" role="status" data-locais-marcados>{locaisDoCliente.filter((l) => locais.includes(l.id)).map((l) => l.nome).join(", ") || "Nenhum local marcado"}</p>
                </div>
              )}
              <div className={muitosLocais ? "max-h-56 overflow-y-auto rounded-lg border border-surface-border px-2 py-1" : "space-y-1"}>
              {muitosLocais && !locaisVisiveis.length && <p className="py-2 text-sm text-ink-muted">Nenhum local com esse nome.</p>}
              {locaisVisiveis.map((l) => (
                <label key={l.id} className="flex items-center gap-2 text-sm text-ink min-h-[32px]">
                  <input
                    type="checkbox" checked={locais.includes(l.id)} data-local={l.id}
                    onChange={(e) => {
                      setMexeuNoPapel(true);
                      const novo = e.target.checked ? [...locais, l.id] : locais.filter((x) => x !== l.id);
                      setLocais(novo);
                      setLocalPadrao(localPadrao && novo.includes(localPadrao) ? localPadrao : novo[0] ?? null);
                    }}
                  />
                  {l.nome}
                </label>
              ))}
              </div>
              {locais.length > 1 && (
                <label className="block text-[11px] font-semibold text-ink pt-1">
                  Local padrão do chamado
                  <select value={localPadrao ?? ""} onChange={(e) => { setLocalPadrao(e.target.value); setMexeuNoPapel(true); }} className="mt-1 block w-full sm:w-64 h-9 rounded-lg border border-surface-border bg-white px-2 text-sm font-normal" data-local-padrao>
                    {locais.map((id) => <option key={id} value={id}>{locaisDoCliente.find((l) => l.id === id)?.nome ?? id}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}
        </fieldset>
      )}

      <div>
        <p className="text-[11px] font-semibold text-ink mb-1">Permissões</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 divide-y divide-surface-linha sm:divide-y-0">
          {PERMISSOES_PORTAL.map((p) => (
            <ToggleSwitch key={p.chave} label={p.label} checked={!!perms[p.chave] && !soDoAdministrador(p.chave)} disabled={soDoAdministrador(p.chave)} onChange={(v) => setPerms((s) => ({ ...s, [p.chave]: v }))} />
          ))}
        </div>
        {alcance === "ALGUNS" && (
          <p className="text-[11px] text-ink-muted mt-1" data-so-do-administrador>Faturas, boletos, valores, aprovação de faturas e pedido de compra ficam só com o Administrador.</p>
        )}
      </div>

      {adminAtual && (
        <div className="border border-atencao/30 bg-atencao-claro rounded-lg p-2.5 space-y-2" data-trocar-administrador>
          <p className="text-xs text-atencao-texto">{adminAtual.nome} é o Administrador deste cliente. Para {contatoNome} ser o Administrador, o que acontece com {adminAtual.nome}?</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" className="text-xs h-8" loading={salvando && acao === "salvar"} onClick={() => salvar("LOCAL")} data-anterior="LOCAL">Passa a Usuário de local</Button>
            <Button type="button" variant="secondary" className="text-xs h-8" loading={salvando && acao === "salvar"} onClick={() => salvar("REVOGAR")} data-anterior="REVOGAR">Revogar o acesso</Button>
            <button type="button" className="text-xs font-medium text-ink-muted hover:text-ink min-h-[32px] px-1" onClick={() => setAdminAtual(null)}>Cancelar</button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" loading={salvando && acao === "salvar"} onClick={() => salvar()} className="text-xs h-8" data-salvar-acesso><Check className="w-3.5 h-3.5" /> {temAcesso ? "Salvar acesso" : "Enviar convite de acesso"}</Button>
        {temAcesso && !bloqueado && (
          <>
            <Button type="button" variant="secondary" loading={salvando && acao === "convite"} onClick={enviarConvite} className="text-xs h-8" data-convite-email><Mail className="w-3.5 h-3.5" /> Reenviar convite</Button>
            <a href={wpp} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-medium text-success-700 hover:text-success-800" data-convite-whatsapp><MessageCircle className="w-3.5 h-3.5" /> Convite WhatsApp</a>
            <button type="button" onClick={() => setAvancado((v) => !v)} aria-expanded={avancado} className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink min-h-[32px] px-1" data-acesso-avancado>Avançado</button>
          </>
        )}
        {temAcesso && (
          <div className="flex items-center gap-3 ml-auto">
            {bloqueado ? (
              <Button type="button" variant="secondary" loading={salvando && acao === "bloqueio"} onClick={() => trocarBloqueio(false)} className="text-xs h-8" data-desbloquear><LockOpen className="w-3.5 h-3.5" /> Desbloquear</Button>
            ) : (
              <button type="button" disabled={salvando} onClick={() => trocarBloqueio(true)} className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-atrasado-texto min-h-[32px]" data-bloquear><Ban className="w-3.5 h-3.5" /> Bloquear</button>
            )}
            <button type="button" onClick={revogar} className="inline-flex items-center gap-1 text-xs font-medium text-atrasado hover:text-atrasado-texto min-h-[32px]" data-revogar><ShieldOff className="w-3.5 h-3.5" /> Revogar acesso</button>
          </div>
        )}
      </div>
      {temAcesso && bloqueado && (
        <p className="text-[11px] text-ink-muted" data-acesso-bloqueado>Bloqueado: não entra no portal e não ocupa vaga.</p>
      )}
      {temAcesso && !bloqueado && avancado && (
        <div className="flex flex-wrap items-center gap-2 border-t border-surface-linha pt-2" data-acesso-avancado-painel>
          <p className="text-[11px] text-ink-muted w-full">Para quem não recebe o e-mail: uma senha provisória que o contato troca no 1º acesso.</p>
          <Button type="button" variant="secondary" loading={salvando && acao === "gerar"} onClick={gerarNova} className="text-xs h-8" data-gerar-senha><RefreshCw className="w-3.5 h-3.5" /> Gerar senha provisória</Button>
        </div>
      )}
    </div>
  );
}

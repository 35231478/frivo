"use client";

import { useEffect, useState } from "react";
import { cn, formatarData } from "@/lib/utils";
import { PortalAcessoContato, type AcessoChange } from "@/components/forms/portal-acesso-contato";
import { PortalHistorico } from "@/components/forms/portal-historico";
import { AtalhoCadastrarContatos } from "@/components/forms/atalho-contatos";
import { Loader2, UserCircle, Mail, Headset, MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { contemTexto } from "@/lib/portal/pessoas";
import { textoDoPapel } from "@/lib/portal/limite-acessos";
import type { PapelPortal } from "@/lib/portal/escopo-local";
import { PrimeiraVez, ErroAoCarregar, SemResultado } from "@/components/ui/sem-dado";

/** A aba Portal (#607, PR 3): o limite do cliente e os locais ativos dele */
interface Acessos {
  limite: number; limiteDaFicha: number | null; limitePadrao: number; usados: number; valendo: boolean;
  locais: { id: string; nome: string }[];
  /** #607, item e: o Administrador do cliente gerencia os Usuários de local pelo portal ("Pessoas") */
  autogestao?: boolean;
}

interface Contato {
  id: string;
  nome: string;
  email?: string | null;
  whatsapp?: string | null;
  temAcesso?: boolean;
  acessoConcedidoEm?: string | null;
  permissoes?: Record<string, boolean> | null;
  /** Ainda não criou a própria senha (1º acesso pendente) */
  trocarSenha?: boolean;
  /** A última entrada no portal (PC-23: o escritório vê quem usa o acesso) */
  ultimoAcesso?: string | null;
  /** Acessos por local (#607): vazio = todos os locais, como sempre foi */
  papelPortal?: PapelPortal | null;
  locaisPortal?: { unidadeId: string; padrao: boolean }[];
  /** #607, item e: a empresa bloqueou o acesso (vazio = não bloqueado) */
  acessoBloqueadoEm?: string | null;
  /** #607, item c: o Administrador do cliente que convidou pelo portal (vazio = a empresa) */
  convidadoPorContatoId?: string | null;
}

type Situacao = "ATIVO" | "CONVITE" | "BLOQUEADO" | "INATIVO" | "SEM";
/**
 * A situação do acesso, com os nomes do portal (Pessoas): Ativo, Convite enviado, Bloqueado, Inativo. "Convite enviado"
 * é quem ainda não criou a própria senha; "Inativo", quem já teve acesso e foi revogado; "Sem acesso", quem nunca teve.
 */
export function situacaoDoContato(c: Pick<Contato, "temAcesso" | "trocarSenha" | "acessoBloqueadoEm" | "acessoConcedidoEm">): Situacao {
  if (!c.temAcesso) return c.acessoConcedidoEm ? "INATIVO" : "SEM";
  if (c.acessoBloqueadoEm) return "BLOQUEADO";
  return c.trocarSenha ? "CONVITE" : "ATIVO";
}
const SITUACAO: Record<Situacao, { texto: string; classe: string; dica?: string }> = {
  ATIVO: { texto: "Ativo", classe: "bg-success-50 text-success-700" },
  CONVITE: { texto: "Convite enviado", classe: "bg-atencao-claro text-atencao-texto", dica: "O contato ainda não entrou para criar a própria senha." },
  BLOQUEADO: { texto: "Bloqueado", classe: "bg-atrasado-claro text-atrasado-texto", dica: "Não entra no portal até ser desbloqueado. Não ocupa vaga." },
  INATIVO: { texto: "Inativo", classe: "bg-surface-linha text-ink-muted" },
  SEM: { texto: "Sem acesso", classe: "bg-surface-linha text-ink-muted" },
};

/** Acima disto (a rede com um contato por local), a lista ganha a pesquisa */
export const CONTATOS_SEM_BUSCA = 10;

/**
 * Aba Portal: lista todos os contatos do cliente e, para cada um, permite conceder,
 * revelar, redefinir e revogar o acesso ao portal (reutiliza PortalAcessoContato).
 */
export function PortalContatos({ clienteId, ativo, consulta = false, onGerenciar, linkContatos, onAcessoLiberado }: {
  clienteId: string; ativo: boolean; onGerenciar: () => void;
  /** Na ficha em consulta os acessos ficam desligados (o caminho é o Editar); a pesquisa continua valendo */
  consulta?: boolean;
  /** QA-26: na ficha em consulta, o "Cadastrar contatos" é um link para a edição (components/forms/atalho-contatos) */
  linkContatos?: string;
  /** O servidor liga o portal do cliente ao liberar um contato: a chave "Portal ativo" da ficha acompanha */
  onAcessoLiberado?: () => void;
}) {
  const [contatos, setContatos] = useState<Contato[] | null>(null);
  const [acessos, setAcessos] = useState<Acessos | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [busca, setBusca] = useState("");
  // Recarregar: `contatos` quando o papel mudou (o deste contato e o do Administrador anterior); `limite` a cada acesso
  const [recarga, setRecarga] = useState({ contatos: 0, limite: 0 });

  useEffect(() => {
    if (!ativo) return;
    let cancelado = false;
    if (recarga.contatos === 0) setContatos(null);
    fetch(`/api/clientes/${clienteId}/contatos`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (!cancelado) { setContatos(Array.isArray(d) ? d : []); setFalhou(false); } })
      .catch(() => { if (!cancelado) setFalhou(true); });
    return () => { cancelado = true; };
  }, [clienteId, ativo, recarga.contatos, tentativa]);

  useEffect(() => {
    if (!ativo) return;
    let cancelado = false;
    fetch(`/api/clientes/${clienteId}/portal-acessos`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelado) setAcessos(d && Array.isArray(d.locais) ? d : null); })
      .catch(() => { if (!cancelado) setAcessos(null); });
    return () => { cancelado = true; };
  }, [clienteId, ativo, recarga.limite]);

  function onAcessoChange(id: string, info: AcessoChange) {
    setContatos((prev) => (prev ?? []).map((c) => c.id === id
      ? {
          ...c,
          temAcesso: info.temAcesso,
          acessoConcedidoEm: info.acessoConcedidoEm ?? c.acessoConcedidoEm,
          acessoBloqueadoEm: info.acessoBloqueadoEm !== undefined ? info.acessoBloqueadoEm : c.acessoBloqueadoEm,
          // senha provisória nova: o contato volta a dever o 1º acesso
          trocarSenha: info.senhaProvisoria ? true : info.temAcesso ? c.trocarSenha : false,
        }
      : c));
    if (info.temAcesso) onAcessoLiberado?.();
    // A contagem do limite vem de novo do servidor; o papel e os locais (e os do Administrador anterior), se mudaram
    setRecarga((r) => ({ contatos: r.contatos + (info.papelMudou ? 1 : 0), limite: r.limite + 1 }));
  }

  const nomeDoLocal = (id: string) => acessos?.locais.find((l) => l.id === id)?.nome ?? "Local inativo";
  // Quem convidou (#607, item e): o Administrador do cliente, pelo portal; vazio = a empresa, por esta aba
  const quemConvidou = (c: Contato) => {
    if (!c.convidadoPorContatoId) return "Liberado pela empresa";
    const nome = contatos?.find((x) => x.id === c.convidadoPorContatoId)?.nome;
    return nome ? `Convidado por ${nome}, pelo portal` : "Convidado pelo portal";
  };

  if (falhou && contatos === null) return <ErroAoCarregar oque="os contatos" onTentar={() => { setFalhou(false); setTentativa((n) => n + 1); }} />;
  if (contatos === null) {
    return <div className="flex items-center gap-2 text-sm text-ink-muted py-3"><Loader2 className="w-4 h-4 animate-spin" /> Carregando contatos…</div>;
  }

  if (contatos.length === 0) {
    return (
      <PrimeiraVez icone={Headset} frase="Nenhum contato cadastrado para conceder acesso." acao={<AtalhoCadastrarContatos onGerenciar={onGerenciar} linkContatos={linkContatos} />} />
    );
  }

  const muitos = contatos.length > CONTATOS_SEM_BUSCA;
  const visiveis = muitos ? contatos.filter((c) => [c.nome, c.email, ...(c.locaisPortal ?? []).map((l) => nomeDoLocal(l.unidadeId))].some((t) => contemTexto(t ?? "", busca))) : contatos;

  // Grava sozinho (cada acesso na hora): não arma o "Sair sem salvar?" do formulário em volta
  return (
    <div className="space-y-2" data-sem-aviso>
      <p className="text-xs text-ink-muted mb-1">
        Ao liberar, o convite segue por e-mail. A senha provisória aparece uma vez.
      </p>
      <fieldset disabled={consulta} className="min-w-0 space-y-2 empty:hidden">
      {acessos && <LimiteDeAcessos clienteId={clienteId} acessos={acessos} onSalvo={() => setRecarga((r) => ({ ...r, limite: r.limite + 1 }))} />}
      {acessos && <PortalHistorico clienteId={clienteId} versao={recarga.limite} />}
      {acessos && <Autogestao clienteId={clienteId} ligada={acessos.autogestao === true} onSalvo={(v) => setAcessos((a) => (a ? { ...a, autogestao: v } : a))} />}
      </fieldset>
      {muitos && (
        <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar por nome, e-mail ou local" aria-label="Pesquisar contato" autoComplete="off"
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} data-busca-contatos />
      )}
      {muitos && !visiveis.length && <SemResultado compacto frase="Nenhum contato encontrado." rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} />}
      <fieldset disabled={consulta} className="min-w-0 space-y-2 empty:hidden">
      {visiveis.map((c) => {
        const temAcesso = !!c.temAcesso;
        const situacao = situacaoDoContato(c);
        return (
          <div key={c.id} className="border border-surface-border rounded-lg p-3 space-y-2">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink flex items-center gap-1.5"><UserCircle className="w-4 h-4 text-primary-600" /> {c.nome}</p>
                <p className="text-xs text-ink-muted flex items-center gap-1"><Mail className="w-3 h-3" /> {c.email || "sem e-mail"}</p>
                {(acessos?.locais.length ?? 0) > 0 && (
                  <p className="text-xs text-ink-muted flex items-center gap-1" data-papel-portal={c.papelPortal ?? "sem"}>
                    <MapPin className="w-3 h-3" /> {textoDoPapel(c.papelPortal, (c.locaisPortal ?? []).map((l) => ({ nome: nomeDoLocal(l.unidadeId), padrao: l.padrao })))}
                  </p>
                )}
                {temAcesso && (
                  <p className="text-xs text-ink-muted" data-quem-convidou>
                    {quemConvidou(c)}
                    {situacao !== "CONVITE" && (
                      <>{" · "}<span data-ultimo-acesso-portal>{c.ultimoAcesso ? `Último acesso ${formatarData(c.ultimoAcesso)}` : "Ainda não entrou"}</span></>
                    )}
                  </p>
                )}
              </div>
              <span
                className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full", SITUACAO[situacao].classe)}
                title={SITUACAO[situacao].dica}
                data-situacao-portal={situacao.toLowerCase()}
              >
                {SITUACAO[situacao].texto}
              </span>
            </div>
            <PortalAcessoContato
              clienteId={clienteId}
              contatoId={c.id}
              contatoNome={c.nome}
              emailInicial={c.email}
              whatsappInicial={c.whatsapp}
              temAcesso={temAcesso}
              acessoConcedidoEmInicial={c.acessoConcedidoEm}
              permissoesIniciais={c.permissoes ?? null}
              papelInicial={c.papelPortal ?? null}
              locaisIniciais={c.locaisPortal ?? []}
              locaisDoCliente={acessos?.locais ?? []}
              bloqueadoInicial={!!c.acessoBloqueadoEm}
              onChange={(info) => onAcessoChange(c.id, info)}
            />
          </div>
        );
      })}
      </fieldset>
    </div>
  );
}

/**
 * O limite de acessos do cliente (#607, item b): "2 de 4 acessos em uso" e o número, que a empresa troca (vazio volta ao
 * padrão: um por local, mais o Administrador). Antes de alguém ter papel, o limite só vale se a empresa puser um número.
 */
function LimiteDeAcessos({ clienteId, acessos, onSalvo }: { clienteId: string; acessos: Acessos; onSalvo: () => void }) {
  const [valor, setValor] = useState(acessos.limiteDaFicha != null ? String(acessos.limiteDaFicha) : "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { setValor(acessos.limiteDaFicha != null ? String(acessos.limiteDaFicha) : ""); }, [acessos.limiteDaFicha]);
  const mudou = valor.trim() !== (acessos.limiteDaFicha != null ? String(acessos.limiteDaFicha) : "");
  const cheio = acessos.valendo && acessos.usados >= acessos.limite;

  async function salvar() {
    setErro(null);
    const limite = valor.trim() === "" ? null : Number(valor);
    if (limite !== null && (!Number.isInteger(limite) || limite < 1)) { setErro("Informe um número inteiro a partir de 1, ou deixe vazio para o padrão."); return; }
    setSalvando(true);
    try {
      const r = await fetch(`/api/clientes/${clienteId}/portal-acessos`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ limite }) });
      if (!r.ok) { const e = await r.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível salvar o limite. Tente de novo."); return; }
      onSalvo();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="border border-surface-border rounded-lg p-3 flex flex-wrap items-end gap-x-4 gap-y-2" data-limite-acessos>
      {/* basis-56: no celular, o texto ocupa a linha e o campo desce (antes, o texto ficava espremido numa coluna) */}
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold text-ink" data-acessos-em-uso>
          {acessos.usados} de {acessos.limite} {acessos.limite === 1 ? "acesso" : "acessos"} em uso
        </p>
        <p className={cn("text-xs", cheio ? "text-atencao-texto" : "text-ink-muted")}>
          {cheio ? "Limite atingido. Revogue um acesso ou aumente o limite."
            : acessos.valendo ? "Contam os acessos ativos e os convites enviados. Bloquear ou revogar libera a vaga."
            : "O limite passa a valer quando alguém recebe papel ou quando o número é trocado aqui."}
        </p>
      </div>
      <div className="flex items-end gap-2">
        <label className="text-[11px] font-semibold text-ink flex flex-col gap-1">
          Limite
          <Input value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={`Padrão: ${acessos.limitePadrao}`} className="w-32" data-limite-input />
        </label>
        <Button type="button" variant="secondary" className="text-xs h-9" disabled={!mudou} loading={salvando} onClick={salvar} data-salvar-limite>Salvar limite</Button>
      </div>
      {erro && <p className="text-xs text-atrasado-texto w-full">{erro}</p>}
    </div>
  );
}

/**
 * A autogestão (#607, item e): ligada, o Administrador do cliente vê "Pessoas" no portal e convida, reenvia o convite,
 * inativa e troca os locais dos Usuários de local, dentro do limite. A empresa continua vendo e podendo tudo aqui.
 */
function Autogestao({ clienteId, ligada, onSalvo }: { clienteId: string; ligada: boolean; onSalvo: (v: boolean) => void }) {
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function trocar(v: boolean) {
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(`/api/clientes/${clienteId}/portal-acessos`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autogestao: v }) });
      if (!r.ok) { const e = await r.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      onSalvo(v);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="border border-surface-border rounded-lg px-3" data-autogestao={ligada ? "ligada" : "desligada"}>
      <ToggleSwitch
        checked={ligada} disabled={salvando} onChange={trocar}
        label="O Administrador do cliente convida e inativa os usuários de local"
        description={ligada ? "No portal, o Administrador vê “Pessoas”. A equipe continua podendo tudo nesta aba." : "Só a equipe gerencia os acessos, por esta aba."}
      />
      {erro && <p className="text-xs text-atrasado-texto pb-2">{erro}</p>}
    </div>
  );
}

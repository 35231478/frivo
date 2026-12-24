"use client";

import { aVista } from "@/components/ui/a-vista";
import { fraseDoErro } from "@/lib/forms/erros";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { SecaoInativos } from "@/components/forms/secao-inativos";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { WhatsAppInput } from "@/components/ui/whatsapp-input";
import { PhoneInput } from "@/components/ui/phone-input";
import type { ContatoCliente } from "@prisma/client";
import type { ContatoSeguro } from "@/lib/contato-cliente";
import { Plus, Pencil, X, Check, UserCircle, ChevronDown, ChevronRight, Star, Phone, Mail } from "lucide-react";
import { comparaNatural } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { usePermissoes } from "@/components/providers/permissoes-provider";

/** Contato como vem da API: sem hash/senha do portal. */
type Contato = ContatoSeguro<ContatoCliente>;

interface ContatoFormData {
  nome: string;
  cargo: string;
  matricula: string;
  tipo: string; // preservado internamente (não editável aqui); uso definido na aba Comunicação
  telefone: string;
  whatsapp: string;
  email: string;
  principal: boolean;
}

const emptyForm: ContatoFormData = {
  nome: "", cargo: "", matricula: "", tipo: "OUTRO", telefone: "", whatsapp: "", email: "", principal: false,
};

interface ContatosManagerProps {
  clienteId: string;
  contatosIniciais: Contato[];
  /** Contatos inativados: a seção "Inativos" reativa por aqui */
  inativosIniciais?: Contato[];
  /** Sugestão (e-mail/telefone) da consulta de CNPJ; o nonce abre "Novo contato" já preenchido. */
  sugestao?: { nome?: string; email?: string; telefone?: string } | null;
  prefillNonce?: number;
  /** Avisa a ficha a cada mudança nos contatos ativos: o título "Contatos (N)" e o "Contato responsável" dos locais. */
  onContatos?: (ativos: Contato[]) => void;
  /** Ficha do cliente (como no Field): o título vem na mesma linha do "Novo contato"; sem contatos, só o aviso curto */
  titulo?: ReactNode;
  /** Cliente órgão público: o contato pode ter a matrícula (o fiscal e o gestor do contrato) */
  comMatricula?: boolean;
}

export function ContatosManager({ clienteId, contatosIniciais, inativosIniciais = [], sugestao, prefillNonce, onContatos, titulo, comMatricula = false }: ContatosManagerProps) {
  // Incluir, editar, tornar principal e inativar pedem Clientes › Editar, como a rota; quem só visualiza abre cada contato e vê os dados
  const podeEditar = usePermissoes().pode("clientes", "editar");
  const [contatos, setContatos] = useState<Contato[]>(contatosIniciais);
  const avisar = useRef(onContatos);
  avisar.current = onContatos;
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    avisar.current?.(contatos);
  }, [contatos]);
  // Quem parou de receber avisos opcionais por e-mail (o link do rodapé ou o portal). Sem resposta, só não mostra
  const [parados, setParados] = useState<{ email: string; avisos: string[] }[]>([]);
  useEffect(() => {
    let vale = true;
    fetch(`/api/clientes/${clienteId}/avisos-parados`).then((r) => (r.ok ? r.json() : [])).then((d) => { if (vale && Array.isArray(d)) setParados(d); }).catch(() => {});
    return () => { vale = false; };
  }, [clienteId]);
  const [inativos, setInativos] = useState<Contato[]>(inativosIniciais);
  const [editando, setEditando] = useState<string | "novo" | null>(null);
  const [expandido, setExpandido] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<ContatoFormData>(emptyForm);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  // Consulta de CNPJ (edição): abre "Novo contato" já preenchido, sem duplicar quem já existe.
  const nonceAnterior = useRef(prefillNonce);
  useEffect(() => {
    if (prefillNonce === undefined || prefillNonce === nonceAnterior.current) return;
    nonceAnterior.current = prefillNonce;
    const email = (sugestao?.email ?? "").trim();
    const telefone = (sugestao?.telefone ?? "").trim();
    if (!email && !telefone) return;
    const jaTem = contatos.some((c) =>
      (email && (c.email ?? "").trim().toLowerCase() === email.toLowerCase()) ||
      (!email && telefone && (c.telefone ?? "").replace(/\D/g, "") === telefone.replace(/\D/g, "")));
    if (jaTem || editando) return;
    setForm({ ...emptyForm, nome: sugestao?.nome ?? "", email, telefone, principal: contatos.length === 0 });
    setEditando("novo");
    setErro("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillNonce]);

  function toggleExpand(id: string) {
    setExpandido((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  function abrirNovo() {
    setForm({ ...emptyForm, principal: contatos.length === 0 });
    setEditando("novo");
    setErro("");
  }

  const doContato = (c: Contato): ContatoFormData => ({
    nome: c.nome, cargo: c.cargo ?? "", matricula: c.matricula ?? "", tipo: c.tipo,
    telefone: c.telefone ?? "", whatsapp: c.whatsapp ?? "",
    email: c.email ?? "", principal: c.principal,
  });
  function abrirEditar(c: Contato) {
    setForm(doContato(c));
    setEditando(c.id);
    setExpandido((prev) => { const n = new Set(prev); n.add(c.id); return n; });
    setErro("");
  }

  function cancelar() { setEditando(null); setErro(""); }
  function updateField(field: keyof ContatoFormData, value: any) { setForm((f) => ({ ...f, [field]: value })); }

  async function salvar() {
    if (!form.nome.trim()) { setErro("Nome do contato é obrigatório."); return; }
    setSalvando(true); setErro("");
    try {
      if (editando === "novo") {
        const res = await fetch(`/api/clientes/${clienteId}/contatos`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
        });
        if (!res.ok) { const e = await res.json(); setErro(fraseDoErro(e, "Não foi possível criar o contato. Tente de novo.")); return; }
        const novo = await res.json();
        setContatos((prev) => [...prev, novo]);
      } else {
        const aberto = contatos.find((c) => c.id === editando);
        const res = await gravarConferindoMudanca(`/api/clientes/${clienteId}/contatos/${editando}`, { ...form, ...(aberto && { antes: doContato(aberto) }) });
        if (!res.ok) { const e = await res.json(); setErro(fraseDoErro(e, "Não foi possível atualizar. Tente de novo.")); return; }
        const atualizado = await res.json();
        setContatos((prev) => prev.map((c) => (c.id === editando ? atualizado : c)));
      }
      setEditando(null);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  // "Tornar principal" (como nos locais): o servidor tira o principal anterior na mesma transação
  async function marcarPrincipal(id: string) {
    setErro("");
    try {
      const res = await fetch(`/api/clientes/${clienteId}/contatos/${id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ _marcarPrincipal: true }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível tornar este contato o principal. Tente de novo."); return; }
      setContatos((prev) => prev.map((c) => ({ ...c, principal: c.id === id })));
    } catch { setErro("Sem conexão. Tente de novo."); }
  }

  // Inativar e reativar pelo botão padrão dos cadastros (InativarRegistro): o mesmo texto e o impacto
  // (GET …/contatos/[id]/impacto: acesso ao portal e contato principal).
  function inativado(c: Contato) {
    setContatos((prev) => prev.filter((x) => x.id !== c.id));
    setInativos((prev) => [...prev, { ...c, ativo: false }].sort((a, b) => comparaNatural(a.nome, b.nome)));
  }
  function reativado(c: Contato, dados?: Contato) {
    setInativos((prev) => prev.filter((x) => x.id !== c.id));
    setContatos((prev) => [...prev, { ...c, ...dados, ativo: true }]);
  }

  function renderForm() {
    return (
      <div className="border border-frivo-200 bg-frivo-50/30 rounded-lg p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-frivo-800">{editando === "novo" ? "Novo contato" : "Editar contato"}</h4>
          <button type="button" onClick={cancelar} className="text-ink-muted hover:text-ink"><X className="w-4 h-4" /></button>
        </div>
        <FormGrid>
          <FormField label="Nome" required><Input value={form.nome} onChange={(e) => updateField("nome", e.target.value)} placeholder="Nome completo" /></FormField>
          <FormField label="Cargo"><Input value={form.cargo} onChange={(e) => updateField("cargo", e.target.value)} placeholder="Ex: Gerente, Coordenador" /></FormField>
        </FormGrid>
        <FormGrid>
          <FormField label="E-mail"><Input value={form.email} onChange={(e) => updateField("email", e.target.value)} type="email" placeholder="email@empresa.com" /></FormField>
          <FormField label="Telefone"><PhoneInput value={form.telefone} onChange={(e: any) => updateField("telefone", e.target.value)} placeholder="(00) 0000-0000" /></FormField>
        </FormGrid>
        <FormGrid>
          <FormField label="WhatsApp"><WhatsAppInput value={form.whatsapp} onChange={(e: any) => updateField("whatsapp", e.target.value)} placeholder="(00) 00000-0000" /></FormField>
          {(comMatricula || form.matricula) && <FormField label="Matrícula" dica="A matrícula do servidor no órgão. Sai na fatura quando o contato é o fiscal do contrato."><Input value={form.matricula} onChange={(e) => updateField("matricula", e.target.value)} maxLength={40} /></FormField>}
        </FormGrid>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={cancelar}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar}><Check className="w-4 h-4" /> Salvar</Button>
        </div>
      </div>
    );
  }

  const ordenados = [...contatos].sort((a, b) => {
    if (a.principal && !b.principal) return -1;
    if (!a.principal && b.principal) return 1;
    return comparaNatural(a.nome, b.nome);
  });

  // Grava sozinho (cada contato na hora): não arma o "Sair sem salvar?" do formulário em volta
  return (
    <div className="space-y-2" data-sem-aviso>
      {titulo && (
        <div className="flex items-center justify-between gap-2 pb-1" data-topo-contatos>
          {titulo}
          {podeEditar && !editando && (
            <Button type="button" variant="secondary" size="sm" onClick={abrirNovo} data-novo-contato>
              <Plus className="w-4 h-4" /> Novo contato
            </Button>
          )}
        </div>
      )}
      {erro && <div ref={aVista} className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}

      {ordenados.length === 0 && !editando && (
        <PrimeiraVez compacto frase="Nenhum contato cadastrado." data-sem-contatos />
      )}

      {ordenados.map((c) => {
        if (editando === c.id) return <div key={c.id}>{renderForm()}</div>;
        const aberto = expandido.has(c.id);
        return (
          <div key={c.id} className="border border-surface-border rounded-lg overflow-hidden">
            <button type="button" onClick={() => toggleExpand(c.id)} className="flex items-center justify-between w-full p-3 text-left hover:bg-surface-page transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <UserCircle className="w-4 h-4 text-ink-muted shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-ink">{c.nome}</span>
                    {c.principal && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-1.5 py-0.5 rounded-full">
                        <Star className="w-2.5 h-2.5 fill-current" /> Principal
                      </span>
                    )}
                  </div>
                  {(c.cargo || c.matricula) && <p className="text-xs text-ink-muted">{[c.cargo, c.matricula && `matrícula ${c.matricula}`].filter(Boolean).join(" · ")}</p>}
                </div>
              </div>
              {aberto ? <ChevronDown className="w-4 h-4 text-ink-muted" /> : <ChevronRight className="w-4 h-4 text-ink-muted" />}
            </button>
            {aberto && (
              <div className="border-t border-surface-linha p-3 space-y-2 bg-surface-page/50">
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  {c.email && <div className="flex items-center gap-1"><Mail className="w-3 h-3 text-ink-muted" /> <a href={`mailto:${c.email}`} className="text-frivo-600 hover:underline">{c.email}</a></div>}
                  {c.telefone && <div className="flex items-center gap-1"><Phone className="w-3 h-3 text-ink-muted" /> <a href={`tel:${c.telefone.replace(/\D/g, "")}`} className="text-ink">{c.telefone}</a></div>}
                  {c.whatsapp && <div className="flex items-center gap-1"><span className="text-ok-texto text-[10px] font-bold">WA</span> <a href={`https://wa.me/55${c.whatsapp.replace(/\D/g, "")}`} target="_blank" className="text-ink">{c.whatsapp}</a></div>}
                </div>
                {podeEditar && (
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    <Button type="button" variant="secondary" onClick={() => abrirEditar(c)} className="text-xs h-7 px-2.5"><Pencil className="w-3 h-3" /> Editar</Button>
                    {!c.principal && (
                      <Button type="button" variant="secondary" onClick={() => marcarPrincipal(c.id)} className="text-xs h-7 px-2.5" data-tornar-principal={c.id}>
                        <Star className="w-3 h-3" /> Tornar principal
                      </Button>
                    )}
                    <InativarRegistro url={`/api/clientes/${clienteId}/contatos/${c.id}`} modulo="clientes" acaoInativar="editar" acaoReativar="editar"
                      ativo nome={c.nome} entidade="contato" variante="botao" comMotivo={false}
                      className="text-xs h-7 px-2.5 py-0 gap-1 border-transparent bg-transparent [&_svg]:w-3 [&_svg]:h-3"
                      aoConcluir={() => inativado(c)} />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {editando === "novo" && renderForm()}

      {parados.length > 0 && (
        <div className="rounded-lg border border-surface-border bg-surface-page px-3 py-2.5 text-xs" data-avisos-parados>
          <p className="font-medium text-ink flex items-center gap-1">Parou de receber por e-mail <Dica texto="Escolha do cliente, pelo link do e-mail ou no portal. Só o cliente volta a receber." rotulo="Parou de receber por e-mail" /></p>
          <ul className="mt-1 space-y-1">
            {parados.map((p) => <li key={p.email} className="text-ink-muted [overflow-wrap:anywhere]"><span className="text-ink">{p.email}</span>: {p.avisos.join(", ")}</li>)}
          </ul>
        </div>
      )}
      <SecaoInativos itens={inativos} detalhe={(c) => c.cargo || c.email}
        acao={(c) => (
          <InativarRegistro url={`/api/clientes/${clienteId}/contatos/${c.id}`} modulo="clientes" acaoInativar="editar" acaoReativar="editar"
            ativo={false} nome={c.nome} entidade="contato" aoConcluir={(_, dados) => reativado(c, dados)} />
        )} />

      {podeEditar && !editando && !titulo && (
        <Button type="button" variant="secondary" onClick={abrirNovo} className="w-full justify-center border-dashed mt-2">
          <Plus className="w-4 h-4" /> Novo contato
        </Button>
      )}
    </div>
  );
}

"use client";

import { aVista } from "@/components/ui/a-vista";
import { fraseDoErro } from "@/lib/forms/erros";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { ExcluirLocal } from "@/components/clientes/excluir-local";
import { SecaoInativos } from "@/components/forms/secao-inativos";
import { useState, useEffect, useCallback, useRef } from "react";

import { enderecoDoCep } from "@/lib/cep";
import { avisoDaSituacao } from "@/lib/clientes/consulta-cnpj";
import { CampoNumero } from "@/components/ui/campo-numero";
import { CampoCep } from "@/components/ui/campo-cep";
import { CampoMunicipio } from "@/components/municipios/campo-municipio";

import { useAutoGeocode } from "@/hooks/use-auto-geocode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { MapaEndereco } from "@/components/ui/mapa-endereco";
import { EnderecoAutocomplete, type EnderecoSelecionado } from "@/components/ui/endereco-autocomplete";
import { haversine, formatarDistancia } from "@/lib/geo";
import type { Unidade } from "@prisma/client";
import { Plus, Pencil, X, Check, Navigation, MapPin, Wind, Copy, Share2, Map as IconeMapa, Search, UserRound } from "lucide-react";
import { aplicarConsultaNoLocal, linkMapaDoLocal, textoDoLocal } from "@/lib/clientes/local";
import { cnpjValido, formatarDocumento } from "@/lib/documento";
import { toast } from "@/components/ui/avisos";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { Modal } from "@/components/ui/modal";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import { LaudosQualidadeAr } from "@/components/pmoc/laudos-qualidade-ar";
import { enderecoEmUmaLinha } from "@/lib/clientes/ficha";
import { enderecoDoLocal, PERGUNTA_ENDERECO_PRINCIPAL, perguntarAtualizarEnderecoPrincipal } from "@/lib/clientes/endereco-principal";
import { confirmar } from "@/components/ui/avisos";
import { MODOS_PEDIDO, ROTULO_HERDA, ROTULO_MODO_PEDIDO } from "@/lib/pedido-cliente/regra";
import { cn, comparaNatural } from "@/lib/utils";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { LOCAIS_SEM_BUSCA, localCombina } from "@/lib/locais/busca";

const CAMPOS_ENDERECO_UNIDADE = { logradouro: "logradouro", bairro: "bairro", cidade: "cidade", estado: "estado" } as const;

const ESTADOS_BR = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
];

interface UnidadeFormData {
  nome: string;
  principal: boolean;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
  cep: string;
  latitude: number | null;
  longitude: number | null;
  telefone: string;
  observacoes: string;
  /** Pedido do cliente nesta unidade; "" = como o cliente */
  exigePedido: string;
  /** Locais (07/12): CNPJ do local (filial), razão social e fantasia da consulta e o contato responsável */
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  contatoResponsavelId: string;
}

const emptyForm: UnidadeFormData = {
  nome: "", principal: false, logradouro: "", numero: "", complemento: "",
  bairro: "", cidade: "", estado: "", cep: "",
  latitude: null, longitude: null, telefone: "", observacoes: "", exigePedido: "",
  cnpj: "", razaoSocial: "", nomeFantasia: "", contatoResponsavelId: "",
};

type UnidadeComLocal = Unidade & { cnpj?: string | null; razaoSocial?: string | null; nomeFantasia?: string | null; contatoResponsavelId?: string | null };
type ContatoDoLocal = { id: string; nome: string };

interface EnderecoCliente {
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  cep?: string | null;
  telefone?: string | null;
}

interface EmpresaCoords {
  latitude: number | null;
  longitude: number | null;
}

interface UnidadesManagerProps {
  clienteId: string;
  unidadesIniciais: Unidade[];
  /** Endereços inativados: a seção "Inativos" reativa por aqui */
  inativosIniciais?: Unidade[];
  /** Endereço legado do cliente, usado para pré-preencher o 1º "Novo endereço" (não vem da consulta). */
  enderecoCliente?: EnderecoCliente;
  /** Consulta de quem não pode editar o cliente: só a lista, sem ações */
  somenteLeitura?: boolean;
  /** PJ4.2 (decisão 12): os locais mudaram (quem pergunta pelo endereço principal sabe qual é o Principal agora) */
  onLocais?: (locais: Unidade[]) => void;
  /** PJ4.2 (decisão 12): com o "sim", o endereço principal do cliente acompanhou o local Principal */
  onEnderecoClienteAtualizado?: (e: Record<"endereco" | "numero" | "complemento" | "bairro" | "cidade" | "estado" | "cep", string | null>) => void;
  /**
   * PMOC PR C (C3): os laudos da qualidade do ar de cada local (com PMOC › Visualizar e o módulo ligado). Desde 16/12 a
   * ficha do cliente não passa (anotação do Edione: "Laudos do ar" sai por enquanto; os laudos ficam no PMOC). `abrir`: o
   * local cujos laudos abrem já ao entrar (o toque no aviso do sino).
   */
  laudos?: { podeRegistrar: boolean; podeExcluir: boolean; podeEditar?: boolean; abrir?: string | null } | null;
  /** Locais (07/12): os contatos ativos do cliente (o responsável pelo local sai daqui) */
  contatos?: ContatoDoLocal[];
  /** Locais (07/12): o primeiro local de um cliente com CNPJ recebe a razão social como nome; sem ela, "Principal" */
  razaoSocialCliente?: string | null;
  /** Localizações: só o formulário deste local, sempre aberto, sem a lista ("novo" = cadastrar) */
  unico?: string;
  aoSalvarUnico?: (local: Unidade) => void;
}

export function UnidadesManager({ clienteId, unidadesIniciais, inativosIniciais = [], enderecoCliente, somenteLeitura = false, onLocais, onEnderecoClienteAtualizado, laudos, contatos = [], razaoSocialCliente, unico, aoSalvarUnico }: UnidadesManagerProps) {
  // PMOC PR C (C3): o local cujos laudos da qualidade do ar estão abertos
  const [laudosDe, setLaudosDe] = useState<string | null>(laudos?.abrir && unidadesIniciais.some((u) => u.id === laudos.abrir) ? laudos.abrir : null);
  const [unidades, setUnidades] = useState<Unidade[]>(unidadesIniciais);
  const [buscaLocal, setBuscaLocal] = useState("");
  useEffect(() => { onLocais?.(unidades); }, [unidades, onLocais]);
  const [inativas, setInativas] = useState<Unidade[]>(inativosIniciais);
  const [editando, setEditando] = useState<string | "novo" | null>(null);
  const [salvo, setSalvo] = useState<string | null>(null);
  const [form, setForm] = useState<UnidadeFormData>(emptyForm);
  const [erro, setErro] = useState("");
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  const [empresaCoords, setEmpresaCoords] = useState<EmpresaCoords>({ latitude: null, longitude: null });

  // O formulário único abre preenchido uma vez, com o local (ou o novo) de quando a ficha abriu
  useEffect(() => {
    if (unico === "novo") abrirNova();
    else if (unico) { const u = unidadesIniciais.find((x) => x.id === unico); if (u) abrirEditar(u); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetch("/api/empresa")
      .then((r) => r.json())
      .then((e) => setEmpresaCoords({ latitude: e.latitude, longitude: e.longitude }))
      .catch(() => {});
  }, []);

  function calcDistancia(u: Unidade): string | null {
    if (!empresaCoords.latitude || !empresaCoords.longitude) return null;
    const lat = (u as any).latitude as number | null;
    const lng = (u as any).longitude as number | null;
    if (!lat || !lng) return null;
    return formatarDistancia(haversine(empresaCoords.latitude, empresaCoords.longitude, lat, lng));
  }

  const handleAutoGeocode = useCallback((coords: { lat: number; lng: number } | null) => {
    if (editando) {
      setForm((f) => ({ ...f, latitude: coords?.lat ?? null, longitude: coords?.lng ?? null }));
    }
  }, [editando]);

  const { problema: semPosicao, conhecer } = useAutoGeocode(
    { logradouro: editando ? form.logradouro : "", numero: form.numero, cidade: form.cidade, estado: form.estado },
    handleAutoGeocode, { id: editando, temPosicao: form.latitude != null && form.longitude != null },
  );

  function abrirNova() {
    const temPrincipal = unidades.some((u) => u.principal);
    const f: UnidadeFormData = { ...emptyForm, principal: !temPrincipal };
    if (unidades.length === 0 && enderecoCliente) {
      f.nome = razaoSocialCliente?.trim() || "Principal";
      f.logradouro = enderecoCliente.endereco ?? "";
      f.numero = enderecoCliente.numero ?? "";
      f.complemento = enderecoCliente.complemento ?? "";
      f.bairro = enderecoCliente.bairro ?? "";
      f.cidade = enderecoCliente.cidade ?? "";
      f.estado = enderecoCliente.estado ?? "";
      f.cep = enderecoCliente.cep ?? "";
      f.telefone = enderecoCliente.telefone ?? "";
    }
    setForm(f);
    cnpjConsultado.current = "";
    setEditando("novo");
    setErro("");
  }

  const doLocal = (u: UnidadeComLocal): UnidadeFormData => ({
    cnpj: formatarDocumento(u.cnpj ?? ""), razaoSocial: u.razaoSocial ?? "", nomeFantasia: u.nomeFantasia ?? "", contatoResponsavelId: u.contatoResponsavelId ?? "",
    nome: u.nome, principal: u.principal,
    logradouro: u.logradouro ?? "", numero: u.numero ?? "",
    complemento: u.complemento ?? "", bairro: u.bairro ?? "",
    cidade: u.cidade ?? "", estado: u.estado ?? "", cep: u.cep ?? "",
    latitude: u.latitude, longitude: u.longitude,
    telefone: u.telefone ?? "", observacoes: u.observacoes ?? "", exigePedido: (u as { exigePedido?: string | null }).exigePedido ?? "",
  });
  function abrirEditar(u: UnidadeComLocal) {
    setForm(doLocal(u));
    // o CNPJ que o local já tem não é consultado de novo ao abrir (só se mudar, ou pelo botão)
    cnpjConsultado.current = (u.cnpj ?? "").replace(/\D/g, "");
    setEditando(u.id);
    setErro("");
  }

  function cancelar() { setEditando(null); setErro(""); }

  // Locais (07/12): a consulta do CNPJ preenche razão social, fantasia e o endereço vazio; o nome dado fica
  const [consultandoCnpj, setConsultandoCnpj] = useState(false);
  const cnpjConsultado = useRef("");
  /** CNPJ do local baixado, inapto ou suspenso na Receita (com os dígitos a que o aviso se refere) */
  const [situacaoCnpj, setSituacaoCnpj] = useState<{ digitos: string; aviso: string } | null>(null);
  async function consultarCnpj(digitos = form.cnpj.replace(/\D/g, "")) {
    if (!cnpjValido(digitos)) { setErro("CNPJ inválido. Confira o campo."); return; }
    cnpjConsultado.current = digitos;
    setConsultandoCnpj(true); setErro("");
    try {
      const res = await fetch(`/api/cnpj/${digitos}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível consultar o CNPJ. Tente de novo."); return; }
      const aviso = avisoDaSituacao(d);
      setSituacaoCnpj(aviso ? { digitos, aviso } : null);
      setForm((f) => ({ ...aplicarConsultaNoLocal(f, d), cnpj: formatarDocumento(digitos) }));
    } catch { setErro("Falha na consulta do CNPJ. Tente de novo."); } finally { setConsultandoCnpj(false); }
  }

  // Anotação 07/12 (C6): com 14 dígitos de um CNPJ válido, consulta sozinho (uma vez por CNPJ, depois de parar de
  // digitar); o botão Consultar continua para tentar de novo
  const digitosCnpj = editando ? form.cnpj.replace(/\D/g, "") : "";
  useEffect(() => {
    if (!cnpjValido(digitosCnpj) || digitosCnpj === cnpjConsultado.current) return;
    const t = setTimeout(() => { if (digitosCnpj !== cnpjConsultado.current) void consultarCnpj(digitosCnpj); }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digitosCnpj]);

  // Locais (07/12): copiar e compartilhar levam o nome, o endereço numa linha e o link do mapa
  async function copiarEndereco(u: Unidade) {
    try { await navigator.clipboard.writeText(textoDoLocal(u)); toast("Endereço copiado."); }
    catch { toast("Não foi possível copiar o endereço. Tente de novo.", "erro"); }
  }
  async function compartilharEndereco(u: Unidade) {
    const texto = textoDoLocal(u);
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: u.nome, text: texto }); } catch { /* compartilhamento cancelado */ }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  }

  function updateField(field: keyof UnidadeFormData, value: any) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleEnderecoSelect(e: EnderecoSelecionado) {
    conhecer({ ...e, numero: e.numero || form.numero });
    setForm((f) => ({
      ...f,
      logradouro: e.logradouro,
      numero: e.numero || f.numero,
      bairro: e.bairro,
      cidade: e.cidade,
      estado: e.estado,
      cep: e.cep,
      latitude: e.latitude,
      longitude: e.longitude,
    }));
  }

  async function salvar() {
    if (!form.nome.trim()) { setErro("Informe o nome do local."); return; }
    if (!comecar()) return;
    setErro("");
    const payload = { ...form, clienteId };
    try {
      if (editando === "novo") {
        const res = await fetch("/api/unidades", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) { const e = await res.json(); setErro(fraseDoErro(e, "Não foi possível criar o local. Tente de novo.")); return; }
        const nova = await res.json();
        setUnidades((prev) => [...prev, nova]);
        setSalvo(nova.id);
        if (unico) { vaiSair(); aoSalvarUnico?.(nova); return; }
      } else {
        // PJ4.2 (decisão 12): o local Principal mudou de endereço e o cliente tinha o de antes: pergunta (só com o "sim")
        const antes = unidades.find((u) => u.id === editando);
        const junto = !!antes && !!enderecoCliente && perguntarAtualizarEnderecoPrincipal(antes, form, enderecoCliente)
          && await confirmar({ ...PERGUNTA_ENDERECO_PRINCIPAL });
        const res = await gravarConferindoMudanca(`/api/unidades/${editando}`, { ...payload, ...(junto && { atualizarEnderecoCliente: true }), ...(antes && { antes: { ...doLocal(antes), clienteId } }) });
        if (!res.ok) { const e = await res.json(); setErro(fraseDoErro(e, "Não foi possível atualizar. Tente de novo.")); return; }
        const atualizada = await res.json();
        setUnidades((prev) => prev.map((u) => (u.id === editando ? atualizada : u)));
        setSalvo(editando);
        if (junto) onEnderecoClienteAtualizado?.(enderecoDoLocal(atualizada));
        if (unico) { marcarFormularioSalvo(); toast("Local salvo."); aoSalvarUnico?.(atualizada); return; }
      }
      setEditando(null);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  async function marcarPrincipal(id: string) {
    setErro("");
    try {
      const res = await fetch(`/api/unidades/${id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ _marcarPrincipal: true }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível tornar este local o principal. Tente de novo."); return; }
      setUnidades((prev) => prev.map((u) => ({ ...u, principal: u.id === id })));
      // O formulário único continua aberto: o Salvar seguinte não pode desmarcar o principal
      if (unico) { setForm((f) => ({ ...f, principal: true })); toast("Local principal alterado."); aoSalvarUnico?.({ ...unidades[0], principal: true }); }
    } catch { setErro("Sem conexão. Tente de novo."); }
  }

  // Inativar e reativar pelo botão padrão dos cadastros (InativarRegistro): o mesmo texto, o impacto
  // daquele local (GET /api/unidades/[id]/impacto) e o bloqueio do principal e dos equipamentos ativos.
  function inativada(u: Unidade) {
    setUnidades((prev) => prev.filter((x) => x.id !== u.id));
    setInativas((prev) => [...prev, { ...u, ativo: false }].sort((a, b) => comparaNatural(a.nome, b.nome)));
  }
  function reativada(u: Unidade, dados?: Unidade) {
    setInativas((prev) => prev.filter((x) => x.id !== u.id));
    setUnidades((prev) => [...prev, { ...u, ...dados, ativo: true }]);
  }

  const ordenadas = [...unidades].sort((a, b) => {
    if (a.principal && !b.principal) return -1;
    if (!a.principal && b.principal) return 1;
    return comparaNatural(a.nome, b.nome);
  });

  const vistas = ordenadas.filter((u) => u.id === editando || localCombina(u, buscaLocal));
  // Cliente com dezenas de locais: a lista sai em lotes, e o local aberto na edição ou recém-salvo sempre aparece
  const lotes = useLotes(vistas.length, buscaLocal.trim(), { garantir: Math.max(...[editando, salvo].map((id) => vistas.findIndex((u) => u.id === id))) });

  function renderFormInline() {
    return (
      <div className={unico ? "rounded-card border border-surface-border bg-white p-4 space-y-4" : "border border-frivo-200 bg-frivo-50/30 rounded-lg p-4 space-y-4"} data-formulario-local>
        {unico ? <h2 className="text-sm font-semibold text-ink">Dados do local</h2> : <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-frivo-800">
            {editando === "novo" ? "Novo local" : "Editar local"}
          </h4>
          <button type="button" onClick={cancelar} className="text-ink-muted hover:text-ink"><X className="w-4 h-4" /></button>
        </div>}

        <FormGrid>
          <FormField label="Nome do local" required>
            <Input value={form.nome} onChange={(e) => updateField("nome", e.target.value)} placeholder="Ex: Matriz, Filial, Depósito" />
          </FormField>
          <FormField label="Telefone">
            <Input value={form.telefone} onChange={(e) => updateField("telefone", e.target.value)} placeholder="(00) 0000-0000" />
          </FormField>
        </FormGrid>

        <FormGrid>
          <FormField label="CNPJ do local" dica="Filial com CNPJ próprio. A consulta preenche razão social, fantasia e o endereço vazio.">
            <div className="flex gap-2">
              <Input value={form.cnpj} onChange={(e) => updateField("cnpj", e.target.value)} placeholder="00.000.000/0000-00"
                inputMode="numeric" className="min-w-0 flex-1" data-local-cnpj />
              <Button type="button" variant="secondary" onClick={() => consultarCnpj()} loading={consultandoCnpj} aria-label="Consultar CNPJ"
                disabled={form.cnpj.replace(/\D/g, "").length !== 14} className="shrink-0 px-3" data-local-consultar-cnpj>
                <Search className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Consultar</span>
              </Button>
            </div>
            {situacaoCnpj && situacaoCnpj.digitos === form.cnpj.replace(/\D/g, "") && <p role="status" className="mt-1 text-xs font-medium text-atencao-texto" data-situacao-cnpj>{situacaoCnpj.aviso}</p>}
          </FormField>
          <FormField label="Contato responsável" dica="Um dos contatos do cliente, cadastrados no quadro Contatos da ficha.">
            <Select value={form.contatoResponsavelId} onChange={(e) => updateField("contatoResponsavelId", e.target.value)}
              aria-label="Contato responsável pelo local" data-local-contato>
              <option value="">Nenhum</option>
              {form.contatoResponsavelId && !contatos.some((c) => c.id === form.contatoResponsavelId) && <option value={form.contatoResponsavelId}>Contato inativo</option>}
              {contatos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </FormField>
          <FormField label="Razão social">
            <Input value={form.razaoSocial} onChange={(e) => updateField("razaoSocial", e.target.value)} data-local-razao />
          </FormField>
          <FormField label="Nome fantasia">
            <Input value={form.nomeFantasia} onChange={(e) => updateField("nomeFantasia", e.target.value)} data-local-fantasia />
          </FormField>
        </FormGrid>

        <FormGrid cols={3}>
          <CampoCep valor={form.cep} onValor={(v) => updateField("cep", v)}
            onEndereco={(d) => setForm((f) => ({ ...f, ...enderecoDoCep(f, d, CAMPOS_ENDERECO_UNIDADE) }))} />
          <FormField label="Logradouro" className="sm:col-span-2">
            <EnderecoAutocomplete
              value={form.logradouro}
              onChange={(v) => updateField("logradouro", v)}
              onSelect={handleEnderecoSelect}
              placeholder="Rua, avenida…"
            />
          </FormField>
        </FormGrid>
        <FormGrid cols={3}>
          <CampoNumero valor={form.numero} onValor={(v) => updateField("numero", v)} />
          <FormField label="Complemento">
            <Input value={form.complemento} onChange={(e) => updateField("complemento", e.target.value)} />
          </FormField>
          <FormField label="Bairro">
            <Input value={form.bairro} onChange={(e) => updateField("bairro", e.target.value)} />
          </FormField>
        </FormGrid>
        <FormGrid cols={3}>
          {/* A cidade sai da lista nacional de municípios (IBGE); escolher sem UF preenche a UF também */}
          <FormField label="Cidade" className="sm:col-span-2">
            <CampoMunicipio cidade={form.cidade} uf={form.estado} onChange={({ cidade, uf }) => setForm((f) => ({ ...f, cidade, estado: uf }))} />
          </FormField>
          <FormField label="UF">
            <Select value={form.estado} onChange={(e) => updateField("estado", e.target.value)} placeholder="UF">
              {ESTADOS_BR.map((uf) => (<option key={uf} value={uf}>{uf}</option>))}
            </Select>
          </FormField>
        </FormGrid>
        <FormField label="Observações">
          <Textarea value={form.observacoes} onChange={(e) => updateField("observacoes", e.target.value)} rows={2} />
        </FormField>
        <FormField label="Exige pedido do cliente" dica="Um local pode ter a regra dele (ex.: uma filial que paga com o pedido de compra dela). Sem escolher, vale a do cliente.">
          <Select value={form.exigePedido} onChange={(e) => updateField("exigePedido", e.target.value)} aria-label="Exige pedido do cliente neste local" data-unidade-pedido className="max-w-[300px]">
            <option value="">{ROTULO_HERDA}</option>
            {MODOS_PEDIDO.map((m) => <option key={m} value={m}>{ROTULO_MODO_PEDIDO[m]}</option>)}
          </Select>
        </FormField>

        {form.logradouro && form.cidade && form.estado && (
          <MapaEndereco logradouro={form.logradouro} numero={form.numero} cidade={form.cidade} estado={form.estado} posicao={{ lat: form.latitude, lng: form.longitude }} problema={semPosicao} />
        )}

        <div className="flex justify-end gap-2">
          {!unico && <Button type="button" variant="secondary" onClick={cancelar}>Cancelar</Button>}
          {unico && unico !== "novo" && !form.principal && unidades[0]?.ativo && (
            <Button type="button" variant="secondary" onClick={() => marcarPrincipal(unico)} data-tornar-principal={unico}>Tornar principal</Button>
          )}
          <Button type="button" loading={salvando} onClick={salvar}>
            <Check className="w-4 h-4" /> Salvar
          </Button>
        </div>
      </div>
    );
  }

  if (unico) return (
    <div className="space-y-3">
      {erro && <div ref={aVista} className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" role="alert" data-erro-enderecos>{erro}</div>}
      {editando && renderFormInline()}
    </div>
  );

  return (
    <div className="space-y-3" data-sem-aviso>
      {erro && <div ref={aVista} className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-enderecos>{erro}</div>}

      {ordenadas.length === 0 && !editando && (
        <PrimeiraVez compacto frase="Nenhum local cadastrado." data-enderecos-vazio />
      )}

      {/* Leva H: lista enxuta — nome, selo Principal e o endereço numa linha; as ações ao lado (sem sanfona) */}
      {ordenadas.length > LOCAIS_SEM_BUSCA && (
        <div className="flex items-center gap-3">
          <Input value={buscaLocal} onChange={(e) => setBuscaLocal(e.target.value)} placeholder="Pesquisar nome, endereço, CEP ou CNPJ" aria-label="Pesquisar local" autoComplete="off" className="flex-1" data-busca-locais />
          <span className="text-sm text-ink-muted tabular-nums shrink-0" data-conta-locais>{buscaLocal.trim() ? `${vistas.length} de ${ordenadas.length}` : `${ordenadas.length} locais`}</span>
        </div>
      )}
      {ordenadas.length > 0 && vistas.length === 0 && <SemResultado compacto busca={buscaLocal.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBuscaLocal("")} />}
      {vistas.length > 0 && (
        <ul className="rounded-lg border border-surface-border divide-y divide-surface-border bg-white" data-lista-enderecos>
          {vistas.slice(0, lotes.mostrados).map((u) => {
            if (editando === u.id) return <li key={u.id} className="p-2">{renderFormInline()}</li>;
            const linha = enderecoEmUmaLinha(u);
            const dist = calcDistancia(u);
            const local = u as UnidadeComLocal;
            const responsavel = local.contatoResponsavelId ? contatos.find((c) => c.id === local.contatoResponsavelId) : undefined;
            const mapa = linkMapaDoLocal(u);
            return (
              <li key={u.id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3" data-endereco={u.id}>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 flex-wrap text-sm font-semibold text-ink">
                    <MapPin className="w-4 h-4 text-ink-muted shrink-0" aria-hidden />
                    <span className="min-w-0" data-endereco-nome>{u.nome}</span>
                    {u.principal && <span className="text-[10px] font-semibold uppercase tracking-wider text-acento bg-acento-claro rounded px-1.5 py-0.5" title="Local responsável pelo contrato" data-endereco-principal>Principal</span>}
                    {dist && <span className="inline-flex items-center gap-0.5 text-[11px] font-normal text-ink-muted"><Navigation className="w-3 h-3" aria-hidden /> {dist}</span>}
                  </p>
                  <p className={cn("text-sm mt-0.5 sm:pl-6 break-words", linha ? "text-ink-muted" : "text-ink-muted italic")}>{linha || "Sem endereço preenchido"}</p>
                  {(local.cnpj || responsavel || (local.contatoResponsavelId && contatos.length > 0)) && (
                    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-muted mt-0.5 sm:pl-6" data-local-detalhe>
                      {local.cnpj && <span data-local-cnpj-linha>CNPJ {formatarDocumento(local.cnpj)}{local.razaoSocial ? ` · ${local.razaoSocial}` : ""}</span>}
                      {responsavel && <span className="inline-flex items-center gap-1" data-local-responsavel><UserRound className="w-3 h-3" aria-hidden /> {responsavel.nome}</span>}
                      {!responsavel && local.contatoResponsavelId && contatos.length > 0 && <span className="text-atencao-texto" data-responsavel-inativo>Contato responsável inativo</span>}
                    </p>
                  )}
                  {linha && (
                    <div className="flex flex-wrap gap-1 mt-1 sm:pl-5" data-local-acoes>
                      <Button type="button" variant="ghost" onClick={() => copiarEndereco(u)} className="min-h-[36px] text-xs px-2" aria-label="Copiar endereço" data-local-copiar={u.id}>
                        <Copy className="w-3.5 h-3.5" aria-hidden /> <span>Copiar<span className="hidden sm:inline"> endereço</span></span>
                      </Button>
                      <Button type="button" variant="ghost" onClick={() => compartilharEndereco(u)} className="min-h-[36px] text-xs px-2" data-local-compartilhar={u.id}>
                        <Share2 className="w-3.5 h-3.5" aria-hidden /> Compartilhar
                      </Button>
                      {mapa && (
                        <a href={mapa} target="_blank" rel="noopener noreferrer" aria-label="Abrir no mapa" data-local-mapa={u.id}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-2 rounded-lg text-xs font-medium text-ink hover:bg-surface-alt">
                          <IconeMapa className="w-3.5 h-3.5" aria-hidden /> <span className="hidden sm:inline">Abrir no mapa</span><span className="sm:hidden">Mapa</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
                {laudos && (
                  <Button type="button" variant="ghost" onClick={() => setLaudosDe(u.id)} className="min-h-[44px] text-sm shrink-0 self-start sm:self-auto" data-laudos-endereco={u.id}>
                    <Wind className="w-4 h-4" aria-hidden /> Laudos do ar
                  </Button>
                )}
                {!somenteLeitura && (
                  <div className="flex items-center gap-1 flex-wrap shrink-0 sm:justify-end">
                    <Button type="button" variant="ghost" onClick={() => abrirEditar(u)} className="min-h-[44px] text-sm" data-editar-endereco={u.id}>
                      <Pencil className="w-4 h-4" aria-hidden /> Editar
                    </Button>
                    {!u.principal && (
                      <>
                        <Button type="button" variant="ghost" onClick={() => marcarPrincipal(u.id)} className="min-h-[44px] text-sm" data-tornar-principal={u.id}>
                          Tornar principal
                        </Button>
                        <InativarRegistro url={`/api/unidades/${u.id}`} modulo="clientes" acaoInativar="editar" acaoReativar="editar"
                          ativo nome={u.nome} entidade="local" variante="botao" comMotivo={false}
                          className="min-h-[44px] text-sm border-transparent bg-transparent"
                          aoConcluir={(ativo) => (ativo ? reativada(u) : inativada(u))} />
                        <ExcluirLocal local={u} aoExcluir={() => setUnidades((l) => l.filter((x) => x.id !== u.id))} aoInativar={() => inativada(u)} />
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <VerMaisLote {...lotes} />

      {editando === "novo" && renderFormInline()}

      <SecaoInativos itens={inativas} detalhe={(u) => [u.logradouro, u.numero].filter(Boolean).join(", ") || u.cidade}
        acao={(u) => somenteLeitura ? null : (
          <span className="inline-flex items-center gap-1">
            <InativarRegistro url={`/api/unidades/${u.id}`} modulo="clientes" acaoInativar="editar" acaoReativar="editar"
              ativo={false} nome={u.nome} entidade="local" aoConcluir={(_, dados) => reativada(u, dados)} />
            <ExcluirLocal local={u} aoExcluir={() => setInativas((l) => l.filter((x) => x.id !== u.id))} />
          </span>
        )} />

      {!editando && !somenteLeitura && (
        <Button type="button" variant="secondary" onClick={abrirNova} className="min-h-[44px]" data-novo-endereco>
          <Plus className="w-4 h-4" /> Novo local
        </Button>
      )}

      {laudos && (
        <Modal aberto={!!laudosDe} onFechar={() => setLaudosDe(null)} titulo="Laudos da qualidade do ar" tamanho="lg">
          {laudosDe && (
            <LaudosQualidadeAr unidadeId={laudosDe} unidadeNome={unidades.find((u) => u.id === laudosDe)?.nome}
              podeRegistrar={laudos.podeRegistrar} podeExcluir={laudos.podeExcluir} podeEditar={laudos.podeEditar} />
          )}
        </Modal>
      )}
    </div>
  );
}

/**
 * Definições dos CADASTROS RÁPIDOS usados com `SelectCadastroRapido` /
 * `CadastroRapidoModal` (components/ui/select-cadastro-rapido.tsx).
 *
 * Cada definição reúne: campos essenciais do mini-formulário, a chamada à API de
 * criação já existente e a permissão exigida para exibir o "+ criar". Assim
 * OS, orçamento, contrato e equipamento usam exatamente o mesmo cadastro rápido.
 */
import { enderecoDoLocal, outrosTermosDoLocal, type LocalParaBuscar } from "@/lib/locais/busca";
import { nomeComSituacao } from "@/lib/cadastros/manter";
import { numeroDigitado } from "@/lib/forms/erros";
import { createElement } from "react";
import { toast } from "@/components/ui/avisos";
import { formatarCpfCnpj, LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { cnpjCompleto, digitosDoDocumento, sugestaoComEndereco } from "@/lib/cadastros/autofill-cnpj";
import { ContatosNoContexto } from "@/components/cadastro-rapido/contatos-no-contexto";
import type { CampoRapido, EdicaoDoSelecionado, OpcaoCadastro, PermissaoCriar } from "@/components/ui/select-cadastro-rapido";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { rotuloRt } from "@/lib/rt/registro";

/** POST JSON; devolve o corpo ou lança Error com a mensagem da API. */
async function postar<T = any>(url: string, corpo: unknown, erroPadrao: string): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.erro ?? erroPadrao);
  return data as T;
}

/** Formulário comprido: a recusa sai também no aviso do topo; a frase da janela fica fora da vista no celular */
function recusarNoTopo(e: Error): never {
  toast(e.message, "erro");
  throw e;
}

/** PATCH JSON (edição parcial): manda só o que mudou; devolve o registro ou lança Error com a mensagem da API. */
async function alterar<T = any>(url: string, corpo: unknown, erroPadrao: string): Promise<T> {
  const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.erro ?? erroPadrao);
  return data as T;
}

/** GET JSON; devolve o corpo ou lança Error com a mensagem da API. */
async function ler<T = any>(url: string, erroPadrao: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.erro ?? erroPadrao);
  return data as T;
}
/** Só os campos que mudaram (o corpo da edição parcial). */
const soOQueMudou = (v: Record<string, string>, alterados: string[]) => Object.fromEntries(alterados.map((k) => [k, v[k]]));
/** Os campos do formulário a partir do registro (nulo vira vazio). */
const valoresDe = (registro: Record<string, unknown>, campos: readonly CampoRapido[]) => Object.fromEntries(campos.map((c) => [c.nome, registro?.[c.nome] == null ? "" : String(registro[c.nome])]));

/* ───────── Cliente ───────── */
/** O documento completo decide o tipo: 11 dígitos é CPF (pessoa física), 14 é CNPJ (empresa). Incompleto não decide. */
const tipoPeloDocumento = (doc: unknown): "FISICA" | "JURIDICA" | null => {
  const n = digitosDoDocumento(doc).length;
  return n === 11 ? "FISICA" : n === 14 ? "JURIDICA" : null;
};

/** O cadastro estrangeiro troca CPF/CNPJ, CEP e UF por documento livre e país */
const estrangeira = (v: Record<string, string>) => v.tipoPessoa === "ESTRANGEIRA";
const naoEstrangeira = (v: Record<string, string>) => !estrangeira(v);
export const CLIENTE = {
  entidade: { singular: "cliente", plural: "clientes" },
  permissao: { modulo: "clientes", acao: "criar" } as PermissaoCriar,
  link: "/clientes/novo",
  valoresIniciais: { tipoPessoa: "JURIDICA" },
  campos: [
    // Sem documento, um toque escolhe; com o CPF ou o CNPJ completo, o documento decide
    { nome: "tipoPessoa", label: "Tipo", tipo: "escolha", obrigatorio: true,
      opcoes: [{ value: "FISICA", label: "Pessoa" }, { value: "JURIDICA", label: "Empresa" }, { value: "ESTRANGEIRA", label: "Estrangeira" }],
      decidido: (v) => ({ FISICA: "O CPF digitado é de pessoa física.", JURIDICA: "O CNPJ digitado é de empresa." } as Record<string, string>)[tipoPeloDocumento(v.cpfCnpj) ?? ""] ?? null },
    // Empresa: "Consultar" puxa razão social, fantasia, telefone, e-mail e endereço da Receita, como no cadastro completo.
    // Sugere só no que está vazio; tudo continua editável.
    // 22/12 (Edione): não é obrigatório, como no Conta Azul; a nota fiscal e o boleto é que pedem, e completam na hora
    { nome: "cpfCnpj", label: "CPF / CNPJ", inputMode: "numeric", placeholder: "Opcional", dica: "Exigido só na nota fiscal e no boleto.", avisoParecidos: true, visivel: naoEstrangeira,
      // Passou de 11 dígitos só pode ser CNPJ: a escolha acompanha enquanto a pessoa digita
      aoMudar: (valor): Record<string, string> => { const n = digitosDoDocumento(valor).length; return n === 11 ? { tipoPessoa: "FISICA" } : n > 11 ? { tipoPessoa: "JURIDICA" } : {}; },
      consulta: {
        origem: "Dados da Receita Federal",
        disponivel: (v) => (v.tipoPessoa || "JURIDICA") !== "FISICA",
        pronto: cnpjCompleto,
        buscar: async (valor) => sugestaoComEndereco(await ler(`/api/cnpj/${digitosDoDocumento(valor)}`, "Não foi possível consultar o CNPJ. Preencha à mão.")),
      } },
    { nome: "documento", label: "Documento", colunas: 3, placeholder: "Opcional", maxLength: 40, visivel: estrangeira, dica: "Passaporte ou identificação fiscal do país." },
    { nome: "pais", label: "País", colunas: 3, maxLength: 60, placeholder: "Ex.: Paraguai", visivel: estrangeira },
    { nome: "nome", label: "Nome / Razão social", obrigatorio: true, placeholder: "Ex: Supermercado Bom Preço Ltda" },
    { nome: "nomeFantasia", label: "Nome fantasia" },
    { nome: "telefone", label: "Telefone", colunas: 3, inputMode: "tel" },
    // Opcional, como o telefone e o e-mail: a empresa pode exigir (Configurações › Cadastro de clientes) e o servidor cobra
    { nome: "celular", label: "Celular (WhatsApp)", colunas: 3, inputMode: "tel" },
    // Opcional. A consulta do CNPJ também sugere o e-mail (só se o campo estiver vazio)
    { nome: "email", label: "E-mail", inputMode: "email", placeholder: "contato@empresa.com.br" },
    // O endereço (opcional) vira o local principal do cliente: sem ele, a OS nasce "Sem local" e o app não traça rota
    { nome: "cep", label: "CEP", tipo: "cep", placeholder: "00000-000", colunas: 2, visivel: naoEstrangeira },
    { nome: "logradouro", label: "Endereço", placeholder: "Rua / Avenida", colunas: 4 },
    { nome: "numero", label: "Número", placeholder: "Nº ou S/N", colunas: 2 },
    { nome: "bairro", label: "Bairro", colunas: 4 },
    { nome: "cidade", label: "Cidade", colunas: 4 },
    { nome: "estado", label: "UF", tipo: "uf", colunas: 2, visivel: naoEstrangeira },
  ] as CampoRapido[],
  /** Cria o cliente (POST /api/clientes). Devolve o registro bruto. */
  async criar(v: Record<string, string>) {
    const deFora = estrangeira(v);
    const digitos = deFora ? "" : (v.cpfCnpj ?? "").replace(/\D/g, "");
    const tipoPessoa = tipoPeloDocumento(digitos) ?? (v.tipoPessoa || "JURIDICA");
    if (digitos && !tipoPeloDocumento(digitos)) recusarNoTopo(new Error("O CPF tem 11 dígitos e o CNPJ, 14."));
    return postar("/api/clientes", {
      tipoPessoa,
      nome: v.nome,
      nomeFantasia: v.nomeFantasia || undefined,
      cpfCnpj: deFora ? v.documento || undefined : digitos ? formatarCpfCnpj(digitos) : undefined,
      ...(deFora && { pais: v.pais || undefined }),
      // Licitação pela Lei 14.133: o comprador é órgão público (retenção e campos do contrato público)
      ...(v.orgaoPublico === "SIM" ? { orgaoPublico: true } : {}),
      telefone: v.telefone || undefined,
      celular: v.celular || undefined,
      email: v.email || undefined,
      cep: v.cep || undefined, endereco: v.logradouro || undefined, numero: v.numero || undefined,
      bairro: v.bairro || undefined, cidade: v.cidade || undefined, estado: v.estado || undefined,
    }, "Não foi possível cadastrar o cliente. Tente de novo.").catch(recusarNoTopo);
  },
  opcao(c: { id: string; nome: string; nomeFantasia?: string | null }): OpcaoCadastro {
    // Fantasia em branco ("", de cadastro antigo) não vira opção sem nome
    const fantasia = c.nomeFantasia?.trim();
    return { value: c.id, label: fantasia || c.nome, descricao: fantasia ? c.nome : undefined };
  },
  /** O que a nota fiscal e o boleto exigem do cliente, para completar de dentro da emissão */
  get camposCompletar(): CampoRapido[] {
    const [tipo, documento] = CLIENTE.campos;
    return [
      tipo, { ...documento, obrigatorio: true, placeholder: "Somente números", dica: undefined, avisoParecidos: undefined },
      { nome: "cep", label: "CEP", tipo: "cep", colunas: 3 },
      { nome: "numero", label: "Número", placeholder: "Nº ou S/N", colunas: 3 },
      { nome: "logradouro", label: "Endereço" },
      { nome: "bairro", label: "Bairro" },
      { nome: "cidade", label: "Cidade", colunas: 4 },
      { nome: "estado", label: "UF", tipo: "uf", colunas: 2 },
    ];
  },
  async valoresParaCompletar(id: string): Promise<Record<string, string>> {
    const c = await ler(`/api/clientes/${id}`, "Não foi possível carregar o cliente. Tente de novo.");
    const t = (v: unknown) => (typeof v === "string" ? v : "");
    return { tipoPessoa: t(c.tipoPessoa) || "JURIDICA", cpfCnpj: t(c.cpfCnpj), cep: t(c.cep), numero: t(c.numero), logradouro: t(c.endereco), bairro: t(c.bairro), cidade: t(c.cidade), estado: t(c.estado) };
  },
  /** Grava só o preenchido (PATCH /api/clientes/[id]): campo deixado em branco não apaga o cadastro */
  async completar(id: string, v: Record<string, string>) {
    const { logradouro, cpfCnpj, ...resto } = v;
    return alterar<{ id: string; nome: string; nomeFantasia?: string | null }>(`/api/clientes/${id}`, {
      ...resto, ...(logradouro ? { endereco: logradouro } : {}), ...(cpfCnpj ? { cpfCnpj: formatarCpfCnpj(cpfCnpj) } : {}),
    }, "Não foi possível salvar o cliente. Tente de novo.");
  },
  /**
   * Editar no contexto (de dentro da OS e do orçamento): telefone, celular e e-mail do CADASTRO do cliente,
   * com os contatos logo abaixo. Muda em todo lugar — o painel diz isso. O resto fica no cadastro completo.
   */
  permissaoEditar: { modulo: "clientes", acao: "editar" } as PermissaoCriar,
  camposEdicao: [
    { nome: "telefone", label: "Telefone", colunas: 3, inputMode: "tel", placeholder: "(00) 0000-0000" },
    { nome: "celular", label: "Celular", colunas: 3, inputMode: "tel", placeholder: "(00) 00000-0000" },
    { nome: "email", label: "E-mail", inputMode: "email", placeholder: "contato@empresa.com.br" },
  ] as CampoRapido[],
  edicao(opcoes: { aoSalvar?: (c: { id: string }) => void; aoMudarContatos?: () => void } = {}): EdicaoDoSelecionado {
    return {
      escopo: "referencia", alvo: "do cliente", campos: CLIENTE.camposEdicao, permissao: CLIENTE.permissaoEditar,
      linkCadastroCompleto: (id) => `/clientes/${id}/editar`, mensagemSucesso: "Cliente atualizado.",
      valores: async (id) => valoresDe(await ler(`/api/clientes/${id}`, "Não foi possível carregar o cliente. Tente de novo."), CLIENTE.camposEdicao),
      async salvar(id, v, alterados) {
        // Primeiro grava; só depois avisa a tela (o aviso é opcional — a gravação, nunca)
        const c = await alterar<{ id: string }>(`/api/clientes/${id}`, soOQueMudou(v, alterados), "Não foi possível salvar o cliente. Tente de novo.");
        opcoes.aoSalvar?.(c);
      },
      extra: (id) => createElement(ContatosNoContexto, { clienteId: id, aoMudar: opcoes.aoMudarContatos }),
    };
  },
};

/* ───────── Contato do cliente (o "A/C" do orçamento) ───────── */
export const CONTATO = {
  permissao: { modulo: "clientes", acao: "editar" } as PermissaoCriar,
  campos: [
    { nome: "nome", label: "Nome", obrigatorio: true },
    { nome: "cargo", label: "Cargo", colunas: 3 },
    { nome: "telefone", label: "Telefone", colunas: 3, inputMode: "tel" },
    { nome: "email", label: "E-mail", inputMode: "email" },
  ] as CampoRapido[],
  /** Editar no contexto o contato escolhido: é o cadastro do cliente (referência). */
  edicao<T extends { id: string; nome: string }>(clienteId: string, contatos: readonly T[], aoSalvar: (c: T) => void, outrosCampos?: CampoRapido[]): EdicaoDoSelecionado {
    const campos = outrosCampos ?? CONTATO.campos;
    return {
      escopo: "referencia", alvo: "do contato", campos, permissao: CONTATO.permissao,
      linkCadastroCompleto: `/clientes/${clienteId}/editar`, mensagemSucesso: "Contato atualizado.",
      valores: async (id) => {
        const lista = await ler<Record<string, unknown>[]>(`/api/clientes/${clienteId}/contatos`, "Não foi possível carregar o contato. Tente de novo.");
        return valoresDe(lista.find((c) => c.id === id) ?? contatos.find((c) => c.id === id) ?? {}, campos);
      },
      async salvar(id, v, alterados) {
        const c = await alterar<T>(`/api/clientes/${clienteId}/contatos/${id}`, soOQueMudou(v, alterados), "Não foi possível salvar o contato. Tente de novo.");
        aoSalvar(c);
        return { value: c.id, label: c.nome };
      },
    };
  },
};

/* ───────── Local do cliente (a tabela é "unidades"; o texto é "Local", docs/vocabulario.md) ───────── */
export const UNIDADE = {
  entidade: { singular: "local", plural: "locais" },
  // O local é do cliente: quem edita o cliente pode criar.
  permissao: { modulo: "clientes", acao: "editar" } as PermissaoCriar,
  link: (clienteId: string) => `/clientes/${clienteId}/editar`,
  campos: [
    { nome: "nome", label: "Nome do local", obrigatorio: true, placeholder: "Ex: Matriz, Loja Centro, Bloco A" },
    { nome: "cep", label: "CEP", tipo: "cep", placeholder: "00000-000", colunas: 2 },
    { nome: "logradouro", label: "Endereço", placeholder: "Rua / Avenida", colunas: 4 },
    { nome: "numero", label: "Número", placeholder: "Nº", colunas: 2 },
    { nome: "cidade", label: "Cidade", colunas: 2 },
    { nome: "estado", label: "UF", tipo: "uf", colunas: 2 },
  ] as CampoRapido[],
  /** Cria a unidade (POST /api/unidades). A 1ª do cliente vira a principal. */
  criar(clienteId: string, v: Record<string, string>, principal = false) {
    return postar("/api/unidades", { ...v, clienteId, principal }, "Não foi possível cadastrar o local. Tente de novo.");
  },
  /** O endereço ao lado do nome distingue dois locais parecidos; o CEP e o CNPJ também acham */
  opcao(u: LocalParaBuscar): OpcaoCadastro {
    return { value: u.id, label: nomeComSituacao(u), descricao: enderecoDoLocal(u) || undefined, busca: outrosTermosDoLocal(u) || undefined };
  },
  /** Editar no contexto: nome e endereço do CADASTRO da unidade (muda em todo lugar). */
  camposEdicao: [
    { nome: "nome", label: "Nome do local", obrigatorio: true },
    { nome: "cep", label: "CEP", tipo: "cep", placeholder: "00000-000", colunas: 2 },
    { nome: "logradouro", label: "Endereço", placeholder: "Rua / Avenida", colunas: 4 },
    { nome: "numero", label: "Número", colunas: 2 },
    { nome: "complemento", label: "Complemento", colunas: 4 },
    { nome: "bairro", label: "Bairro", colunas: 2 },
    { nome: "cidade", label: "Cidade", colunas: 2 },
    { nome: "estado", label: "UF", tipo: "uf", colunas: 2 },
  ] as CampoRapido[],
  edicao<T extends { id: string; nome: string; cidade?: string | null }>(clienteId: string, aoSalvar: (u: T) => void): EdicaoDoSelecionado {
    return {
      escopo: "referencia", alvo: "do local", campos: UNIDADE.camposEdicao, permissao: UNIDADE.permissao,
      linkCadastroCompleto: clienteId ? UNIDADE.link(clienteId) : undefined, mensagemSucesso: "Local atualizado.",
      valores: async (id) => valoresDe(await ler(`/api/unidades/${id}`, "Não foi possível carregar o local. Tente de novo."), UNIDADE.camposEdicao),
      async salvar(id, v, alterados) {
        const u = await alterar<T>(`/api/unidades/${id}`, soOQueMudou(v, alterados), "Não foi possível salvar o local. Tente de novo.");
        aoSalvar(u);
        return UNIDADE.opcao(u);
      },
    };
  },
};

/* ───────── Técnico / colaborador ───────── */
export const TECNICO = {
  entidade: { singular: "técnico", plural: "técnicos" },
  permissao: { modulo: "equipes", acao: "gerenciar" } as PermissaoCriar,
  link: "/colaboradores/novo",
  campos: [
    { nome: "nome", label: "Nome completo", obrigatorio: true },
    { nome: "cpf", label: "CPF", obrigatorio: true, colunas: 3, inputMode: "numeric", placeholder: "000.000.000-00" },
    { nome: "telefone", label: "Telefone", obrigatorio: true, colunas: 3, inputMode: "tel", placeholder: "(00) 00000-0000" },
  ] as CampoRapido[],
  /**
   * Cria o colaborador (POST /api/tecnicos). Com `competenciaId` (tipo de OS da
   * atividade), já o habilita nessa competência — senão ele seria filtrado da lista.
   */
  criar(v: Record<string, string>, competenciaId?: string) {
    const cpf = (v.cpf ?? "").replace(/\D/g, "");
    if (cpf.length !== 11) return Promise.reject(new Error("CPF deve ter 11 dígitos."));
    return postar("/api/tecnicos", {
      nome: v.nome,
      cpf: formatarCpfCnpj(cpf),
      telefone: v.telefone,
      // Sem tipo, nada vai: "nenhuma habilidade" é escolha da ficha, não do cadastro curto (na empresa nova, vêm todas)
      ...(competenciaId && { competenciaIds: [competenciaId] }), cadastroCurto: true,
    }, "Não foi possível cadastrar o colaborador. Tente de novo.");
  },
};

/* ───────── Colaborador (o mesmo cadastro do técnico, para os seletores de equipe e de veículo) ───────── */
export interface OpcaoColaborador { id: string; nome: string }
export const COLABORADOR = {
  entidade: { singular: "colaborador", plural: "colaboradores" },
  permissao: TECNICO.permissao,
  link: TECNICO.link,
  campos: TECNICO.campos,
  camposEdicao: [TECNICO.campos[0], { ...TECNICO.campos[2], colunas: 6 }] as CampoRapido[],
  criar: (v: Record<string, string>): Promise<OpcaoColaborador> => TECNICO.criar(v),
  /** Editar no contexto o colaborador escolhido: nome e telefone (o resto é da ficha). */
  edicao(aoSalvar?: (c: OpcaoColaborador) => void): EdicaoDoSelecionado {
    return {
      escopo: "referencia", alvo: "do colaborador", campos: COLABORADOR.camposEdicao, permissao: COLABORADOR.permissao,
      linkCadastroCompleto: (id) => `/colaboradores/${id}/editar`, mensagemSucesso: "Colaborador atualizado.",
      valores: async (id) => valoresDe(await ler(`/api/tecnicos/${id}`, "Não foi possível carregar o colaborador. Tente de novo."), COLABORADOR.camposEdicao),
      async salvar(id, v, alterados) {
        const c = await alterar<OpcaoColaborador>(`/api/tecnicos/${id}`, soOQueMudou(v, alterados), "Não foi possível salvar o colaborador. Tente de novo.");
        aoSalvar?.(c);
      },
    };
  },
};

/* ───────── Equipe (o seletor de equipe do veículo) ───────── */
export interface OpcaoEquipe { id: string; nome: string }
export const EQUIPE = {
  entidade: { singular: "equipe", plural: "equipes", feminino: true },
  permissao: { modulo: "equipes", acao: "gerenciar" } as PermissaoCriar,
  // EQ-07: "Nova equipe" completa é no montador (nome, cor, líder e membros)
  link: "/colaboradores?equipes=1",
  campos: [{ nome: "nome", label: "Nome da equipe", obrigatorio: true, placeholder: "Ex: Equipe Norte" }] as CampoRapido[],
  /** Cria a equipe só com o nome (membros e veículos entram depois, na ficha). */
  criar: (v: Record<string, string>): Promise<OpcaoEquipe> => postar("/api/equipes", { nome: v.nome }, "Não foi possível cadastrar a equipe. Tente de novo."),
  /** Editar no contexto a equipe escolhida: o nome (membros e veículos são da ficha). */
  edicao(aoSalvar?: (e: OpcaoEquipe) => void): EdicaoDoSelecionado {
    return {
      escopo: "referencia", alvo: "da equipe", campos: EQUIPE.campos, permissao: EQUIPE.permissao,
      linkCadastroCompleto: (id) => `/equipes/${id}/editar`, mensagemSucesso: "Equipe atualizada.",
      valores: async (id) => valoresDe(await ler(`/api/equipes/${id}`, "Não foi possível carregar a equipe. Tente de novo."), EQUIPE.campos),
      async salvar(id, v, alterados) {
        const e = await alterar<OpcaoEquipe>(`/api/equipes/${id}`, soOQueMudou(v, alterados), "Não foi possível salvar a equipe. Tente de novo.");
        aoSalvar?.(e);
      },
    };
  },
};

/* ───────── Responsável técnico (colaborador com CREA — o RT dos orçamentos) ───────── */
const CAMPO_CREA: CampoRapido = { nome: "crea", label: "Registro (CREA/CFT/CRT)", obrigatorio: true, colunas: 3, placeholder: "Ex.: CREA SP-5061234567", maxLength: 60 };
/** Quem já é colaborador só ganha a função: a lista vem do cadastro, e o registro que a pessoa já tem vem junto */
const CAMPO_QUEM_RT: CampoRapido = {
  nome: "colaboradorId", label: "Quem", tipo: "select", placeholder: "Pessoa nova",
  dica: "Quem já é colaborador só ganha a função de responsável técnico: continua com o app, a agenda e as habilidades.",
  async buscarOpcoes() {
    const l = await ler<{ id: string; nome: string; tipo: string; crea: string | null }[]>("/api/tecnicos", "Não foi possível carregar os colaboradores. Tente de novo.");
    return (Array.isArray(l) ? l : []).filter((c) => c.tipo !== "RESPONSAVEL_TECNICO").map((c) => ({ value: c.id, label: c.nome, preenche: { crea: c.crea ?? "" } }));
  },
};
const soPessoaNova = (c: CampoRapido): CampoRapido => ({ ...c, visivel: (v) => !v.colaboradorId });
export interface OpcaoRt { id: string; nome: string; crea: string | null; ativo: boolean; formacao?: string | null; principal?: boolean }
export const RESPONSAVEL_TECNICO = {
  entidade: { singular: "responsável técnico", plural: "responsáveis técnicos" },
  permissao: TECNICO.permissao,
  link: TECNICO.link,
  campos: [
    CAMPO_QUEM_RT, soPessoaNova(TECNICO.campos[0]), soPessoaNova({ ...TECNICO.campos[1], colunas: 3 }), soPessoaNova({ ...TECNICO.campos[2], colunas: 3 }),
    { ...CAMPO_CREA, colunas: 6 },
  ] as CampoRapido[],
  camposEdicao: [TECNICO.campos[0], { ...TECNICO.campos[2], colunas: 3 }, CAMPO_CREA] as CampoRapido[],
  /** O rótulo do RT num seletor: nome, formação e registro com o conselho (lib/rt/registro) */
  rotulo: (t: Pick<OpcaoRt, "nome" | "crea" | "ativo" | "formacao">) => rotuloRt(t),
  /** Quem já é colaborador ganha a função, só com o registro (PATCH); a pessoa nova é cadastrada já como RT (POST). */
  async criar(v: Record<string, string>): Promise<OpcaoRt> {
    if (v.colaboradorId) {
      const t = await alterar<OpcaoRt>(`/api/tecnicos/${v.colaboradorId}`, { rt: true, crea: (v.crea ?? "").trim() }, "Não foi possível salvar o responsável técnico. Tente de novo.");
      return { id: t.id, nome: t.nome, crea: t.crea ?? null, formacao: t.formacao ?? null, ativo: true };
    }
    const cpf = (v.cpf ?? "").replace(/\D/g, "");
    if (cpf.length !== 11) throw new Error("CPF deve ter 11 dígitos.");
    if (!(v.crea ?? "").trim()) throw new Error("Informe o registro.");
    const t = await postar("/api/tecnicos", {
      nome: v.nome, cpf: formatarCpfCnpj(cpf), telefone: v.telefone, tipo: "RESPONSAVEL_TECNICO", crea: v.crea.trim(),
    }, "Não foi possível cadastrar o responsável técnico. Tente de novo.");
    return { id: t.id, nome: t.nome, crea: t.crea ?? null, ativo: true };
  },
  /** Editar no contexto o RT escolhido: nome, telefone e CREA (é o cadastro do colaborador — referência). */
  edicao(aoSalvar?: (t: OpcaoRt) => void): EdicaoDoSelecionado {
    return {
      escopo: "referencia", alvo: "do responsável técnico", campos: RESPONSAVEL_TECNICO.camposEdicao, permissao: RESPONSAVEL_TECNICO.permissao,
      linkCadastroCompleto: (id) => `/colaboradores/${id}/editar`, mensagemSucesso: "Responsável técnico atualizado.",
      valores: async (id) => valoresDe(await ler(`/api/tecnicos/${id}`, "Não foi possível carregar o responsável técnico. Tente de novo."), RESPONSAVEL_TECNICO.camposEdicao),
      async salvar(id, v, alterados) {
        const t = await alterar<OpcaoRt>(`/api/tecnicos/${id}`, soOQueMudou(v, alterados), "Não foi possível salvar o responsável técnico. Tente de novo.");
        aoSalvar?.(t);
      },
    };
  },
};

/* ───────── Tipo de OS (UX-8/Y3: sem sair da Nova OS ou da atividade) ───────── */
export const TIPO_OS = {
  entidade: { singular: "tipo de OS", plural: "tipos de OS" },
  permissao: { modulo: "configuracoes", acao: "gerenciar" } as PermissaoCriar,
  link: hrefSecaoConfig("tipos-os"),
  campos: [
    { nome: "nome", label: "Nome do tipo", obrigatorio: true, placeholder: "Ex: Higienização" },
  ] as CampoRapido[],
  criar(v: Record<string, string>) {
    return postar("/api/tipos-os", { nome: v.nome }, "Não foi possível cadastrar o tipo de OS. Tente de novo.");
  },
  /**
   * Editar no contexto (sem sair da OS): muda o CADASTRO do tipo, em todas as OS — o painel diz isso
   * ("Editando o cadastro do tipo de OS"). Só os campos simples; a regra do equipamento e os
   * formulários ficam no cadastro completo.
   */
  camposEdicao: [
    { nome: "nome", label: "Nome do tipo", obrigatorio: true },
    { nome: "descricao", label: "Descrição", tipo: "textarea" },
    { nome: "cor", label: "Cor", tipo: "cor", colunas: 2 },
  ] as CampoRapido[],
  edicao<T extends { id: string; nome: string; descricao?: string | null; cor?: string | null }>(tipos: readonly T[], aoSalvar: (t: T) => void): EdicaoDoSelecionado {
    return {
      escopo: "referencia", alvo: "do tipo de OS", campos: TIPO_OS.camposEdicao, permissao: TIPO_OS.permissao,
      linkCadastroCompleto: TIPO_OS.link, mensagemSucesso: "Tipo de OS atualizado.",
      valores: (id) => { const t = tipos.find((x) => x.id === id); return { nome: t?.nome ?? "", descricao: t?.descricao ?? "", cor: t?.cor ?? "" }; },
      async salvar(id, v, alterados) {
        const t = await alterar<T>(`/api/cadastros/tipos-os/${id}`, Object.fromEntries(alterados.map((k) => [k, v[k]])), "Não foi possível salvar o tipo de OS. Tente de novo.");
        aoSalvar(t);
        return { value: t.id, label: t.nome };
      },
    };
  },
};

/* ───────── Equipamento ───────── */
export const EQUIPAMENTO = {
  entidade: { singular: "equipamento", plural: "equipamentos" },
  permissao: { modulo: "equipamentos", acao: "criar" } as PermissaoCriar,
  link: "/equipamentos/novo",
  /** `unidades` só é pedido quando o contexto não define a unidade (ex.: OS sem endereço). */
  campos(unidades?: OpcaoCadastro[]): CampoRapido[] {
    return [
      ...(unidades ? [{ nome: "unidadeId", label: "Local", tipo: "select", obrigatorio: true,
        opcoes: unidades.map((u) => ({ value: u.value, label: u.label })) } as CampoRapido] : []),
      { nome: "tipo", label: "Tipo", tipo: "select", obrigatorio: true, placeholder: "Selecione o tipo",
        opcoes: Object.entries(LABELS_TIPO_EQUIPAMENTO).map(([value, label]) => ({ value, label })) },
      { nome: "marca", label: "Marca", colunas: 3, placeholder: "Ex: LG, Carrier" },
      { nome: "modelo", label: "Modelo", colunas: 3 },
      { nome: "numeroSerie", label: "Nº de série", colunas: 3, avisoSerie: true },
      { nome: "localizacao", label: "Ambiente", colunas: 3, placeholder: "Ex: Recepção" },
    ];
  },
  criar(unidadeId: string, v: Record<string, string>) {
    return postar("/api/equipamentos", {
      unidadeId: v.unidadeId || unidadeId,
      tipo: v.tipo, marca: v.marca, modelo: v.modelo,
      // sem espaços nas pontas: a etiqueta digitada com espaço não vira "outra" série
      numeroSerie: v.numeroSerie?.trim() || undefined, localizacao: v.localizacao || undefined,
    }, "Não foi possível cadastrar o equipamento. Tente de novo.");
  },
  /**
   * Editar no contexto: a identificação do CADASTRO do equipamento (muda em todo lugar). Tipo, unidade,
   * fotos e dados técnicos ficam no cadastro completo.
   */
  permissaoEditar: { modulo: "equipamentos", acao: "editar" } as PermissaoCriar,
  camposEdicao: [
    { nome: "nome", label: "Identificação", placeholder: "Ex: Split da recepção" },
    { nome: "marca", label: "Marca", colunas: 3 },
    { nome: "modelo", label: "Modelo", colunas: 3 },
    { nome: "numeroSerie", label: "Nº de série", colunas: 3 },
    { nome: "patrimonio", label: "Patrimônio", colunas: 3 },
    { nome: "localizacao", label: "Ambiente", placeholder: "Ex: Recepção" },
  ] as CampoRapido[],
  edicao<T extends { id: string }>(aoSalvar: (e: T) => void): EdicaoDoSelecionado {
    return {
      escopo: "referencia", alvo: "do equipamento", campos: EQUIPAMENTO.camposEdicao, permissao: EQUIPAMENTO.permissaoEditar,
      linkCadastroCompleto: (id) => `/equipamentos/${id}`, mensagemSucesso: "Equipamento atualizado.",
      valores: async (id) => valoresDe(await ler(`/api/equipamentos/${id}`, "Não foi possível carregar o equipamento. Tente de novo."), EQUIPAMENTO.camposEdicao),
      async salvar(id, v, alterados) {
        aoSalvar(await alterar<T>(`/api/equipamentos/${id}`, soOQueMudou(v, alterados), "Não foi possível salvar o equipamento. Tente de novo."));
      },
    };
  },
};

/* ───────── Produto / Serviço (catálogo) ───────── */
function camposCatalogo(exemplo: string): CampoRapido[] {
  return [
    { nome: "nome", label: "Nome", obrigatorio: true, placeholder: exemplo },
    { nome: "unidade", label: "Unidade", colunas: 2, placeholder: "un", temPadrao: true },
    { nome: "valorPadrao", label: "Valor de venda (R$)", colunas: 4, inputMode: "decimal", placeholder: "0,00" },
  ];
}
function valorNumero(v?: string): number | null {
  // "12.50" gravava 1.250: a leitura única de lib/forms/erros
  return v ? numeroDigitado(v) : null;
}

export const PRODUTO = {
  entidade: { singular: "produto", plural: "produtos" },
  // Catálogo de produtos/serviços é cadastro de Configurações.
  permissao: { modulo: "configuracoes", acao: "gerenciar" } as PermissaoCriar,
  link: hrefSecaoConfig("produtos"),
  campos: camposCatalogo("Ex: Filtro de ar 30x30"),
  criar(v: Record<string, string>) {
    return postar("/api/produtos", { nome: v.nome, unidade: v.unidade || "un", valorPadrao: valorNumero(v.valorPadrao) }, "Não foi possível cadastrar o produto. Tente de novo.");
  },
};

export const SERVICO = {
  entidade: { singular: "serviço", plural: "serviços" },
  permissao: { modulo: "configuracoes", acao: "gerenciar" } as PermissaoCriar,
  link: hrefSecaoConfig("servicos"),
  campos: camposCatalogo("Ex: Limpeza de split até 18.000 BTU"),
  criar(v: Record<string, string>) {
    return postar("/api/servicos", { nome: v.nome, unidade: v.unidade || "un", valorPadrao: valorNumero(v.valorPadrao) }, "Não foi possível cadastrar o serviço. Tente de novo.");
  },
};

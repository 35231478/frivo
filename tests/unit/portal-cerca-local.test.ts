/**
 * ACESSOS POR LOCAL (#607, PC2-17): a CERCA, parte estática. Toda tela, API e arquivo do portal declara aqui COMO
 * respeita o local do Usuário de local, e o teste confere que o arquivo usa mesmo aquilo. Funciona como o ratchet de
 * textos: uma rota nova do portal, sem entrar nesta lista, faz o teste falhar até alguém dizer como ela filtra o local.
 * A outra parte (portal-cerca-local-pg) troca ids de outro local em cada rota, num PostgreSQL real.
 *
 * As regras puras (lib/portal/escopo-local) também ficam aqui: quem vê o quê por papel.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  contatoVeLocal, dentroDoLocal, escopoDoCadastro, escopoDoContrato, escopoDoLocal, escopoDoRelatorioDoContrato, locaisDoContato, permissoesDoPapel,
} from "@/lib/portal/escopo-local";

const RAIZ = join(__dirname, "../..");
const ler = (rel: string) => readFileSync(join(RAIZ, rel), "utf8");

/** O que cada arquivo usa para ficar dentro dos locais do contato (todos os trechos precisam estar no arquivo) */
const CERCA: Record<string, { usa: string[]; por: string }> = {
  // ── Telas ──
  "app/(portal)/portal/(protegido)/dashboard/page.tsx": {
    usa: ["locaisDoPortal(user", "escopoDasOs({ ...user", "...escopoDoContrato(user)", "orcamentosQueOContatoAprova(user", "locais: locaisDoContato(user)", "equipamentosDoPortal(user)", "equipamentosQuePrecisamDeAtencao({ ...user"],
    por: "OS, confirmações, orçamentos, contratos, PMOC, equipamentos e o filtro de local; fatura e boleto pelas permissões (só Administrador)",
  },
  "app/(portal)/portal/(protegido)/chamados/page.tsx": { usa: ["osDaListaDeChamados(user, LIMITE)", "locaisDoPortal(user)"], por: "a lista (pelo leitor lib/portal/chamados-server) e o filtro de local" },
  "app/(portal)/portal/(protegido)/chamados/[id]/page.tsx": { usa: ["...escopoDasOs(user)"], por: "o chamado de outro local é 404" },
  "app/(portal)/portal/(protegido)/chamados/novo/page.tsx": { usa: ["locaisDoPortal(user", "locaisDoContato(user)", "escopoDasOs(user)", "user.localPadrao"], por: "os locais e equipamentos do formulário e o local padrão" },
  "app/(portal)/portal/(protegido)/locais/page.tsx": { usa: ["resumoDosLocais(user)"], por: "o leitor lib/portal/locais-server, com o mesmo escopo de cada tela" },
  "app/(portal)/portal/(protegido)/agenda/page.tsx": { usa: ["locaisDoPortal(user", "...escopoDoLocal(user)"], por: "as visitas e o filtro de local" },
  "app/api/portal/chamados/[id]/video/route.ts": { usa: ["...escopoDasOs(sessao.user)"], por: "enviar e assistir ao vídeo: o chamado de outro local é 404" },
  "app/(portal)/portal/(protegido)/documentos/page.tsx": { usa: ["locaisDoPortal(user", "...escopoDoLocal(user)", "...escopoDoContrato(user)", "locais: meusLocais", "meusLocais, agora"], por: "relatórios, contratos e ARTs, planos e laudos" },
  "app/(portal)/portal/(protegido)/documentos/local/[id]/page.tsx": { usa: ["redirect(`/portal/documentos?local="], por: "só redireciona: a tela de Documentos ignora o local que não é do contato" },
  "app/(portal)/portal/(protegido)/equipamentos/page.tsx": { usa: ["equipamentosDoPortal(sessao.user)", "equipamentosQuePrecisamDeAtencao(sessao.user)"], por: "a sessão leva o papel e os locais" },
  "app/(portal)/portal/(protegido)/equipamentos/[id]/page.tsx": { usa: ["equipamentoDoPortal(sessao.user", "escopoDasOs(sessao.user)", "equipamentosQuePrecisamDeAtencao(sessao.user)"], por: "o equipamento de outro local é 404" },
  "app/(portal)/portal/(protegido)/obras/page.tsx": { usa: ["obrasDoPortal(sessao.user)"], por: "filtroObras com escopoDoLocal" },
  "app/(portal)/portal/(protegido)/obras/[id]/page.tsx": { usa: ["obraDoPortal(sessao.user"], por: "filtroObras com escopoDoLocal" },
  "app/(portal)/portal/(protegido)/reclamacao/page.tsx": { usa: ["locaisDoPortal(user", "...dentroDoLocal(user)"], por: "os locais e equipamentos do formulário" },
  "app/(portal)/portal/(protegido)/perfil/page.tsx": { usa: ["id: user.id, empresaId: user.empresaId, clienteId: user.clienteId"], por: "a conta do próprio contato (PC2-15)" },
  "app/(portal)/portal/(protegido)/financeiro/page.tsx": { usa: ['exigePermissao(sessao, "verFinanceiro")'], por: "só Administrador: o Usuário de local perde verFinanceiro (permissoesDoPapel)" },
  "app/(portal)/portal/(protegido)/pedidos-compra/page.tsx": { usa: ["acessoPedidoNoPortal(user)"], por: "só Administrador: acessoPedidoNoPortal recusa o papel LOCAL" },
  "app/(portal)/portal/(protegido)/layout.tsx": { usa: ["acessoPedidoNoPortal(sessao.user)", "temObrasNoPortal(sessao.user)", "orcamentosDoHistorico(sessao.user", "podeGerirPessoas(sessao.user)", "temResumoDeLocais(sessao.user)"], por: "o menu segue as mesmas regras" },
  "app/(portal)/portal/(protegido)/orcamentos/page.tsx": { usa: ["orcamentosDoHistorico(user", "locaisDoPortal(user"], por: "PC2-14: a regra de quem aprova (o local só com a chave ligada, nos locais dele) e o filtro de local" },
  "app/(portal)/portal/(protegido)/[...naoExiste]/page.tsx": { usa: [], por: "sem dados (404)" },
  "app/(portal)/portal/definir-senha/page.tsx": { usa: [], por: "entrada, sem dados do cliente" },
  "app/(portal)/portal/esqueci-senha/page.tsx": { usa: [], por: "entrada, sem dados do cliente" },
  "app/(portal)/portal/login/page.tsx": { usa: [], por: "entrada, sem dados do cliente" },
  "app/(portal)/portal/page.tsx": { usa: [], por: "só redireciona" },
  "app/(portal)/portal/trocar-senha/page.tsx": { usa: [], por: "a senha do próprio contato" },
  "app/(portal)/portal/indisponivel/page.tsx": { usa: [], por: "o aviso do portal desligado, sem dados do cliente (caçada P4-3)" },
  "app/(portal)/portal/(protegido)/pessoas/page.tsx": { usa: ["podeGerirPessoas(sessao.user)", "pessoasDoCliente(sessao.user)"], por: "só o Administrador do cliente, com a autogestão ligada" },
  // ── APIs e arquivos ──
  "app/api/portal/chamados/route.ts": { usa: ["locaisDoContato(sessao.user)", "escopoDasOs(sessao.user)", "sessao.user.localPadrao"], por: "abre só nos locais do contato" },
  "app/api/portal/chamados/[id]/comentarios/route.ts": { usa: ["...escopoDasOs(sessao.user)"], por: "comenta só o chamado que vê" },
  "app/api/portal/chamados/[id]/comentarios/[comentarioId]/route.ts": { usa: ["...escopoDasOs(sessao.user)"], por: "corrige só o próprio comentário, no chamado que vê" },
  "app/api/portal/chamados/[id]/cancelar/route.ts": { usa: ["...escopoDasOs(sessao.user)"], por: "cancela só o chamado que abriu e que vê" },
  "app/api/portal/chamados/[id]/comentarios/anexos/[anexoId]/route.ts": { usa: ["...escopoDasOs(sessao.user)"], por: "o anexo do chamado que vê" },
  "app/api/portal/chamados/[id]/fotos/[anexoId]/route.ts": { usa: ["...escopoDasOs(sessao.user)"], por: "a foto do chamado que vê" },
  "app/api/portal/equipamentos/[id]/foto/route.ts": { usa: ["...dentroDoLocal(sessao.user)"], por: "a foto do equipamento de outro local é 404" },
  "app/api/portal/ocorrencias/[id]/foto/route.ts": { usa: ["ondeAtencaoDoCliente(sessao.user)"], por: "a ocorrência de outro local é 404" },
  "app/api/portal/pmocs/[id]/art/route.ts": { usa: ["g.locais"], por: "o plano de outro local é 404" },
  "app/api/portal/pmocs/[id]/documento/route.ts": { usa: ["g.locais"], por: "o plano de outro local é 404" },
  "app/api/portal/pmocs/[id]/relatorio-mensal/route.ts": { usa: ["g.locais"], por: "o plano de outro local é 404 (o registro do mês, fiscalização)" },
  "app/api/portal/laudos/[id]/arquivo/route.ts": { usa: ["g.locais"], por: "o laudo de outro local é 404" },
  "app/api/portal/contratos/[id]/relatorio-mensal/route.ts": { usa: ["escopoDoRelatorioDoContrato(g.contato, localId)"], por: "no contrato que cobre outro local, só o relatório do local dele; o inteiro e o de outro são 404" },
  "app/api/portal/obras/[id]/relatorio/route.ts": { usa: ["obraDoPortal(g.acesso"], por: "guardaPortalObras leva o papel e os locais" },
  "app/api/portal/obras/[id]/documentos/[documentoId]/route.ts": { usa: ["documentoDoPortal(g.acesso"], por: "guardaPortalObras leva o papel e os locais" },
  "app/api/portal/reclamacoes/route.ts": { usa: ["locaisDoContato(sessao.user)", "sessao.user.localPadrao"], por: "reclama só dos locais do contato" },
  "app/api/portal/boletos/[id]/pdf/route.ts": { usa: ["permissoes?.verBoletos"], por: "só Administrador: o Usuário de local perde verBoletos" },
  "app/api/portal/notas-fiscais/[id]/arquivo/route.ts": { usa: ["permissoes?.verFinanceiro", "arquivoNotaDoCliente(sessao.user.empresaId, sessao.user.clienteId"], por: "só Administrador: o Usuário de local perde verFinanceiro (PC2-18)" },
  "app/api/portal/pedidos-compra/route.ts": { usa: ["podePedidoNoPortal(sessao.user"], por: "só Administrador: podePedidoNoPortal recusa o papel LOCAL" },
  "app/api/portal/pedidos-compra/[id]/route.ts": { usa: ["podePedidoNoPortal(sessao.user"], por: "só Administrador: podePedidoNoPortal recusa o papel LOCAL" },
  "app/api/portal/pedidos-compra/[id]/anexo/route.ts": { usa: ['sessao.user.papel === "LOCAL"'], por: "só Administrador" },
  "app/api/portal/definir-senha/route.ts": { usa: [], por: "entrada, sem dados do cliente" },
  "app/api/portal/definir-senha/novo-convite/route.ts": { usa: [], por: "entrada, sem dados do cliente" },
  "app/api/portal/esqueci-senha/route.ts": { usa: [], por: "entrada, sem dados do cliente" },
  "app/api/portal/senha/route.ts": { usa: [], por: "a senha do próprio contato" },
  // Pessoas no portal (#607, item c): só o Administrador (podeGerirPessoas), e só os Usuários de local do próprio cliente
  "app/api/portal/pessoas/route.ts": { usa: ["portaDasPessoas()"], por: "só o Administrador do cliente, com a autogestão ligada" },
  "app/api/portal/pessoas/[id]/route.ts": { usa: ["portaDasPessoas()"], por: "só o Administrador do cliente, com a autogestão ligada" },
  "app/api/portal/pessoas/[id]/convite/route.ts": { usa: ["portaDasPessoas()"], por: "só o Administrador do cliente, com a autogestão ligada" },
  "app/api/portal/avisos/route.ts": { usa: ["where: { id, empresaId, clienteId, ativo: true }"], por: "os avisos opcionais do próprio contato, pelo e-mail do cadastro dele" },
  "app/api/portal/perfil/route.ts": { usa: ["id: sessao.user.id, empresaId: sessao.user.empresaId, clienteId: sessao.user.clienteId"], por: "os dados do próprio contato (PC2-15)" },
  // ── Fora do portal, com a sessão do portal ──
  "app/api/qr/[token]/chamado/route.ts": { usa: ["contatoVeLocal(sessao.user, equip.unidadeId)"], por: "de outro local, abre como sem login (item j)" },
  "app/(publico)/qr/[token]/page.tsx": { usa: ["contatoVeLocal(sessao.user"], por: "de outro local, o histórico é o de quem não entrou" },
};

/** Os leitores comuns que as telas chamam: cada um aplica o local por dentro */
const LEITORES: Record<string, string[]> = {
  "lib/portal-server.ts": ["...escopoDoLocal(user)", "locaisDoContato(user)"],
  "lib/portal/equipamentos-server.ts": ["const locais = locaisDoContato(c);"],
  "lib/portal/locais-server.ts": ["locaisDoPortal(user", "equipamentosDoPortal(user)", "ondeAtencaoDoCliente(user)", "locais: locaisDoContato(user)", "...escopoDasOs({ ...user", "orcamentosQueOContatoAprova(user"],
  "lib/portal/chamados-server.ts": ["...escopoDasOs(user)"],
  "lib/ocorrencias/portal-server.ts": ["const locais = locaisDoContato(c);"],
  "lib/pmoc-portal-server.ts": ["ondePlanoDoPortal(empresaId, clienteId, agora, op.locais)", "...(locais ? { id: { in: [...locais] } } : {})"],
  "lib/pmoc-laudos-server.ts": ["...(locais ? { id: { in: [...locais] } } : {})"],
  "lib/pmoc-portal-rotas.ts": ["locais: locaisDoContato(contato)"],
  "lib/projetos/portal-server.ts": ["...escopoDoLocal(a)", "papel: sessao.user.papel"],
  "lib/os/aceite-server.ts": ['status: "CONCLUIDA", ...escopo'],
  "lib/pedido-cliente/portal-server.ts": ['if (user.papel === "LOCAL")'],
  "lib/pedido-cliente/lembretes.ts": ['if (contato.papel === "LOCAL") return false;'],
  "lib/portal/orcamento-local-server.ts": ["if (!(await localAprovaOrcamento(u.empresaId, u.clienteId))) return null;", "...escopoDoLocal(u)", "const w = await orcamentosQueOContatoAprova(u, verValores);"],
  "lib/sessao-portal.ts": ["permissoesDoPapel(escopo.papel", "locais: escopo.locais"],
  "lib/auth-portal.ts": ["permissoesDoPapel(escopo.papel", "locais: escopo.locais"],
};

function arquivos(dir: string, nomes: string[]): string[] {
  const fora: string[] = [];
  for (const n of readdirSync(join(RAIZ, dir))) {
    const rel = join(dir, n);
    if (statSync(join(RAIZ, rel)).isDirectory()) fora.push(...arquivos(rel, nomes));
    else if (nomes.includes(n)) fora.push(relative(RAIZ, join(RAIZ, rel)));
  }
  return fora;
}

describe("cerca do local: toda rota do portal diz como respeita o local", () => {
  it("nenhuma tela, API ou arquivo do portal fica fora da lista", () => {
    const existentes = [...arquivos("app/(portal)/portal", ["page.tsx", "layout.tsx", "route.ts"]), ...arquivos("app/api/portal", ["route.ts"])].sort();
    const listados = Object.keys(CERCA).filter((f) => f.startsWith("app/(portal)/") || f.startsWith("app/api/portal/")).sort();
    expect(existentes).toEqual(listados);
  });

  it.each(Object.entries(CERCA))("%s usa o que declara", (arquivo, { usa }) => {
    const src = ler(arquivo);
    for (const trecho of usa) expect(src, `${arquivo}: falta "${trecho}"`).toContain(trecho);
  });

  it.each(Object.entries(LEITORES))("%s aplica o local por dentro", (arquivo, trechos) => {
    const src = ler(arquivo);
    for (const trecho of trechos) expect(src, `${arquivo}: falta "${trecho}"`).toContain(trecho);
  });
});

describe("regras do escopo por papel (lib/portal/escopo-local)", () => {
  const rui = { papel: "LOCAL" as const, locais: ["sul"] };
  const carlos = { papel: "ADMINISTRADOR" as const, locais: [] };
  const deHoje = { papel: null, locais: [] };

  it("sem papel e Administrador: todos os locais; Usuário de local: só os dele (sem local, nenhum)", () => {
    expect(locaisDoContato(deHoje)).toBeNull();
    expect(locaisDoContato(carlos)).toBeNull();
    expect(locaisDoContato(rui)).toEqual(["sul"]);
    expect(locaisDoContato({ papel: "LOCAL", locais: [] })).toEqual([]);
    expect(escopoDoLocal(deHoje)).toEqual({});
    expect(escopoDoLocal(rui)).toEqual({ unidade: { is: { id: { in: ["sul"] } } } });
    expect(escopoDoLocal({ papel: "LOCAL", locais: [] })).toEqual({ unidade: { is: { id: { in: [] } } } });
    expect(dentroDoLocal(carlos)).toEqual({});
    expect(dentroDoLocal(rui)).toEqual({ id: { in: ["sul"] } });
  });

  it("o local de um registro: o de fora, e o registro sem local, não passam para o Usuário de local", () => {
    expect(contatoVeLocal(rui, "sul")).toBe(true);
    expect(contatoVeLocal(rui, "norte")).toBe(false);
    expect(contatoVeLocal(rui, null)).toBe(false);
    expect(contatoVeLocal(deHoje, null)).toBe(true);
    expect(contatoVeLocal(carlos, "norte")).toBe(true);
  });

  it("contrato: o Usuário de local vê só o que cobre apenas os locais dele", () => {
    expect(escopoDoContrato(carlos)).toEqual({});
    expect(escopoDoContrato(rui)).toEqual({ unidades: { some: { unidadeId: { in: ["sul"] } }, every: { unidadeId: { in: ["sul"] } } } });
  });

  it("relatório mensal: no contrato que cobre outros locais, o Usuário de local só passa com o local dele", () => {
    const doLocal = { unidades: { some: { unidadeId: { in: ["sul"] } } } };
    expect(escopoDoRelatorioDoContrato(rui, "sul")).toEqual(doLocal);
    for (const outro of ["norte", "", null, undefined]) expect(escopoDoRelatorioDoContrato(rui, outro), String(outro)).toEqual(escopoDoContrato(rui));
    expect(escopoDoRelatorioDoContrato(carlos, "norte")).toEqual({});
  });

  it("permissões: o Usuário de local perde as do cliente inteiro; os outros ficam como estão", () => {
    const todas = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true, enviarPedidoCompra: true };
    expect(permissoesDoPapel(null, todas)).toEqual(todas);
    expect(permissoesDoPapel("ADMINISTRADOR", todas)).toEqual(todas);
    expect(permissoesDoPapel("LOCAL", todas)).toEqual({ verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true });
  });

  it("do cadastro: papel desconhecido vale como sem papel; o padrão é o marcado, senão o primeiro", () => {
    expect(escopoDoCadastro({ papelPortal: null })).toEqual({ papel: null, locais: [], localPadrao: null });
    expect(escopoDoCadastro({ papelPortal: "GERENTE" })).toEqual({ papel: null, locais: [], localPadrao: null });
    expect(escopoDoCadastro({ papelPortal: "ADMINISTRADOR", locaisPortal: [{ unidadeId: "sul" }] })).toEqual({ papel: "ADMINISTRADOR", locais: [], localPadrao: null });
    expect(escopoDoCadastro({ papelPortal: "LOCAL", locaisPortal: [{ unidadeId: "norte" }, { unidadeId: "sul", padrao: true }] }))
      .toEqual({ papel: "LOCAL", locais: ["norte", "sul"], localPadrao: "sul" });
    expect(escopoDoCadastro({ papelPortal: "LOCAL", locaisPortal: [{ unidadeId: "norte" }] })).toEqual({ papel: "LOCAL", locais: ["norte"], localPadrao: "norte" });
    expect(escopoDoCadastro({ papelPortal: "LOCAL", locaisPortal: [] })).toEqual({ papel: "LOCAL", locais: [], localPadrao: null });
  });
});

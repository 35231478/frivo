/**
 * Toda opção de Configurações age em algum lugar e está na tabela docs/configuracoes-opcoes.md.
 *
 * Opção nova (coluna num destes modelos) reprova enquanto ninguém a ler fora da tela e da rota que a gravam, ou enquanto
 * não estiver na tabela. As que hoje não agem ficam em SEM_USO, com o motivo; a que ganhar uso precisa sair de lá.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Os modelos que guardam opção da empresa (e o tipo de OS, que é quase todo opção) */
const MODELOS = ["Configuracao", "EmailConfig", "PmocConfiguracao", "DesempenhoConfig", "AdmissaoConfig", "DocumentoEmpresaConfig", "ResumoManhaConfig", "TipoOs"];
/** Colunas de registro, que não são opção */
const REGISTRO = new Set(["id", "empresaId", "usuarioId", "criadoEm", "atualizadoEm", "criadoPor", "atualizadoPor", "atualizadoPorId", "chaveEnum"]);

/** Quem só mostra ou grava a opção: não conta como uso */
const SO_GRAVA = [
  /^app\/api\/configuracoes\//, /^app\/api\/cadastros\//, /^app\/api\/email\/config\//, /^components\/config\//, /^components\/cadastros\//, /^components\/forms\/configuracoes-client\.tsx$/,
  /^lib\/config\/padroes\.ts$/, /^lib\/cadastros\/registro\.ts$/,
];

/** Coluna que existe no banco, sem tela e sem efeito: não se apaga coluna, então fica declarada aqui */
const SEM_USO: Record<string, string> = {
  "Configuracao.osExigirFoto": "sem tela; nunca chegou à ficha da OS",
  "Configuracao.osExigirAssinatura": "sem tela; nunca chegou à ficha da OS",
  "Configuracao.osPermitirSemContrato": "sem tela; nunca chegou à ficha da OS",
  "Configuracao.osExigirQuestionario": "sem tela; nunca chegou à ficha da OS",
  "Configuracao.osPermitirEdicaoConcluida": "sem tela; nunca chegou à ficha da OS",
  "Configuracao.clienteRtObrigatorio": "sem tela; não é exigência do cadastro",
  "Configuracao.clienteArtObrigatorio": "sem tela; não é exigência do cadastro",
  "Configuracao.clienteExigirDocumento": "sem tela; o documento não é obrigatório, por decisão",
  "Configuracao.corrigirDigitacao": "sem tela",
  "Configuracao.mostrarMapa": "sem tela",
  "Configuracao.mostrarDistancia": "sem tela",
  "Configuracao.mostrarTecnicoProximo": "sem tela",
  "Configuracao.orcamentoMostrarValoresMateriais": "sem tela",
  "Configuracao.notifEmailAbrirOs": "sem tela; os avisos ficam nos modelos de e-mail e de WhatsApp",
  "Configuracao.notifEmailConcluirOs": "sem tela; os avisos ficam nos modelos de e-mail e de WhatsApp",
  "Configuracao.notifWhatsappAbrirOs": "sem tela; os avisos ficam nos modelos de e-mail e de WhatsApp",
  "Configuracao.notifWhatsappConcluirOs": "sem tela; os avisos ficam nos modelos de e-mail e de WhatsApp",
  "EmailConfig.notifMedicaoGerada": "sem tela; a fatura sai pelo Enviar",
  "EmailConfig.notifLembreteVencimento": "sem tela; quem lembra é a Régua de cobrança",
  "EmailConfig.diasLembreteVencimento": "sem tela; quem lembra é a Régua de cobrança",
  "EmailConfig.notifCobrancaVencida": "sem tela; quem cobra é a Régua de cobrança",
  "EmailConfig.notifOsAberta": "sem tela; a abertura não avisa por e-mail",
  "EmailConfig.notifContratoAssinatura": "sem tela; o contrato sai pelo Enviar",
  "DesempenhoConfig.notaBaixaAte": "sem tela",
};

const raiz = process.cwd();
function listar(dir: string): string[] {
  return fs.readdirSync(path.join(raiz, dir), { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    return e.isDirectory() ? listar(p) : /\.tsx?$/.test(e.name) && !SO_GRAVA.some((r) => r.test(p)) ? [p] : [];
  });
}
/** As palavras do código que não é tela nem rota de gravação */
const palavras = new Set(["app", "lib", "components"].flatMap(listar)
  .flatMap((p) => fs.readFileSync(path.join(raiz, p), "utf8").replace(/\/\*[\s\S]*?\*\/|(?<![:"'])\/\/.*$/gm, " ").match(/[A-Za-z_]\w*/g) ?? []));
const schema = fs.readFileSync(path.join(raiz, "prisma/schema.prisma"), "utf8");
const TIPOS = /^(String|Int|Boolean|Decimal|Float|DateTime|Json|BigInt|Bytes)\b/;
const enums = new Set([...schema.matchAll(/^enum (\w+) \{/gm)].map((m) => m[1]));
const opcoes = MODELOS.flatMap((m) => {
  const corpo = schema.match(new RegExp(`^model ${m} \\{([\\s\\S]*?)^\\}`, "m"))?.[1];
  if (!corpo) throw new Error(`Modelo ${m} não está no schema.`);
  return corpo.split("\n").map((l) => l.trim().split(/\s+/))
    .filter(([campo, tipo]) => /^\w+$/.test(campo) && tipo && (TIPOS.test(tipo) || enums.has(tipo.replace(/[?[\]]/g, ""))) && !REGISTRO.has(campo))
    .map(([campo]) => ({ chave: `${m}.${campo}`, campo }));
});
const tabela = fs.readFileSync(path.join(raiz, "docs/configuracoes-opcoes.md"), "utf8");

describe("opção de Configurações", () => {
  it("o teste enxerga as opções", () => expect(opcoes.length).toBeGreaterThan(180));
  it("cada opção é lida fora da tela e da rota que a gravam", () => {
    const semUso = opcoes.filter((o) => !palavras.has(o.campo)).map((o) => o.chave);
    expect(semUso.filter((c) => !(c in SEM_USO)), "Opção que não age: ligar de verdade ou não criar").toEqual([]);
  });
  it("a exceção que ganhou uso, ou que saiu do schema, sai da lista", () => {
    const parada = new Set(opcoes.filter((o) => !palavras.has(o.campo)).map((o) => o.chave));
    expect(Object.keys(SEM_USO).filter((c) => !parada.has(c))).toEqual([]);
  });
  it("cada opção está na tabela de Configurações", () => {
    expect(opcoes.filter((o) => !tabela.includes(`\`${o.campo}\``)).map((o) => o.chave), "Incluir em docs/configuracoes-opcoes.md").toEqual([]);
  });
});

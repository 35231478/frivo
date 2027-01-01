/**
 * PJ4.2 PR C — as regras puras dos 10 itens (dados fictícios):
 *   6. o aviso do {{jornada}} em branco no contrato (só antes da assinatura; não bloqueia);
 *   8. as especialidades conforme a MESMA configuração em todos os documentos do cliente;
 *   9. "Não tenho e-mail" no link da admissão (o RH confirma; quem tem e-mail segue com o código);
 *  10. a faixa que passa da meia-noite e a jornada em escala (texto livre, sem conta de hora);
 *  11. o aviso suave acima de 44h por semana ou 10h por dia;
 *  12. endereço principal × local Principal: perguntar só quando os dois eram iguais;
 *  13. o histórico em páginas ("Carregar mais"), sem pular registro;
 *  18. (o desfazer só do último lote está em leva-i2-b-pg, com o banco).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  avisoJornadaVazia, faltaNaEtapa, formVazio, normalizarForm, podeConfirmarSemEmail, semEmailAguardandoRh,
  type FormAdmissao,
} from "@/lib/admissao/admissao";
import { conformeEspecialidades, textoTecnicosAtividade, textoTecnicosDaOs } from "@/lib/atividade-equipe";
import {
  avisosDaJornada, escalaLimpa, faixaNoturna, horasDaJornada, jornadaDoCorpo, minutosDaFaixa, problemasDaJornada, temJornada,
  textoDaJornada, textoJornadaDoColaborador, type DiaSemana, type FaixaJornada,
} from "@/lib/colaborador/jornada";
import { dentroDaJornada as dentroDaJornadaReembolso } from "@/lib/reembolso/sinais";
import { dentroDaJornada as dentroDaJornadaChat } from "@/lib/chat/presenca";
import {
  enderecosIguais, enderecoDoLocal, localDoEndereco, perguntarAtualizarEnderecoPrincipal, perguntarAtualizarLocal,
} from "@/lib/clientes/endereco-principal";
import { juntarPaginas, paginaDoHistorico, type EventoCliente } from "@/lib/clientes/historico";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");
const F = (dias: DiaSemana[], entrada: string, saida: string, ii: string | null = null, fi: string | null = null): FaixaJornada =>
  ({ dias, entrada, saida, intervaloInicio: ii, intervaloFim: fi });

/* ───────── 10 e 11: a jornada ───────── */

describe("PJ4.2 (decisão 10): a faixa que passa da meia-noite", () => {
  it("saída antes da entrada = dia seguinte: 22:00–06:00 são 8h; igual, inválida; as faixas do dia, como sempre", () => {
    expect(faixaNoturna(F(["SEG"], "22:00", "06:00"))).toBe(true);
    expect(faixaNoturna(F(["SEG"], "08:00", "17:00"))).toBe(false);
    expect(minutosDaFaixa(F(["SEG"], "22:00", "06:00"))).toBe(8 * 60);
    expect(minutosDaFaixa(F(["SEG"], "19:00", "07:00"))).toBe(12 * 60);
    expect(minutosDaFaixa(F(["SEG"], "22:00", "22:00"))).toBeNull();
    // as de antes, iguais (o cálculo das jornadas que já existem não muda)
    expect(minutosDaFaixa(F(["SEG"], "07:30", "17:30", "12:00", "13:00"))).toBe(9 * 60);
    expect(minutosDaFaixa(F(["SEG"], "08:00", "12:00", "11:00", "13:00"))).toBeNull();
  });
  it("o intervalo da faixa noturna pode cair depois da meia-noite, dentro do horário", () => {
    expect(minutosDaFaixa(F(["SEG"], "22:00", "06:00", "02:00", "03:00"))).toBe(7 * 60);
    expect(minutosDaFaixa(F(["SEG"], "22:00", "06:00", "23:30", "00:30"))).toBe(7 * 60);
    expect(minutosDaFaixa(F(["SEG"], "22:00", "06:00", "05:30", "07:00"))).toBeNull();
    expect(minutosDaFaixa(F(["SEG"], "22:00", "06:00", "21:00", "23:00"))).toBeNull();
    const p = problemasDaJornada([F(["SEG"], "22:00", "06:00", "02:00", "03:00"), F(["TER"], "22:00", "06:00", "05:30", "07:00"), F(["QUA"], "09:00", "09:00")]);
    expect(p.faixas).toEqual([[], ["O intervalo tem de ficar dentro do horário."], ["A saída não pode ser igual à entrada. Confira os horários."]]);
  });
  it("o contrato: a noturna no mesmo formato ('22:00 às 06:00'); as horas da semana contam a noite", () => {
    const noite = [F(["SEG", "TER", "QUA", "QUI", "SEX"], "22:00", "06:00", "02:00", "03:00")];
    expect(textoDaJornada(noite)).toBe("22:00 às 06:00, de segunda a sexta, com intervalo de 02:00 às 03:00 — 35h semanais");
    expect(horasDaJornada(noite).semana).toBe(35 * 60);
  });
  it("a situação no chat e o reembolso leem a noturna: a madrugada é da faixa do dia anterior", () => {
    const noite = [F(["SEG"], "22:00", "06:00")];
    // 30/11/2026 é segunda (Brasília = UTC−3)
    expect(dentroDaJornadaReembolso(new Date("2026-12-01T01:00:00Z"), noite)).toBe(true); // seg 22:00
    expect(dentroDaJornadaReembolso(new Date("2026-12-01T06:00:00Z"), noite)).toBe(true); // ter 03:00 (da faixa de seg)
    expect(dentroDaJornadaReembolso(new Date("2026-12-01T13:00:00Z"), noite)).toBe(false); // ter 10:00
    expect(dentroDaJornadaReembolso(new Date("2026-11-30T15:00:00Z"), noite)).toBe(false); // seg 12:00
    // a faixa do dia, como sempre (com a folga de 2h)
    const dia = [F(["SEG"], "08:00", "17:00")];
    expect(dentroDaJornadaReembolso(new Date("2026-11-30T21:00:00Z"), dia)).toBe(true); // seg 18:00
    expect(dentroDaJornadaReembolso(new Date("2026-11-30T23:00:00Z"), dia)).toBe(false); // seg 20:00
    expect(dentroDaJornadaReembolso(new Date("2026-12-01T06:00:00Z"), dia)).toBe(false); // ter 03:00
    expect(dentroDaJornadaChat(noite, new Date("2026-12-01T01:30:00Z"))).toBe(true); // seg 22:30
  });
});

describe("PJ4.2 (decisão 10): a jornada em escala (texto livre)", () => {
  it("vai para o contrato como escrita; sem escala, as faixas (o texto de sempre)", () => {
    expect(textoJornadaDoColaborador({ jornadaEscala: "12x36, das 07:00 às 19:00", jornadaFaixas: [F(["SEG"], "08:00", "17:00")] })).toBe("Escala 12x36, das 07:00 às 19:00");
    expect(textoJornadaDoColaborador({ jornadaEscala: "  Escala   6x1  " })).toBe("Escala 6x1");
    expect(textoJornadaDoColaborador({ jornadaEscala: null, jornadaEntrada: "08:00", jornadaSaida: "17:00", jornadaDias: ["SEG", "TER"] })).toBe("08:00 às 17:00, segunda, terça");
    expect(textoJornadaDoColaborador({ jornadaEscala: "   " })).toBe("");
    expect(escalaLimpa("x".repeat(200))).toHaveLength(80);
    expect(temJornada({ jornadaEscala: "12x36" })).toBe(true);
    expect(temJornada({})).toBe(false);
  });
  it("gravar: com a escala, as faixas e os campos antigos saem (nada de hora para calcular); sem ela, a escala sai", () => {
    expect(jornadaDoCorpo({ jornadaFaixas: [F(["SEG"], "08:00", "17:00")], jornadaEscala: "12x36" }))
      .toEqual({ jornadaFaixas: null, jornadaDias: [], jornadaEntrada: null, jornadaSaida: null, jornadaEscala: "12x36" });
    expect(jornadaDoCorpo({ jornadaFaixas: [F(["SEG"], "08:00", "17:00")], jornadaEscala: null })).toMatchObject({ jornadaEntrada: "08:00", jornadaEscala: null });
    expect(jornadaDoCorpo({ jornadaFaixas: [F(["SEG"], "08:00", "17:00")], jornadaEscala: "  " })).toMatchObject({ jornadaEntrada: "08:00", jornadaEscala: null });
    // cliente antigo, que não conhece a escala: não a apaga
    expect(jornadaDoCorpo({ jornadaFaixas: [F(["SEG"], "08:00", "17:00")] })).not.toHaveProperty("jornadaEscala");
    expect(jornadaDoCorpo({ jornadaEntrada: "08:00", jornadaSaida: "12:00" })).not.toHaveProperty("jornadaEscala");
  });
  it("a escala nunca entra em conta de hora: a situação no chat e o reembolso não julgam", () => {
    const semFaixas = jornadaDoCorpo({ jornadaEscala: "12x36" }).jornadaFaixas;
    expect(semFaixas).toBeNull();
    expect(dentroDaJornadaReembolso(new Date("2026-12-01T06:00:00Z"), [])).toBeNull();
    expect(dentroDaJornadaChat([], new Date("2026-12-01T06:00:00Z"))).toBeNull();
  });
});

describe("PJ4.2 (decisão 11): o aviso suave acima de 44h/semana ou 10h/dia", () => {
  it("44h certinhas e 10h num dia não avisam; acima, avisa (contando a noturna); nunca é erro", () => {
    const SEG_QUI = F(["SEG", "TER", "QUA", "QUI"], "07:30", "17:30", "12:00", "13:00"); // 9h
    const SEX = F(["SEX"], "07:30", "16:30", "12:00", "13:00"); // 8h
    expect(avisosDaJornada([SEG_QUI, SEX])).toEqual([]);
    expect(avisosDaJornada([F(["SEG"], "08:00", "18:00")])).toEqual([]); // 10h
    expect(avisosDaJornada([F(["SEG"], "08:00", "18:01")])).toEqual(["Mais de 10h por dia em Seg."]);
    expect(avisosDaJornada([F(["SEG", "TER", "QUA", "QUI", "SEX"], "19:00", "07:00")])).toEqual(["60h por semana: acima de 44h.", "Mais de 10h por dia em Seg, Ter, Qua, Qui, Sex."]);
    expect(avisosDaJornada([SEG_QUI, SEX, F(["SAB"], "08:00", "09:00")])).toEqual(["45h por semana: acima de 44h."]);
    // não bloqueia: a jornada segue válida
    expect(problemasDaJornada([F(["SEG", "TER", "QUA", "QUI", "SEX"], "19:00", "07:00")]).faixas).toEqual([[]]);
  });
});

/* ───────── 6: o {{jornada}} em branco ───────── */

describe("PJ4.2 (decisão 6): aviso do {{jornada}} em branco no contrato", () => {
  const MODELO = "Contrato de {{nome}}, jornada {{ jornada }}.";
  it("avisa só com o campo no modelo, sem jornada e antes da assinatura", () => {
    for (const s of ["CONVIDADO", "PREENCHENDO", "AGUARDANDO_ASSINATURA", "EXPIRADA"]) expect(avisoJornadaVazia(MODELO, s, false), s).toBe(true);
    for (const s of ["ASSINADO", "ENVIADO_CONTADOR", "ADMITIDO", "CANCELADA"]) expect(avisoJornadaVazia(MODELO, s, false), s).toBe(false);
    expect(avisoJornadaVazia(MODELO, "PREENCHENDO", true)).toBe(false);
    expect(avisoJornadaVazia("Contrato de {{nome}}.", "PREENCHENDO", false)).toBe(false);
    expect(avisoJornadaVazia("Jornada {{jornadaExtra}}", "PREENCHENDO", false)).toBe(false);
    expect(avisoJornadaVazia("", "PREENCHENDO", false)).toBe(false);
    expect(avisoJornadaVazia(null, "PREENCHENDO", false)).toBe(false);
  });
  it("só avisa: a assinatura e o envio não olham para ele", () => {
    const srv = ler("lib/admissao/admissao-server.ts");
    const assinar = srv.slice(srv.indexOf("export async function assinar("), srv.indexOf("export async function avisarRh("));
    expect(assinar).not.toMatch(/semJornadaNoContrato|avisoJornadaVazia|temJornada/);
    const reenviar = srv.slice(srv.indexOf("export async function reenviarConvite("), srv.indexOf("export async function invalidarConvite("));
    expect(reenviar).not.toMatch(/semJornadaNoContrato|avisoJornadaVazia|temJornada/);
  });
});

/* ───────── 9: sem e-mail ───────── */

describe("PJ4.2 (decisão 9): \"Não tenho e-mail\" no link da admissão", () => {
  const form = (o: Partial<FormAdmissao>): FormAdmissao => ({ ...formVazio(), ...o });
  it("só com o sim explícito; com ele, nenhum e-mail fica no rascunho", () => {
    expect(normalizarForm({ semEmail: true, email: "x@exemplo.test" })).toMatchObject({ semEmail: true, email: "" });
    expect(normalizarForm({ semEmail: "true", email: "x@exemplo.test" })).toMatchObject({ semEmail: false, email: "x@exemplo.test" });
    expect(normalizarForm({}).semEmail).toBe(false);
  });
  it("a etapa Dados não cobra o e-mail de quem não tem; de quem tem, cobra como sempre", () => {
    expect(faltaNaEtapa("DADOS", form({ semEmail: true, email: "" }))).not.toContain("E-mail");
    expect(faltaNaEtapa("DADOS", form({ semEmail: false, email: "" }))).toContain("E-mail");
    expect(faltaNaEtapa("DADOS", form({ semEmail: false, email: "invalido" }))).toContain("E-mail");
  });
  it("sem e-mail, só segue para o contrato com a confirmação do RH (enquanto preenche)", () => {
    expect(semEmailAguardandoRh({ semEmail: true }, null)).toBe(true);
    expect(semEmailAguardandoRh({ semEmail: true }, new Date())).toBe(false);
    expect(semEmailAguardandoRh({ semEmail: false }, null)).toBe(false);
    expect(["CONVIDADO", "PREENCHENDO"].every(podeConfirmarSemEmail)).toBe(true);
    expect(["AGUARDANDO_ASSINATURA", "ASSINADO", "CANCELADA", "EXPIRADA", "ADMITIDO"].some(podeConfirmarSemEmail)).toBe(false);
  });
  it("nenhum login nasce da admissão (com ou sem e-mail)", () => {
    for (const f of ["lib/admissao/admissao-server.ts", "lib/admissao/admissao-entrega-server.ts", "app/api/admissoes/[id]/sem-email/route.ts"])
      expect(ler(f), f).not.toMatch(/usuario\.(create|upsert|createMany)/);
  });
});

/* ───────── 8: as especialidades ───────── */

describe("PJ4.2 (decisão 8): as especialidades conforme a mesma configuração em todos os documentos", () => {
  const atividade = {
    tecnico: { nome: "Ana Lima", especialidades: ["VRF", "Chiller"] },
    tecnicosEquipe: [{ tecnico: { nome: "Caio Reis", especialidades: [] } }, { tecnico: { nome: "Ana Lima", especialidades: ["VRF"] } }],
    equipe: null,
  };
  it("desligada: as especialidades saem ANTES do documento; ligada, como vieram", () => {
    const off = conformeEspecialidades(atividade, false);
    expect(off.tecnico!.especialidades).toEqual([]);
    expect(off.tecnicosEquipe!.every((t) => t.tecnico.especialidades!.length === 0)).toBe(true);
    expect(conformeEspecialidades(atividade, true)).toBe(atividade);
    expect(textoTecnicosAtividade(off, { especialidades: true })).toBe("Ana Lima (responsável), Caio Reis");
    expect(textoTecnicosAtividade(conformeEspecialidades(atividade, true), { especialidades: true })).toBe("Ana Lima (responsável) — especialista em VRF e Chiller; Caio Reis");
  });
  it("a OS toda (medição, agenda e chamado do portal): sem repetir, cada um com as suas; desligada, só os nomes", () => {
    const outra = { tecnico: { nome: "Davi Melo", especialidades: ["Split"] }, tecnicosEquipe: [] };
    expect(textoTecnicosDaOs([atividade, outra], true)).toBe("Ana Lima — especialista em VRF e Chiller; Caio Reis; Davi Melo — especialista em Split");
    expect(textoTecnicosDaOs([atividade, outra], false)).toBe("Ana Lima, Caio Reis, Davi Melo");
    expect(textoTecnicosDaOs([{ tecnico: { nome: "Caio Reis", especialidades: [] }, tecnicosEquipe: [] }], true)).toBe("Caio Reis");
    expect(textoTecnicosDaOs([], true)).toBeNull();
    // a mesma pessoa em duas atividades aparece uma vez só
    const deNovo = { tecnico: { nome: "Caio Reis", especialidades: [] }, tecnicosEquipe: [{ tecnico: { nome: "Ana Lima", especialidades: ["VRF"] } }] };
    expect(textoTecnicosDaOs([atividade, deNovo], false)).toBe("Ana Lima, Caio Reis");
  });
  it("os três documentos que faltavam leem a MESMA chave (nenhuma configuração nova)", () => {
    const rel = ler("lib/relatorio-server.ts");
    expect(rel.match(/conformeEspecialidades\(/g)).toHaveLength(2); // o relatório da atividade e o relatório geral/medição
    expect(rel.match(/await mostrarEspecialidades\(/g)).toHaveLength(1);
    // O relatório da atividade usa a configuração guardada na emissão (#2547), lida da mesma chave
    expect(rel).toContain("conformeEspecialidades(atividade, doRelatorio.especialidades)");
    expect(ler("lib/relatorio-os/modelo-server.ts")).toContain("especialidades: c?.mostrarEspecialidadesTecnico ?? true");
    // Decisão 10 (jornada 20/12): a Agenda mostra só o nome; a especialidade fica no detalhe da visita
    expect(ler("app/(portal)/portal/(protegido)/agenda/page.tsx")).toContain("textoTecnicosDaOs(o.atividades, false)");
    expect(ler("components/relatorio/secao-atividade.tsx")).toContain("textoTecnicosAtividade(atividade, { especialidades: true })");
    expect(ler("prisma/schema.prisma").match(/mostrarEspecialidades\w*\s/g)).toHaveLength(1);
  });
});

/* ───────── 12: endereço principal × local Principal ───────── */

describe("PJ4.2 (decisão 12): endereço principal × local Principal", () => {
  const cliente = { endereco: "Rua das Flores", numero: "120", complemento: "", bairro: "Centro", cidade: "Campinas", estado: "SP", cep: "13010-000" };
  const local = { principal: true, logradouro: "rua das flores", numero: "120", complemento: null, bairro: "Centro", cidade: "Campinas", estado: "sp", cep: "13010000" };
  const novo = { ...cliente, endereco: "Avenida Brasil", numero: "900" };
  it("iguais = todos os campos (sem diferença de maiúscula, pontuação ou vazio × nulo); um campo diferente, não", () => {
    expect(enderecosIguais(local, cliente)).toBe(true);
    expect(enderecosIguais({ ...local, numero: "121" }, cliente)).toBe(false);
    expect(enderecosIguais({ ...local, complemento: "Sala 2" }, cliente)).toBe(false);
    expect(enderecosIguais({}, {})).toBe(false); // dois vazios não são "o mesmo endereço"
  });
  it("pergunta só quando o endereço mudou E o local Principal tinha o de antes; nos dois sentidos", () => {
    expect(perguntarAtualizarLocal(cliente, novo, local)).toBe(true);
    expect(perguntarAtualizarLocal(cliente, cliente, local)).toBe(false); // nada mudou
    expect(perguntarAtualizarLocal(cliente, { ...cliente, endereco: "RUA DAS FLORES" }, local)).toBe(false); // só a grafia
    expect(perguntarAtualizarLocal(cliente, novo, { ...local, numero: "7" })).toBe(false); // o local já era outro
    expect(perguntarAtualizarLocal(cliente, novo, null)).toBe(false);
    const localNovo = { ...local, logradouro: "Avenida Brasil", numero: "900" };
    expect(perguntarAtualizarEnderecoPrincipal(local, localNovo, cliente)).toBe(true);
    expect(perguntarAtualizarEnderecoPrincipal({ ...local, principal: false }, localNovo, cliente)).toBe(false); // só o Principal
    expect(perguntarAtualizarEnderecoPrincipal(local, localNovo, { ...cliente, numero: "1" })).toBe(false);
    expect(perguntarAtualizarEnderecoPrincipal(local, local, cliente)).toBe(false);
  });
  it("a cópia leva o mesmo endereço, nos nomes de cada lado", () => {
    expect(localDoEndereco(novo)).toEqual({ logradouro: "Avenida Brasil", numero: "900", complemento: null, bairro: "Centro", cidade: "Campinas", estado: "SP", cep: "13010-000" });
    expect(enderecoDoLocal({ ...local, logradouro: "Avenida Brasil" })).toMatchObject({ endereco: "Avenida Brasil", estado: "SP" });
  });
  it("o servidor só aplica com o \"sim\" e se eram iguais; nunca mexe nas OS", () => {
    for (const f of ["app/api/clientes/[id]/route.ts", "app/api/unidades/[id]/route.ts"]) expect(ler(f), f).not.toMatch(/ordemServico\.(update|updateMany)/);
    expect(ler("app/api/clientes/[id]/route.ts")).toMatch(/atualizarLocalPrincipal === true && enderecoPrincipalMudou\(existente, c\)[\s\S]{0,300}enderecosIguais\(principal, existente\)/);
    expect(ler("app/api/unidades/[id]/route.ts")).toMatch(/atualizarEnderecoCliente === true && existente\.principal && enderecoDoLocalMudou\(existente, u\)[\s\S]{0,300}enderecosIguais\(existente, cliente\)/);
  });
});

/* ───────── 13: o histórico em páginas ───────── */

describe("PJ4.2 (decisão 13): o histórico em páginas, sem pular nada", () => {
  const ev = (id: string, dia: number): EventoCliente => ({ id, tipo: "OS" as EventoCliente["tipo"], titulo: id, quando: new Date(Date.UTC(2026, 10, dia, 12)) });
  it("sem fonte cheia: tudo, sem 'mais antigos'", () => {
    const p = paginaDoHistorico([ev("a", 3), ev("b", 5), ev("c", 1)], [], 10);
    expect(p.eventos.map((e) => e.id)).toEqual(["b", "a", "c"]);
    expect(p).toMatchObject({ maisAntigos: false, proximo: null });
  });
  it("com uma fonte cheia: a página vai só até o corte dela (o mais antigo fica para a próxima) e diz de onde continuar", () => {
    // a fonte cheia trouxe os dias 20..10 (o 9 e antes não vieram); outra fonte trouxe o dia 5
    const p = paginaDoHistorico([ev("os20", 20), ev("os10", 10), ev("orc5", 5)], [new Date(Date.UTC(2026, 10, 10, 12))], 300);
    expect(p.eventos.map((e) => e.id)).toEqual(["os20", "os10"]);
    expect(p.maisAntigos).toBe(true);
    expect(p.proximo?.toISOString()).toBe("2026-11-10T12:00:00.000Z");
  });
  it("o limite não parte um instante: os do mesmo instante vêm juntos (a próxima página começa antes dele)", () => {
    const p = paginaDoHistorico([ev("a", 20), ev("b", 10), ev("c", 10), ev("d", 10), ev("e", 5)], [], 2);
    expect(p.eventos.map((e) => e.id)).toEqual(["a", "d", "c", "b"]);
    expect(p.maisAntigos).toBe(true);
    expect(p.proximo?.toISOString()).toBe("2026-11-10T12:00:00.000Z");
  });
  it("a fonte cheia sem nada mais antigo na página: ainda há o que carregar (os que não vieram dela)", () => {
    const p = paginaDoHistorico([ev("os20", 20), ev("os10", 10)], [new Date(Date.UTC(2026, 10, 10, 12))], 300);
    expect(p.eventos.map((e) => e.id)).toEqual(["os20", "os10"]);
    expect(p.maisAntigos).toBe(true);
    expect(p.proximo?.toISOString()).toBe("2026-11-10T12:00:00.000Z");
  });
  it("o limite corta a página sem partir um instante; a próxima continua antes da data da última; juntar não repete", () => {
    const todos = Array.from({ length: 5 }, (_, i) => ev(`e${i}`, 20 - i));
    const p1 = paginaDoHistorico(todos, [], 3);
    expect(p1.eventos.map((e) => e.id)).toEqual(["e0", "e1", "e2"]);
    expect(p1.maisAntigos).toBe(true);
    const p2 = paginaDoHistorico(todos.filter((e) => e.quando < p1.proximo!), [], 3);
    const j = juntarPaginas(p1.eventos, p2.eventos);
    expect(j.eventos.map((e) => e.id)).toEqual(["e0", "e1", "e2", "e3", "e4"]);
    expect(j.novos).toBe(2);
    expect(juntarPaginas(j.eventos, p2.eventos).novos).toBe(0);
  });
});

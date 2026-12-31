/**
 * "Abrir OS falando": as frases da prova (tests/unit/frivo-ia-abrir-os-pg), do jeito que o escritório fala: por voz,
 * abreviado, com erro de digitação e com o termo comum (laudo, gás, medição). Empresa, clientes e pessoas fictícios.
 *
 * `dito` é o que um modelo copiaria da fala, SEM corrigir (a prova confere que cada trecho está na frase, com o erro junto):
 * achar o cadastro é trabalho do Frivo. O dia não vem daqui: sai da regra do período (lib/ia/entender). A hora vai em
 * algarismos, que é a conta do modelo. `certo` é o cartão inteiro: o que a pessoa não disse tem de ficar em branco.
 */
export type Jeito = "voz" | "abreviação" | "erro de digitação" | "termo comum" | "parecidos";
export interface Dito {
  cliente: string; local?: string; equipamentos?: string[]; tipo?: string; tecnico?: string; outrosTecnicos?: string[]; equipe?: string; descricao?: string;
  hora?: string; prioridade?: "BAIXA" | "NORMAL" | "ALTA" | "URGENTE"; avisarCliente?: boolean;
}
export interface CartaoCerto { cliente: string; local?: string; equipamentos?: string[]; tipo?: string; quem?: string; dia?: string; hora?: string; servico?: string; prioridade?: string; pediuAviso?: boolean }
export interface Frase { jeito: Jeito; fala: string; dito: Dito; certo: CartaoCerto | { escolher: string; opcoes: string[] } }

const f = (jeito: Jeito, fala: string, dito: Dito, certo: Frase["certo"]): Frase => ({ jeito, fala, dito, certo });
const ALFA = "Equipe Alfa: Rafael Lima, Bruno Teixeira", BETA = "Equipe Beta: Ana Costa, Carlos Mendes";
const AMANHA = "2026-12-16", QUINTA = "2026-12-17", SEXTA = "2026-12-18";
const UTI = "Split UTI — LG Dual Inverter", CHILLER = "Chiller — Carrier 30XA", REC_A = "Split Recepção — LG Dual Inverter", REC_B = "Split Recepção — Samsung Wind Free";

export const FRASES: Frase[] = [
  /* voz: a fala corrida, com número por extenso e sem pontuação */
  f("voz", "abre uma os para o santa clara no split da uti para a equipe alfa amanhã às oito e avisa o cliente", { cliente: "santa clara", equipamentos: ["split da uti"], equipe: "equipe alfa", hora: "08:00", avisarCliente: true }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [UTI], quem: ALFA, dia: AMANHA, hora: "08:00", pediuAviso: true }),
  f("voz", "abre uma ordem de serviço pra padaria pão quente a câmara fria não gela manda o rafael lima amanhã às nove", { cliente: "padaria pão quente", equipamentos: ["câmara fria"], descricao: "a câmara fria não gela", tecnico: "rafael lima", hora: "09:00" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", equipamentos: ["Câmara fria — Danfoss Optyma"], quem: "Rafael Lima", dia: AMANHA, hora: "09:00", servico: "a câmara fria não gela" }),
  f("voz", "cria um chamado na escola horizonte o ar da biblioteca está pingando quem vai é a ana na quinta às duas da tarde", { cliente: "escola horizonte", equipamentos: ["ar da biblioteca"], descricao: "o ar da biblioteca está pingando", tecnico: "ana", hora: "14:00" }, { cliente: "Escola Horizonte", local: "Sede", equipamentos: ["Split Biblioteca — Elgin Eco"], quem: "Ana Costa", dia: QUINTA, hora: "14:00", servico: "o ar da biblioteca está pingando" }),
  f("voz", "eu preciso abrir uma ordem de serviço no restaurante sabor da serra pra equipe beta sexta às sete e meia da manhã", { cliente: "restaurante sabor da serra", equipe: "equipe beta", hora: "07:30" }, { cliente: "Sabor da Serra", local: "Cozinha", quem: BETA, dia: SEXTA, hora: "07:30" }),
  f("voz", "bota a equipe beta na clínica vida plena matriz amanhã dez horas limpeza do split da sala três", { cliente: "clínica vida plena", local: "matriz", equipe: "equipe beta", equipamentos: ["split da sala três"], descricao: "limpeza do split da sala três", hora: "10:00" }, { cliente: "Vida Plena", local: "Matriz", equipamentos: ["Split Sala 3 — Midea Xtreme"], quem: BETA, dia: AMANHA, hora: "10:00", servico: "limpeza do split da sala três" }),
  f("voz", "abre uma os urgente pro santa clara bloco b o split da recepção parou manda o bruno hoje às cinco da tarde", { cliente: "santa clara", local: "bloco b", equipamentos: ["split da recepção"], descricao: "o split da recepção parou", tecnico: "bruno", hora: "17:00", prioridade: "URGENTE" }, { cliente: "Santa Clara", local: "Bloco B", equipamentos: [REC_B], quem: "Bruno Teixeira", dia: "2026-12-15", hora: "17:00", servico: "o split da recepção parou", prioridade: "URGENTE" }),
  f("voz", "manda a turma alfa na escola horizonte depois de amanhã oito horas fazer a preventiva", { cliente: "escola horizonte", equipe: "turma alfa", tipo: "preventiva", hora: "08:00" }, { cliente: "Escola Horizonte", local: "Sede", tipo: "Preventiva", quem: ALFA, dia: QUINTA, hora: "08:00" }),
  f("voz", "abre um atendimento pra padaria pão quente com o rafael lima e o bruno amanhã às treze horas", { cliente: "padaria pão quente", tecnico: "rafael lima", outrosTecnicos: ["bruno"], hora: "13:00" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", quem: "Rafael Lima, Bruno Teixeira", dia: AMANHA, hora: "13:00" }),
  f("voz", "abre uma os de corretiva pro hospital santa clara chiller com barulho estranho", { cliente: "hospital santa clara", tipo: "corretiva", equipamentos: ["chiller"], descricao: "chiller com barulho estranho" }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [CHILLER], tipo: "Corretiva", servico: "chiller com barulho estranho" }),
  f("voz", "nova ordem de serviço cliente vida plena filial norte instalação de um split sexta às nove com a equipe alfa", { cliente: "vida plena", local: "filial norte", tipo: "instalação", descricao: "instalação de um split", equipe: "equipe alfa", hora: "09:00" }, { cliente: "Vida Plena", local: "Filial Norte", tipo: "Instalação", quem: ALFA, dia: SEXTA, hora: "09:00", servico: "instalação de um split" }),
  f("voz", "abre uma o s para o sabor da serra a câmara fria está com sete graus", { cliente: "sabor da serra", equipamentos: ["câmara fria"], descricao: "a câmara fria está com sete graus" }, { cliente: "Sabor da Serra", local: "Cozinha", equipamentos: ["Câmara fria de carnes — Elgin Slim"], servico: "a câmara fria está com sete graus" }),
  f("voz", "marca uma preventiva na escola horizonte para o dia vinte com o carlos às oito da manhã", { cliente: "escola horizonte", tipo: "preventiva", tecnico: "carlos", hora: "08:00" }, { cliente: "Escola Horizonte", local: "Sede", tipo: "Preventiva", quem: "Carlos Mendes", dia: "2026-12-20", hora: "08:00" }),
  f("voz", "registra uma os pra padaria pão quente não precisa marcar data ainda é a limpeza do split do salão", { cliente: "padaria pão quente", equipamentos: ["split do salão"], descricao: "limpeza do split do salão" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", equipamentos: ["Split Salão — Elgin Eco"], servico: "limpeza do split do salão" }),
  f("voz", "abre uma os no santa clara para os aparelhos da uti e o chiller equipe alfa amanhã às oito", { cliente: "santa clara", equipamentos: ["uti", "chiller"], equipe: "equipe alfa", hora: "08:00" }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [UTI, CHILLER], quem: ALFA, dia: AMANHA, hora: "08:00" }),
  f("voz", "coloca a equipe do rafael lima na vida plena matriz amanhã às onze", { cliente: "vida plena", local: "matriz", equipe: "equipe do rafael lima", hora: "11:00" }, { cliente: "Vida Plena", local: "Matriz", quem: ALFA, dia: AMANHA, hora: "11:00" }),

  /* abreviação: mensagem curta de escritório */
  f("abreviação", "abrir OS sta clara, split uti, eq alfa, amanhã 8h", { cliente: "sta clara", equipamentos: ["split uti"], equipe: "alfa", hora: "08:00" }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [UTI], quem: ALFA, dia: AMANHA, hora: "08:00" }),
  f("abreviação", "nova os pad pão quente cam fria rafael lima amanhã 9h", { cliente: "pão quente", equipamentos: ["cam fria"], tecnico: "rafael lima", hora: "09:00" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", equipamentos: ["Câmara fria — Danfoss Optyma"], quem: "Rafael Lima", dia: AMANHA, hora: "09:00" }),
  f("abreviação", "OS escola horizonte prev 18/12 8h ana", { cliente: "escola horizonte", tipo: "prev", tecnico: "ana", hora: "08:00" }, { cliente: "Escola Horizonte", local: "Sede", tipo: "Preventiva", quem: "Ana Costa", dia: SEXTA, hora: "08:00" }),
  f("abreviação", "abre OS rest. sabor da serra corret. câmara fria", { cliente: "sabor da serra", tipo: "corret.", equipamentos: ["câmara fria"] }, { cliente: "Sabor da Serra", local: "Cozinha", equipamentos: ["Câmara fria de carnes — Elgin Slim"], tipo: "Corretiva" }),
  f("abreviação", "abre os vida plena matriz split sl 3 bruno qui 14h", { cliente: "vida plena", local: "matriz", equipamentos: ["split sl 3"], tecnico: "bruno", hora: "14:00" }, { cliente: "Vida Plena", local: "Matriz", equipamentos: ["Split Sala 3 — Midea Xtreme"], quem: "Bruno Teixeira", dia: QUINTA, hora: "14:00" }),
  f("abreviação", "abre os sta clara bl b split recep equipe beta sex 7h30", { cliente: "sta clara", local: "bl b", equipamentos: ["split recep"], equipe: "equipe beta", hora: "07:30" }, { cliente: "Santa Clara", local: "Bloco B", equipamentos: [REC_B], quem: BETA, dia: SEXTA, hora: "07:30" }),
  f("abreviação", "abre O.S. p/ escola horizonte, ar da sala 1, eq. beta, amanhã 13h", { cliente: "escola horizonte", equipamentos: ["ar da sala 1"], equipe: "beta", hora: "13:00" }, { cliente: "Escola Horizonte", local: "Sede", equipamentos: ["Split Sala 1 — Elgin Eco"], quem: BETA, dia: AMANHA, hora: "13:00" }),
  f("abreviação", "abre os santa clara tag HSC-003", { cliente: "santa clara", equipamentos: ["HSC-003"] }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [CHILLER] }),
  f("abreviação", "abre os pão quente split 36 mil btu limpeza urg", { cliente: "pão quente", equipamentos: ["split 36 mil btu"], descricao: "limpeza", prioridade: "URGENTE" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", equipamentos: ["Split Salão — Elgin Eco"], servico: "limpeza", prioridade: "URGENTE" }),
  f("abreviação", "gera os vida plena filial norte equipe alfa dia 18 10h", { cliente: "vida plena", local: "filial norte", equipe: "equipe alfa", hora: "10:00" }, { cliente: "Vida Plena", local: "Filial Norte", quem: ALFA, dia: SEXTA, hora: "10:00" }),
  f("abreviação", "abre os cliente 11.222.333/0001-44 preventiva equipe beta amanhã 8h", { cliente: "11.222.333/0001-44", tipo: "preventiva", equipe: "equipe beta", hora: "08:00" }, { cliente: "Santa Clara", tipo: "Preventiva", quem: BETA, dia: AMANHA, hora: "08:00" }),
  f("abreviação", "abrir os sabor da serra c/ carlos + ana seg que vem não, amanhã 15h", { cliente: "sabor da serra", tecnico: "carlos", outrosTecnicos: ["ana"], hora: "15:00" }, { cliente: "Sabor da Serra", local: "Cozinha", quem: "Carlos Mendes, Ana Costa", dia: AMANHA, hora: "15:00" }),

  /* erro de digitação */
  f("erro de digitação", "habre uma os pra santa clra split da uti equipe alfa amanha 8h", { cliente: "santa clra", equipamentos: ["split da uti"], equipe: "equipe alfa", hora: "08:00" }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [UTI], quem: ALFA, dia: AMANHA, hora: "08:00" }),
  f("erro de digitação", "abre uma os na padria pao quente camra fria nao gela", { cliente: "padria pao quente", equipamentos: ["camra fria"], descricao: "camra fria nao gela" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", equipamentos: ["Câmara fria — Danfoss Optyma"], servico: "camra fria nao gela" }),
  f("erro de digitação", "abri uma ordem de serviso pra escola orizonte com a ana amnha as 10h", { cliente: "escola orizonte", tecnico: "ana", hora: "10:00" }, { cliente: "Escola Horizonte", local: "Sede", quem: "Ana Costa", dia: AMANHA, hora: "10:00" }),
  f("erro de digitação", "cria os no restaurnte sabor da sera equipe beta sesta 9h", { cliente: "restaurnte sabor da sera", equipe: "equipe beta", hora: "09:00" }, { cliente: "Sabor da Serra", local: "Cozinha", quem: BETA, dia: SEXTA, hora: "09:00" }),
  f("erro de digitação", "abre os vida plna matris split sala 3 com o brno amanhã 8h", { cliente: "vida plna", local: "matris", equipamentos: ["split sala 3"], tecnico: "brno", hora: "08:00" }, { cliente: "Vida Plena", local: "Matriz", equipamentos: ["Split Sala 3 — Midea Xtreme"], quem: "Bruno Teixeira", dia: AMANHA, hora: "08:00" }),
  f("erro de digitação", "nova os escola horizonte ar da bibliotca pingano", { cliente: "escola horizonte", equipamentos: ["ar da bibliotca"], descricao: "ar da bibliotca pingano" }, { cliente: "Escola Horizonte", local: "Sede", equipamentos: ["Split Biblioteca — Elgin Eco"], servico: "ar da bibliotca pingano" }),
  f("erro de digitação", "lansa uma os coretiva pro santa clara no chiler do bloco a", { cliente: "santa clara", local: "bloco a", tipo: "coretiva", equipamentos: ["chiler"] }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [CHILLER], tipo: "Corretiva" }),
  f("erro de digitação", "abre os padaria pao qente ekipe alfa quinta 8h", { cliente: "padaria pao qente", equipe: "alfa", hora: "08:00" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", quem: ALFA, dia: QUINTA, hora: "08:00" }),
  f("erro de digitação", "abre uma os de preventva pra vida plena filial nrte", { cliente: "vida plena", local: "filial nrte", tipo: "preventva" }, { cliente: "Vida Plena", local: "Filial Norte", tipo: "Preventiva" }),
  f("erro de digitação", "abre os sta clara split resepção bloco b rafael lma amanha 14h", { cliente: "sta clara", local: "bloco b", equipamentos: ["split resepção"], tecnico: "rafael lma", hora: "14:00" }, { cliente: "Santa Clara", local: "Bloco B", equipamentos: [REC_B], quem: "Rafael Lima", dia: AMANHA, hora: "14:00" }),
  f("erro de digitação", "abre um xamado na escola horizonte sala 2 nao liga carlos mendis hj 16h", { cliente: "escola horizonte", equipamentos: ["sala 2"], descricao: "sala 2 nao liga", tecnico: "carlos mendis", hora: "16:00" }, { cliente: "Escola Horizonte", local: "Sede", equipamentos: ["Split Sala 2 — Elgin Eco"], quem: "Carlos Mendes", dia: "2026-12-15", hora: "16:00", servico: "sala 2 nao liga" }),
  f("erro de digitação", "abre os sabor da serra instalasao equipe alfa dia 18 as 8h", { cliente: "sabor da serra", tipo: "instalasao", equipe: "equipe alfa", hora: "08:00" }, { cliente: "Sabor da Serra", local: "Cozinha", tipo: "Instalação", quem: ALFA, dia: SEXTA, hora: "08:00" }),

  /* termo comum: a pessoa diz do jeito dela e o cartão sai com o termo da tela */
  f("termo comum", "abre uma os pra fazer o laudo do chiller do santa clara com a ana amanhã 8h", { cliente: "santa clara", tipo: "laudo", equipamentos: ["chiller"], descricao: "fazer o laudo do chiller", tecnico: "ana", hora: "08:00" }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [CHILLER], tipo: "Vistoria técnica", quem: "Ana Costa", dia: AMANHA, hora: "08:00", servico: "fazer o relatório técnico do chiller" }),
  f("termo comum", "manda a equipe alfa dar uma carga de gás no split do salão da padaria pão quente amanhã 10h", { cliente: "padaria pão quente", tipo: "carga de gás", equipamentos: ["split do salão"], descricao: "carga de gás no split do salão", equipe: "equipe alfa", hora: "10:00" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", equipamentos: ["Split Salão — Elgin Eco"], tipo: "Recarga de fluido refrigerante", quem: ALFA, dia: AMANHA, hora: "10:00", servico: "carga de fluido refrigerante no split do salão" }),
  f("termo comum", "marca uma medição na escola horizonte com o carlos quinta 9h", { cliente: "escola horizonte", tipo: "medição", tecnico: "carlos", hora: "09:00" }, { cliente: "Escola Horizonte", local: "Sede", tipo: "Medição de temperatura", quem: "Carlos Mendes", dia: QUINTA, hora: "09:00" }),
  f("termo comum", "abre os sabor da serra, falta gás na câmara fria", { cliente: "sabor da serra", equipamentos: ["câmara fria"], descricao: "falta gás na câmara fria" }, { cliente: "Sabor da Serra", local: "Cozinha", equipamentos: ["Câmara fria de carnes — Elgin Slim"], servico: "falta fluido refrigerante na câmara fria" }),
  f("termo comum", "preciso de um laudo técnico na vida plena matriz sexta 14h com o bruno", { cliente: "vida plena", local: "matriz", tipo: "laudo técnico", descricao: "laudo técnico", tecnico: "bruno", hora: "14:00" }, { cliente: "Vida Plena", local: "Matriz", tipo: "Vistoria técnica", quem: "Bruno Teixeira", dia: SEXTA, hora: "14:00", servico: "relatório técnico" }),
  f("termo comum", "abre uma os de conserto no santa clara, split da uti vazando gás", { cliente: "santa clara", tipo: "conserto", equipamentos: ["split da uti"], descricao: "split da uti vazando gás" }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [UTI], tipo: "Corretiva", servico: "split da uti vazando fluido refrigerante" }),
  f("termo comum", "agenda uma aferição de temperatura na padaria pão quente amanhã 7h com o rafael lima", { cliente: "padaria pão quente", tipo: "aferição de temperatura", descricao: "aferição de temperatura", tecnico: "rafael lima", hora: "07:00" }, { cliente: "Padaria Pão Quente", local: "Loja Centro", tipo: "Medição de temperatura", quem: "Rafael Lima", dia: AMANHA, hora: "07:00", servico: "medição de temperatura" }),
  f("termo comum", "abre uma os de recarga de gás pro chiller do hospital santa clara", { cliente: "hospital santa clara", tipo: "recarga de gás", equipamentos: ["chiller"] }, { cliente: "Santa Clara", local: "Bloco A", equipamentos: [CHILLER], tipo: "Recarga de fluido refrigerante" }),
  f("termo comum", "manda o bruno fazer uma lavagem no ar da sala 1 da escola horizonte amanhã 13h30", { cliente: "escola horizonte", equipamentos: ["ar da sala 1"], tipo: "lavagem", tecnico: "bruno", hora: "13:30" }, { cliente: "Escola Horizonte", local: "Sede", equipamentos: ["Split Sala 1 — Elgin Eco"], tipo: "Higienização", quem: "Bruno Teixeira", dia: AMANHA, hora: "13:30" }),
  f("termo comum", "abre os vida plena matriz com laudo da qualidade do ar equipe beta amanhã 8h", { cliente: "vida plena", local: "matriz", descricao: "laudo da qualidade do ar", equipe: "equipe beta", hora: "08:00" }, { cliente: "Vida Plena", local: "Matriz", quem: BETA, dia: AMANHA, hora: "08:00", servico: "laudo da qualidade do ar" }),
  f("termo comum", "abre os de vistoria na padaria pão quente avisa o cliente por favor quinta 8h rafael lima", { cliente: "padaria pão quente", tipo: "vistoria", tecnico: "rafael lima", hora: "08:00", avisarCliente: true }, { cliente: "Padaria Pão Quente", local: "Loja Centro", tipo: "Vistoria técnica", quem: "Rafael Lima", dia: QUINTA, hora: "08:00", pediuAviso: true }),

  /* parecidos: nunca adivinhar, a resposta certa é a pergunta com as opções */
  f("parecidos", "abre uma os para o mercado bom preço com a equipe alfa amanhã 8h", { cliente: "mercado", equipe: "equipe alfa", hora: "08:00" }, { escolher: "cliente", opcoes: ["Mercado Bom Preço (Cliente)", "Mercado Bom Preço Filial (Cliente)"] }),
  f("parecidos", "abre uma os no santa clara para o split da recepção", { cliente: "santa clara", equipamentos: ["split da recepção"] }, { escolher: "equipamento", opcoes: [`${REC_A} · 12.000 BTU/h · Recepção · TAG HSC-001 · Bloco A`, `${REC_B} · 18.000 BTU/h · Recepção · TAG HSC-004 · Bloco B`] }),
  f("parecidos", "abre uma os na escola horizonte o ar da sala não gela", { cliente: "escola horizonte", equipamentos: ["ar da sala"] }, { escolher: "equipamento", opcoes: ["Split Sala 1 — Elgin Eco · 12.000 BTU/h · Sala 1 · TAG EH-001", "Split Sala 2 — Elgin Eco · 12.000 BTU/h · Sala 2 · TAG EH-002"] }),
  f("parecidos", "abre os padaria pão quente com o rafael amanhã 8h", { cliente: "padaria pão quente", tecnico: "rafael", hora: "08:00" }, { escolher: "técnico", opcoes: ["Rafael Lima", "Rafael Nunes"] }),
  f("parecidos", "manda a equipe norte na escola horizonte amanhã 8h", { cliente: "escola horizonte", equipe: "equipe norte", hora: "08:00" }, { escolher: "equipe", opcoes: ["Equipe Norte A", "Equipe Norte B"] }),
  f("parecidos", "abre uma os no santa clara bloco com a equipe beta", { cliente: "santa clara", local: "bloco", equipe: "equipe beta" }, { escolher: "local", opcoes: ["Bloco A", "Bloco B"] }),
  f("parecidos", "abre os pro bom preço equipe beta sexta 9h", { cliente: "bom preço", equipe: "equipe beta", hora: "09:00" }, { escolher: "cliente", opcoes: ["Mercado Bom Preço (Cliente)", "Mercado Bom Preço Filial (Cliente)"] }),
  f("parecidos", "abre os no santa clara bloco a para o split lg", { cliente: "santa clara", local: "bloco a", equipamentos: ["split lg"] }, { escolher: "equipamento", opcoes: [`${REC_A} · 12.000 BTU/h · Recepção · TAG HSC-001`, `${UTI} · 24.000 BTU/h · UTI · TAG HSC-002`] }),
  f("parecidos", "abre uma os no santa clara com a equipe alfa amanhã 8h", { cliente: "santa clara", equipe: "equipe alfa", hora: "08:00" }, { cliente: "Santa Clara", quem: ALFA, dia: AMANHA, hora: "08:00" }),
  f("parecidos", "abre uma os na escola horizonte para o split do auditório", { cliente: "escola horizonte", equipamentos: ["split do auditório"] }, { cliente: "Escola Horizonte", local: "Sede" }),
  f("parecidos", "abre uma os na padaria pão quente para o ar", { cliente: "padaria pão quente", equipamentos: ["ar"] }, { escolher: "equipamento", opcoes: ["Câmara fria — Danfoss Optyma · Estoque · TAG PQ-001", "Split Salão — Elgin Eco · 36.000 BTU/h · Salão · TAG PQ-002"] }),
];

/** A empresa da prova (e1) e outra com nomes iguais (e2), que nunca pode aparecer */
export async function semearAbrirOs(prisma: any) {
  const ligar = (ids: string[]) => ({ connect: ids.map((id) => ({ id })) });
  for (const e of ["e1", "e2"]) {
    await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: `12.345.678/000${e === "e1" ? 1 : 2}-90`, email: `${e}@empresa.exemplo` } });
    await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Gestão", email: `gestao-${e}@empresa.exemplo`, senha: "x", role: "ADMIN" } });
    await prisma.empresaModulo.create({ data: { empresaId: e, modulo: "frivoIa", ativo: true } });
  }
  const tecnicos: [string, string][] = [["t-rafael", "Rafael Lima"], ["t-nunes", "Rafael Nunes"], ["t-bruno", "Bruno Teixeira"], ["t-ana", "Ana Costa"], ["t-carlos", "Carlos Mendes"]];
  await prisma.veiculo.createMany({ data: [
    { id: "v-ana", empresaId: "e1", placa: "FRV2B22", marca: "Fiat", modelo: "Fiorino" },
  ] });
  for (const [k, [id, nome]] of tecnicos.entries()) {
    await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: `000.000.000-0${k}`, telefone: "(11) 90000-0000", email: `${id}@empresa.exemplo`, ...(id === "t-ana" && { veiculoId: "v-ana" }) } });
  }
  // Só o Rafael Lima entra no app
  await prisma.usuario.create({ data: { id: "u-rafael", empresaId: "e1", nome: "Rafael Lima", email: "t-rafael@empresa.exemplo", senha: "x", role: "TECNICO" } });
  for (const [id, nome] of [["to-cor", "Corretiva"], ["to-pre", "Preventiva"], ["to-ins", "Instalação"], ["to-vis", "Vistoria técnica"], ["to-flu", "Recarga de fluido refrigerante"], ["to-med", "Medição de temperatura"], ["to-hig", "Higienização"]]) {
    await prisma.tipoOs.create({ data: { id, empresaId: "e1", nome, colaboradoresCompetentes: ligar(tecnicos.map(([t]) => t).filter((t) => !(id === "to-ins" && t === "t-carlos"))) } });
  }
  for (const [id, nome, liderId, membros] of [["eq-alfa", "Alfa", "t-rafael", ["t-rafael", "t-bruno"]], ["eq-beta", "Beta", "t-ana", ["t-ana", "t-carlos"]], ["eq-na", "Equipe Norte A", "t-bruno", ["t-bruno"]], ["eq-nb", "Equipe Norte B", "t-carlos", ["t-carlos"]]] as [string, string, string, string[]][]) {
    await prisma.equipe.create({ data: { id, empresaId: "e1", nome, liderId, membros: ligar(membros) } });
  }
  await prisma.veiculo.create({ data: { id: "v-alfa", empresaId: "e1", placa: "FRV1A11", marca: "Renault", modelo: "Kangoo", equipeId: "eq-alfa" } });
  const clientes: [string, string, string | null, string, [string, string][]][] = [
    ["c-hsc", "Hospital Santa Clara Ltda", "Santa Clara", "11.222.333/0001-44", [["un-a", "Bloco A"], ["un-b", "Bloco B"]]],
    ["c-pao", "Padaria Pão Quente", null, "22.333.444/0001-55", [["un-pao", "Loja Centro"]]],
    ["c-esc", "Escola Horizonte", null, "33.444.555/0001-66", [["un-esc", "Sede"]]],
    ["c-ser", "Restaurante Sabor da Serra Ltda", "Sabor da Serra", "44.555.666/0001-77", [["un-ser", "Cozinha"]]],
    ["c-vid", "Clínica Vida Plena Ltda", "Vida Plena", "55.666.777/0001-88", [["un-mat", "Matriz"], ["un-nor", "Filial Norte"]]],
    ["c-bp1", "Mercado Bom Preço", null, "66.777.888/0001-99", [["un-bp1", "Loja 1"]]],
    ["c-bp2", "Mercado Bom Preço Filial", null, "77.888.999/0001-00", [["un-bp2", "Loja 2"]]],
  ];
  for (const [id, nome, nomeFantasia, cpfCnpj, unidades] of clientes) {
    await prisma.cliente.create({ data: { id, empresaId: "e1", nome, nomeFantasia, cpfCnpj, email: `${id}@cliente.exemplo`, unidades: { create: unidades.map(([uid, n]) => ({ id: uid, empresaId: "e1", nome: n })) } } });
  }
  await prisma.cliente.create({ data: { id: "x-hsc", empresaId: "e2", nome: "Santa Clara SIGILOSO", cpfCnpj: "99.999.999/0001-99", unidades: { create: [{ id: "x-un", empresaId: "e2", nome: "Bloco A SIGILOSO" }] } } });
  const eq = (id: string, unidadeId: string, nome: string, marca: string, modelo: string, capacidade: string | null, patrimonio: string, localizacao: string, empresaId = "e1") =>
    ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", nome, marca, modelo, capacidade, patrimonio, localizacao });
  await prisma.equipamento.createMany({ data: [
    eq("q-reca", "un-a", "Split Recepção", "LG", "Dual Inverter", "12.000 BTU/h", "HSC-001", "Recepção"), eq("q-uti", "un-a", "Split UTI", "LG", "Dual Inverter", "24.000 BTU/h", "HSC-002", "UTI"),
    eq("q-chi", "un-a", "Chiller", "Carrier", "30XA", "80 TR", "HSC-003", "Cobertura"), eq("q-recb", "un-b", "Split Recepção", "Samsung", "Wind Free", "18.000 BTU/h", "HSC-004", "Recepção"),
    eq("q-cam", "un-pao", "Câmara fria", "Danfoss", "Optyma", null, "PQ-001", "Estoque"), eq("q-sal", "un-pao", "Split Salão", "Elgin", "Eco", "36.000 BTU/h", "PQ-002", "Salão"),
    eq("q-s1", "un-esc", "Split Sala 1", "Elgin", "Eco", "12.000 BTU/h", "EH-001", "Sala 1"), eq("q-s2", "un-esc", "Split Sala 2", "Elgin", "Eco", "12.000 BTU/h", "EH-002", "Sala 2"), eq("q-bib", "un-esc", "Split Biblioteca", "Elgin", "Eco", "18.000 BTU/h", "EH-003", "Biblioteca"),
    eq("q-car", "un-ser", "Câmara fria de carnes", "Elgin", "Slim", null, "SS-001", "Cozinha"), eq("q-exa", "un-ser", "Split Salão", "Midea", "Xtreme", "30.000 BTU/h", "SS-002", "Salão"),
    eq("q-vp3", "un-mat", "Split Sala 3", "Midea", "Xtreme", "9.000 BTU/h", "VP-003", "Sala 3"), eq("q-vp1", "un-nor", "Split Consultório 1", "Midea", "Xtreme", "9.000 BTU/h", "VP-001", "Consultório 1"),
    eq("x-uti", "x-un", "Split UTI SIGILOSO", "LG", "Dual Inverter", null, "HSC-002", "UTI", "e2"),
  ] });
}

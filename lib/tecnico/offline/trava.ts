/**
 * O que, RECUSADO, não trava o resto da atividade — a mesma regra no aparelho (a fila) e no servidor (o lote): a
 * leitura de QR (C13: equipamento de outro cliente) e a MENSAGEM do chat (ex.: a OS não é mais do técnico). Recusadas,
 * elas não podem segurar o checklist, as fotos e a conclusão do serviço, nem as outras mensagens. Também a correção e a
 * exclusão da despesa (D7, recusadas quando o escritório já decidiu): a despesa não é o serviço.
 */
// Varredura do chat: também a correção do equipamento da FOTO DO CHAT (ex.: o escritório tirou o equipamento da OS) —
// recusada, ela não pode segurar o serviço (hotfix-chat-2 §3)
/**
 * Varredura do chat — e o que NÃO ESPERA a atividade travada: a mensagem do chat. Uma recusa do serviço (ex.: concluir
 * sem o resumo) segurava a mensagem com OS escrita depois, para sempre em "Enviando…" (com sinal), sem dizer por quê; a
 * mensagem não depende do serviço. A mesma regra no aparelho e no servidor.
 */
// Fotos do veículo pelo app ("Pedir fotos ao responsável"): as fotos do veículo também não esperam nada — não são de
// OS nenhuma, e uma recusa sem OS anterior (ex.: uma gravação inválida) não pode segurá-las no aparelho
// O formulário do tipo de OS também: é ele que destrava o encerramento ou a conclusão recusada por falta dele
export const NAO_ESPERAM: ReadonlySet<string> = new Set(["comentario", "fotosVeiculo", "formularioAtividade"]);
// B5 (auditoria 05/12): o LANÇAMENTO da despesa também — recusado (ex.: o escritório desligou despesas ou passou a exigir
// a foto enquanto o técnico estava sem sinal), ele segurava o "Concluir" da OS e, fora de OS, as despesas seguintes
// N6: o "desfazer cadastro" recusado (ex.: o escritório já mexeu no equipamento) também: o equipamento só fica na OS
// T5: o "desvincular" recusado (ex.: o colega lançou foto nele, a permissão foi desligada) idem
// A situação do equipamento (Normal / Atenção / Parado, e o que precisa) também: é opcional, nunca segura o
// checklist nem o Concluir (a seguinte do MESMO equipamento ainda espera por ela no servidor: lib/tecnico/sync)
// A1: a foto movida entre Antes e Depois e o "Iniciar limpeza" também: recusados (ex.: a foto foi apagada pelo colega),
// não seguram o checklist, as fotos nem o Concluir
// A13: o registro do primeiro acesso (sempre sem OS) também: recusado, não segura a despesa sem OS que vier depois
// Item 7 (ficha do equipamento): a foto do cadastro recusada (ex.: o escritório já pôs uma) também — é do cadastro,
// não da visita
// Item 9 (A33): o áudio do "O que está acontecendo" também — recusado (ex.: áudio inválido, atividade já concluída por
// outro), ele volta a pedir a descrição na tela (NAO_VALEM_RECUSADAS), mas não segura o checklist, as fotos e o Concluir
// A23: a etiqueta lida depois do cadastro (só preenche o vazio) recusada (ex.: o escritório desligou o cadastro em campo)
// também: é do cadastro, e o serviço não espera por ela
// A24/A30: a correção do cadastro recusada (ex.: a empresa desligou a correção) também — inclusive os dados da unidade
// externa (item 12), que vão pela correção
// Item 15 (A26 no app): o "Recado para a próxima equipe" também — recusado (ex.: a atividade foi cancelada), ele não
// segura o encerramento da visita nem a conclusão que vêm depois: o recado é para a outra equipe, não é o serviço
// Item 12 (A30+A31): ligar/desligar a unidade externa e as fotos dela recusadas também (ex.: sem Equipamentos › Editar,
// a condensadora saiu do cliente, 5 fotos já no cadastro) — é do cadastro, não segura o serviço
// Fotos do veículo pelo app: recusadas (ex.: o escritório cancelou o pedido, o veículo passou a outro responsável),
// não seguram nada — são do cadastro do veículo, sempre sem OS (a despesa sem OS e o primeiro acesso seguem)
// P-25 (g4-35): "Minha assinatura" recusada (ex.: o usuário não está ligado a um colaborador) também não — é do cadastro
// do colaborador, sempre sem OS: a despesa sem OS, o primeiro acesso e as fotos do veículo que vierem depois seguem
// P-23: o reenvio da despesa recusada também (ex.: o escritório desligou despesas): a linha mostra o motivo
// A9: "Quem está junto?" recusada (ex.: o escritório desligou a pergunta ou trocou a equipe) também: não é o serviço
// 24/12: a etiqueta QR colada na ficha recusada (já está em outro equipamento) também: é do cadastro, não do serviço
// 31/12: a troca e o aviso da etiqueta de cadastro inativo recusados também: é do cadastro
export const NAO_TRAVAM: ReadonlySet<string> = new Set(["colarEtiquetaQr", "passarEtiquetaQr", "avisarEtiquetaInativa", "assumirVisita", "devolverVisita", "visualizada", "scan", "comentario", "fotoChatEquipamento", "despesa", "despesaEditar", "despesaExcluir", "despesaReenviar", "desfazerCadastroEquipamento", "gravarSerie", "desvincularEquipamento", "situacaoEquipamento", "fotoMomento", "iniciarLimpeza", "primeiroAcesso", "fotoCadastroEquipamento", "audioSituacao", "etiquetaLida", "etiquetaIlegivel", "corrigirEquipamento", "recado", "ligarExterna", "fotoExterna", "fotosVeiculo", "minhaAssinatura", "presentes"]);

/**
 * Decisão D3 (varredura do chat) — o que NÃO marca o início de uma atividade agendada: "A caminho" e "Cheguei" (como
 * antes) e o chat (a mensagem e o equipamento da foto do chat). Avisar "chego às 14h" não é começar o serviço: antes, o
 * horário de início ficava errado.
 *
 * A9: dizer quem está junto também não é começar o serviço (as horas contam do início dele).
 * 31/12: a etiqueta de cadastro inativo (passar para o ativo, ou avisar o escritório) também não: é do cadastro.
 */
export const NAO_INICIAM: ReadonlySet<string> = new Set(["avisoCliente", "comentario", "fotoChatEquipamento", "presentes", "assumirVisita", "devolverVisita", "passarEtiquetaQr", "avisarEtiquetaInativa"]);
export const iniciaAtividade = (ops: readonly { tipo: string }[]) => ops.some((o) => !NAO_INICIAM.has(o.tipo));

/**
 * Decisão N9 — gravação ATRASADA: a atividade foi concluída (por outro técnico, ou pelo escritório) enquanto este
 * aparelho estava sem sinal. As FOTOS do equipamento e as RESPOSTAS do checklist ainda entram (o que o técnico fez não
 * se perde; a atividade continua concluída); o resto volta recusado com este código, e a mensagem diz quem concluiu.
 */
export const STATUS_JA_CONCLUIDA = 410;

/**
 * Um dia inteiro (23/12) — O TÉCNICO FOI TROCADO enquanto este aparelho estava sem sinal: o que o técnico anterior
 * registrou no equipamento (fotos, respostas, medições, situação) entra; o resto (chegada, início, material, pausa,
 * conclusão) é de quem está com a OS agora e volta recusado com este código, sem segurar o que entra. Só vale para quem
 * já tinha gravado nesta atividade (lib/execucao/contexto) e nunca troca a resposta de outra pessoa (lib/tecnico/sync).
 */
export const STATUS_TECNICO_TROCADO = 423;
export const ENTRAM_DEPOIS_DA_TROCA: ReadonlySet<string> = new Set(["foto", "fotoMomento", "fotoOs", "resposta", "tudoOk", "audio", "formulario", "formularioAtividade", "situacaoEquipamento", "iniciarLimpeza"]);
/**
 * Uma semana de rua (24/12) — N9 com a mesma lista da troca. Dupla nos chillers, o João sem sinal: a Maria concluiu e o
 * "Tudo normal" dele (o checklist inteiro num toque), a situação e o início do serviço voltavam recusados, enquanto a foto
 * e a resposta dada item a item entravam. A1: a foto movida entre Antes e Depois entra como a foto.
 */
export const ENTRAM_DEPOIS_DE_CONCLUIDA: ReadonlySet<string> = ENTRAM_DEPOIS_DA_TROCA;

/**
 * A gravação `tipo` espera uma recusada da mesma atividade, gravada antes dela? A mensagem do chat nunca espera
 * (NAO_ESPERAM); a foto e a resposta não esperam a recusa por "atividade já concluída" (N9) — entram mesmo assim.
 * `statusRecusada` ausente = uma recusa qualquer. A mesma regra no aparelho (a fila) e no servidor (o lote).
 */
export const esperaRecusada = (tipo: string, statusRecusada?: number | null) =>
  !NAO_ESPERAM.has(tipo) && !(statusRecusada === STATUS_JA_CONCLUIDA && ENTRAM_DEPOIS_DE_CONCLUIDA.has(tipo))
  && !(statusRecusada === STATUS_TECNICO_TROCADO && ENTRAM_DEPOIS_DA_TROCA.has(tipo));

/**
 * Um dia inteiro (23/12) — a FALHA PASSAGEIRA (o servidor respondeu 5xx, 408 ou 429: "tenta de novo sozinho") não é uma
 * recusa. A situação do equipamento falhou por um instante, o "Concluir" do mesmo envio entrou e, na 2ª tentativa, a
 * situação foi recusada porque a atividade já estava concluída: o que o técnico registrou se perdia. Enquanto uma destas
 * espera a nova tentativa, o que FECHA a atividade espera também. A mesma regra no aparelho (a fila) e no servidor (o lote).
 */
export const FECHAM_ATIVIDADE: ReadonlySet<string> = new Set(["concluir", "naoConcluida"]);
/** Não travam a atividade quando recusadas (NAO_TRAVAM), mas o servidor não as aceita depois de concluída */
export const PERDEM_DEPOIS_DE_CONCLUIDA: ReadonlySet<string> = new Set([
  "situacaoEquipamento", "audioSituacao", "iniciarLimpeza", "gravarSerie", "fotoCadastroEquipamento", "etiquetaIlegivel", "colarEtiquetaQr", "passarEtiquetaQr", "corrigirEquipamento", "ligarExterna", "fotoExterna",
  "desfazerCadastroEquipamento", "desvincularEquipamento", "presentes",
]);
export const falhaPassageira = (status: number) => status >= 500 || status === 408 || status === 429;
export const seguraOFechamento = (tipo: string, status: number) => PERDEM_DEPOIS_DE_CONCLUIDA.has(tipo) && falhaPassageira(status);
/** Falhou tantas vezes seguidas: vira recusada (com "Tentar de novo" na Sincronização) e para de segurar o Concluir */
export const MAX_TENTATIVAS_SEGURANDO = 8;

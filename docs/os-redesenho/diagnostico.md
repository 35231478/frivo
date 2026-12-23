# Tela da OS (escritório): diagnóstico

Pedido do Edione (08/12/2026): a tela de detalhe da OS (`/ordens/[id]`) está complexa e difícil de entender. Este documento lista **tudo** o que ela mostra hoje, para que o redesenho não perca nenhuma função. A proposta está em `proposta.md` e os rascunhos em `rascunhos/`.

Fontes: o código da master de 08/12 (`app/(dashboard)/ordens/[id]/page.tsx`, `components/os/os-detalhe.tsx`, `components/os/central/*` e os componentes de cada aba) e os prints já guardados em `docs/prints/os-painel/`, `docs/prints/os-aceite-cliente/` e `docs/prints/os-leva-f/`.

## 1. O problema em poucas linhas

| Medida | Hoje |
|---|---|
| Altura gasta antes do conteúdo, em 1366 × 768 | cerca de 460 px dos 712 abaixo da barra do topo (65%); o primeiro conteúdo começa perto dos 520 px da tela (medido nos prints de 1440 × 900; os blocos têm a mesma altura em 1366): número e selos, trilha de 5 etapas, 4 cartões de número, a linha "Status automático… ajustar à mão" e, na OS concluída, a faixa do aceite com 3 botões |
| Quantas vezes o status aparece numa OS concluída aguardando o cliente | 8: selo "Concluída", selo "Aguardando confirmação do cliente", trilha, "Status automático (Concluída)", faixa do aceite, "O que falta", cartão "1 de 1 concluída", selo da atividade no painel |
| Cliques para ver as **fotos** de uma atividade concluída | 3 e uma troca de página: abrir a atividade no painel, "Executar" (vai para outra página), abrir o cartão do equipamento. A foto grande é o 4º clique, em outra aba. No painel aparece só "N fotos", sem miniatura |
| Cliques para ler o **texto do técnico** por equipamento | 3 e uma troca de página (o mesmo caminho). O relato geral da atividade aparece cortado em 90 caracteres e, ao abrir, sem dizer que foi o técnico que escreveu |
| Blocos que aparecem vazios na maioria das OS | "Nenhum orçamento vinculado", "Nenhum item na OS", "Esta OS ainda não foi faturada", "Nenhuma etapa com prazo nesta OS", "Nenhuma atividade com prazo próprio", "Nenhum pedido de compra", "Nenhuma foto geral", "Nenhum documento", "Nenhuma nota emitida ainda", "Sem recado" |
| Lugares onde aparece R$ | cartões do topo (orçado e medido), Comercial (total e executado), Financeiro (orçamento total, executado, medido), cada medição, "Pronto para faturar", contas a receber, nota fiscal, orçamento vinculado, despesas de campo |
| Abas | 5 (Resumo, Comercial, Materiais & Compras, Financeiro, Relatórios & Anexos) e uma coluna lateral de Atividades |
| Cartões empilhados no Resumo | até 12: aviso de chegada, O que falta, Cliente e local, Datas, Descrição, Previsto x executado, Prazo de atendimento, Prazo de execução, Histórico, Etapas com prazo, Conversa, Conversa entre as equipes |

O que o escritório mais quer ver (o que foi feito no atendimento) é o que está mais escondido. O que ele menos precisa no dia a dia (trilha, cartões de número, ajuste manual de status, blocos vazios) ocupa o topo.

## 2. Como ler o inventário

Cada linha tem marcas:

- **D**: usado no dia a dia (estimativa a partir do fluxo; não há medição de uso).
- **R**: repete uma informação que já está em outro lugar da tela.
- **V**: aparece vazio na maioria das OS (ocupa espaço sem informar).
- **X**: exceção ou ferramenta avançada (usada poucas vezes por mês).

A última coluna diz **para onde vai** na direção recomendada (direção A, "Ficha do atendimento", em `proposta.md`). As siglas:

| Sigla | Lugar na direção A |
|---|---|
| CAB | Cabeçalho: número, tipo, cliente e local, e uma frase de situação |
| PROX | Botão da próxima ação (um só) e o "Também falta" ao lado |
| MAIS | Menu "Mais ações" |
| AT | Coluna principal "Atendimento": visitas, equipamentos, fotos, checklist e relato do técnico, sem clique |
| AVISO | Faixa de aviso, só quando pede uma decisão de alguém do escritório |
| FICHA | Cartão lateral "Ficha" (cliente, local, contato, quando, quem, origem, contrato) |
| VAL | Cartão lateral "Valores" (o único lugar com R$; só para quem vê o financeiro) |
| ITENS | Seção recolhida "Itens e valores" |
| MAT | Seção recolhida "Materiais e compras" |
| COB | Seção recolhida "Cobrança" (fatura, medição, nota, contas a receber) |
| DOC | Seção recolhida "Relatório, fotos e anexos" |
| CONV | Gaveta "Conversa e histórico" (botão no cabeçalho com o número de não lidas) |
| CONF | Painel "Conferir": o que o técnico lançou em campo (material, quantidade, preço, adicional), pronto para aprovar ou corrigir. Abre pela próxima ação de quem confere |
| EXEC | Tela de execução da atividade (`/ordens/[id]/atividades/[id]/executar`), que continua para quem lança pelo escritório |

## 3. Inventário completo

### 3.1 Cabeçalho (`components/os/central/cabecalho-os.tsx`)

| Bloco | O que mostra ou faz | Quando aparece | Marcas | Vai para |
|---|---|---|---|---|
| Voltar | Seta para a lista de OS | Sempre | | CAB |
| Número | `chamadoNumero` ou `numero` | Sempre | D | CAB |
| Selo de status | Aberta, Agendada, Em execução, Concluída, Faturada, Cancelada; com ajuste manual mostra o status gravado (ex.: Aguardando peça) | Sempre | D, R | CAB (frase de situação, dita uma vez) |
| Em andamento ao vivo | Ponto pulsante "Em andamento há 1h12" no lugar do selo; atualiza a cada 30 s | Status em execução, sem ajuste manual, atividade correndo sem pausa, chave da empresa ligada | D | CAB (frase de situação) |
| Selo "ajuste manual" | Pílula de atenção | Status ajustado à mão | X, R | CAB (frase: "ajustado à mão") |
| Selo do aceite | "Aguardando confirmação do cliente", "Confirmada pelo cliente", "…com ressalva" | OS concluída com aceite | R | CAB (frase) e PROX |
| Selo de prioridade | Baixa, Normal, Alta, Urgente, Crítico | Sempre, inclusive "Normal" | R (Normal não informa) | CAB, só quando Alta, Urgente ou Crítico |
| Etiqueta do pedido do cliente | "Aguardando pedido" (abre a gaveta do pedido, com o último lembrete), "Pedido recebido — conferir" (abre a conferência), "Pedido nº X", "Liberado sem pedido" | Cliente que exige pedido | X | AVISO quando falta o pedido; FICHA quando já tem |
| Origem | "Chamado do portal", "Chamado do WhatsApp" | OS aberta pelo portal ou WhatsApp | | FICHA (linha "Origem") |
| Conversa do WhatsApp | "Conversa com {nome}" com link para Atendimento | Conversa ligada e permissão de ver | | FICHA (linha "Origem") |
| Orçamento de origem | "Do orçamento O-0123", link se o módulo Orçamentos está ligado | OS gerada de orçamento | | FICHA (linha "Origem") |
| Cliente e local | Nome fantasia · Local — cidade/UF | Sempre | D, R (repete no Resumo) | CAB (uma vez só) |
| Responsável | Responsável da OS ou os das atividades "(resp. das atividades)", até 2 nomes e "+N"; "Sem responsável" | Sempre | R (repete no Resumo) | FICHA |
| Prazo | "Prazo dd/mm" e selo "Faltam 3 dias", "Vence hoje", "Atrasada 8 dias" | Sempre ("Previsão —" sem prazo) | D, R (repete em Datas e Prazo de execução) | CAB (frase, só quando vence hoje ou atrasou) e FICHA |
| Selo do prazo de atendimento do contrato | "Prazo de atendimento vencendo" ou "estourado" | Chamado de contrato com prazo prometido, só quando pede atenção | X | CAB (frase) e FICHA |
| Selo "Atraso justificado" | Motivo e causa | Atraso justificado | X, R | FICHA (linha Prazo) |
| Botão Editar | Abre a gaveta "Editar a OS" (ver 3.10); travado com cadeado e ⓘ quando a OS foi assinada, faturada ou tem nota | Permissão `ordens.editar` e OS não cancelada | D | MAIS (primeiro item) e lápis na FICHA |
| Faturar (OS avulsa) | Botão compacto: confirma "Faturar OS", gera a fatura e abre a nota; já faturada vira link da fatura | Financeiro ligado, OS sem contrato; botão só concluída e `financeiro.medicoes` | D | PROX (quando é a próxima ação) e COB |
| Gerar medição (OS de contrato) | Gera a medição e abre a tela dela | Concluída, há o que cobrar, `financeiro.medicoes` | D | PROX e COB |
| Emitir NFS-e | Vai para Financeiro e abre a emissão | Concluída, há o que cobrar, módulos Financeiro e Fiscal, `financeiro.fiscal` | | COB e MAIS |
| Cancelar / Reabrir (OsInativarBotao) | "Cancelar a OS-x?" com motivo; "Reabrir" volta para Aberta (o modo "Recusar" do mesmo botão é usado na gaveta de solicitações, não nesta tela) | `ordens.excluir` para cancelar, `ordens.editar` para reabrir | X | MAIS (Cancelar, em vermelho, por último); "Reabrir" vira PROX da OS cancelada |

Nota: o botão aparece como "Inativar" nos prints antigos e como "Cancelar" no código atual, que segue `docs/vocabulario.md` (OS se cancela, não se inativa).

### 3.2 Faixa de andamento e números (também no cabeçalho)

| Bloco | O que mostra ou faz | Quando aparece | Marcas | Vai para |
|---|---|---|---|---|
| Trilha de 5 etapas | Aberta → Agendada → Em execução → Concluída → Faturada | Toda OS não cancelada | R | CAB: trilha mínima de 5 traços, sem texto, ao lado da frase |
| Faixa de OS cancelada | "OS cancelada: fora das listas padrão e da agenda. Use Reabrir…" | Cancelada | | CAB (frase) e PROX "Reabrir" |
| Aviso de status divergente | "Status ajustado à mão para X por Y. Pelos fatos, a OS está Z." e "Voltar ao automático" | Ajuste manual diferente do automático | X | AVISO |
| Cartão Atividades | "1 de 4 concluídas"; clique rola até o painel | Sempre | R (repete no painel e no Resumo) | sai; o progresso aparece no título de AT |
| Cartão Equipamentos atendidos | Número, ou "x de y" em campanha; clique rola até o painel | Sempre | R | sai; o progresso aparece em AT |
| Cartão Valor (orçado · medido) | "R$ 0,00 · R$ 0,00"; clique abre Comercial | Sempre, mesmo sem valor | R, V | VAL |
| Cartão Pagamento | Sem cobrança, Previsto, Em aberto, Vencido, Pago, Perda; clique abre Financeiro | Sempre | R, V | VAL |
| Ajuste manual de status | Link "Status automático (X) — ajustar à mão"; abre a escolha (Aberta, Aguardando atendimento, Agendada, Em andamento, Pausada, Aguardando peça, Concluída), "Aplicar", "Voltar ao automático" | `ordens.editar`, OS não cancelada; Concluída só com `ordens.concluir` | X | MAIS ("Ajustar o status à mão") |

### 3.3 Faixas entre o cabeçalho e as abas (`os-detalhe.tsx`)

| Bloco | O que mostra ou faz | Quando aparece | Marcas | Vai para |
|---|---|---|---|---|
| Erro de ação | Mensagem vermelha de falha ao gerar medição | Depois de uma falha | | aviso curto (toast) junto do botão |
| Aceite do cliente: aguardando | "Aguardando confirmação do cliente", texto, último pedido (data, canal), botões "Enviar ao cliente", "Copiar link", "Colher assinatura" (modal com nome, assinatura, avaliação) | OS concluída com aceite pendente; botões com `ordens.editar` | D, R | PROX ("Pedir a confirmação do cliente") quando é o passo da vez; "Copiar link" e "Colher assinatura" no menu do botão |
| Aceite: sem registro | "Sem confirmação do cliente" e "Enviar ao cliente" | OS concluída antes do aceite existir, `ordens.editar` | X | MAIS ("Pedir a confirmação do cliente") |
| Aceite: confirmado | Quem, quando, como (no local ou pelo link, IP), ressalva, avaliação com estrelas, imagem da assinatura; marca o aviso do sino como visto | Aceite confirmado | D | AT (rodapé da visita: "Confirmado por …", com a assinatura) |
| Serviços adicionais pedidos na visita | Título com contagem, "n a avaliar", cada pedido (descrição, atividade, equipamento, quem, quando, fotos), "A avaliar / Cobrar / Não cobrar", modal do preço | Há adicional; botões com `ordens.editar` e quem não é só técnico | D | AT (dentro do equipamento em que foi pedido) e PROX ("Decidir n adicionais") enquanto houver "A avaliar" |
| Pendência de orçamento | "Orçamento a fazer", "…prazo vencido", "Orçamento feito", "Orçamento dispensado", texto do técnico, prazo; "Criar orçamento" (gaveta com as notas da OS ao lado) e "Dispensar" (com motivo); lista dos orçamentos nascidos da OS | Vistoria ou pedido do técnico; ações com `orcamentos.criar` e módulo | | AVISO enquanto aberta; depois, linha em ITENS ("Orçamentos desta OS") |

### 3.4 Aba Resumo (`components/os/central/resumo-os.tsx`)

| Bloco | O que mostra ou faz | Quando aparece | Marcas | Vai para |
|---|---|---|---|---|
| Aviso de chegada sem aviso ao cliente | "Cliente não avisado da chegada do técnico", a causa (sem e-mail, e-mail da empresa não configurado, envio falhou) com o link de correção, "Ciente" | Houve "Cheguei" sem aviso | X | AVISO |
| O que falta | Lista de pendências que levam à aba certa (tabela em 3.11) | Sempre ("Nada pendente nesta OS.") | D, R (repete selos e faixas) | PROX (a primeira) e "Também falta (n)" (as demais) |
| Cliente e local | Cliente e Local com lápis que corrige o cadastro; Contrato; PMOC (link); Obra (link, etapa, "Executado nesta OS" editável); Responsável; Aberta por | Sempre | R | FICHA (com os mesmos lápis e links) |
| Datas | Abertura, Data prevista, Prazo, Início, Conclusão | Sempre | R | FICHA ("Aberta em", "Prazo") e AT (início e fim de cada visita) |
| Descrição e observações | Texto da OS | Sempre | D | AT (bloco "O que foi pedido", no topo, recolhido depois da execução) |
| Previsto x executado | Previstos, vinculados, atendidos, não atendidos (com os nomes), linha do orçamento de origem | Há equipamento ou previsto | D | AT (régua de equipamentos e filtro "Não atendidos") |
| Prazo de atendimento (contrato) | Comparecer até, Resolver até, selos, chegou e concluiu em, rodapé do chamado | Chamado de contrato | X | FICHA (linha "Atendimento") com o detalhe a um clique |
| Prazo de execução | Prazo da OS e de cada atividade com prazo, selos; "Nenhuma atividade com prazo próprio." | Sempre | V, R | FICHA (linha "Prazo"); o prazo da atividade fica no cartão da visita |
| Atraso justificado | "Justificar atraso" (gaveta com motivo, causa, explicação), "Alterar", "Desfazer", aviso de mês fechado | Atraso a justificar e `desempenho.revisar`, ou já justificado | X | MAIS ("Justificar atraso") e FICHA (linha Prazo) |
| Histórico | Resumo agrupado e registro completo, 8 linhas e "Ver todo" | Sempre | R | CONV (aba Histórico) |
| Etapas com prazo | Conjuntos por modelo, linha do tempo, "Avançar etapa", "Cancelar etapas", "Adicionar etapas" | Sempre ("Nenhuma etapa com prazo nesta OS.") | V, X | FICHA (linha "Etapas", só quando há) e MAIS ("Adicionar etapas com prazo") |
| Conversa (com o técnico) | Chat do app, link "Abrir na tela de conversas" | Sempre, na aba Resumo | D | CONV (aba Conversa) |
| Conversa entre as equipes | Chat de todos que tiveram atividade | Configuração da empresa ligada (padrão) | | CONV (aba Entre equipes) |

### 3.5 Painel de Atividades (`components/os/central/painel-atividades.tsx`, `os-atividades.tsx`)

| Bloco | O que mostra ou faz | Quando aparece | Marcas | Vai para |
|---|---|---|---|---|
| Título e resumo | "Atividades · 1 de 4 concluídas" | Sempre | R | AT (título) |
| Nova atividade | Formulário: título, tipo de OS, quem executa (equipes e colaboradores, responsável, veículo, competência), data e hora, prazo, duração, observação, "Continuação de…" com recado e pendentes; "Atender de novo (refazer)" em conflito | `ordens.editar`, até 20 atividades | D | PROX "Agendar" na OS sem visita; depois "Nova visita" no título de AT |
| Lista vazia | "Esta OS ainda não tem quem execute." | Sem atividade | | AT (vira o bloco "Agendar", com sugestão de dia e de quem executa) |
| Linha do tempo das atividades | Lista com recados | 2 ou mais atividades | X | AT (as visitas já ficam em ordem; o recado aparece entre uma e outra) |
| Cartão da atividade | Título, tipo, estado (Agendada, Em deslocamento, Em andamento, Pausada com motivo e tempo, Concluída, Cancelada), tempo de execução e pausas, "Visita N de M", prazo, "Formulário respondido", equipes, pessoas (ausente riscado), veículo, data, duração, especialidades, observação curta | Sempre | D | AT (cabeçalho de cada visita) |
| Cartão aberto | Observação inteira (é o relato do técnico, sem rótulo), Quem estava (horas de cada um, "Corrigir"), resumo do formulário, recado para a próxima equipe ("Escrever", "Corrigir"), status da atividade (seleção), "Editar atividade", "Excluir atividade", "Executar" | 1 clique | D | AT, aberto por padrão: relato com o nome do técnico, quem estava, formulário, recado; editar, excluir e mudar status no menu "⋯" da visita |
| Equipamentos da atividade | Situação (Não iniciado, Completo, Falta N, Não atendido), checklist r/n, "N fotos" (sem miniatura), TAG, obra, garantia, "Falta: …"; "Adicionar" (seletor, cadastro rápido, refazer); "Tirar da atividade" (com mover registros ou remover com registros); "Removidos com os registros" e "Recuperar"; lápis do cadastro | 1 clique, módulo Equipamentos | D | AT (cada equipamento com fotos, checklist e relato visíveis); "Adicionar equipamento" no menu da visita; remover e recuperar no menu do equipamento |
| Concluir sem equipamento | Modal com motivo | Recusa por falta de equipamento, `ordens.concluir` | X | menu da visita |
| Plano de visitas (campanha) | Convite "Planejar visitas"; progresso; "Incluir dia", "Replanejar", "Mover de dia", "Tirar o dia", mover equipamentos entre visitas; aviso de sobras | OS com muitos equipamentos numa atividade; ações com `ordens.editar` | X | AT (régua das visitas na OS grande) e MAIS ("Planejar visitas", "Replanejar") |

### 3.6 Tela "Executar" (fora do painel)

Campos por equipamento: checklist (OK, Atenção, N.A., medição com faixa esperada, texto, áudio, observação, fotos por item com Antes e Depois), fotos do equipamento, observação do equipamento (o texto do técnico), formulário (inclusive "assinatura", que hoje é só o nome), "Marcar como atendido", "Concluir atividade", "Ler QR Code", "Escolher da lista". É onde o escritório **lança** pelo técnico; para **ver** o que foi feito, o conteúdo passa para AT. A tela continua (EXEC) e ganha o link "Lançar pelo escritório" no menu da visita.

### 3.7 Aba Comercial

| Bloco | O que mostra ou faz | Quando aparece | Marcas | Vai para |
|---|---|---|---|---|
| Orçamentos do comercial | Contagem, "Vincular existente" (painel com a lista do cliente), "Criar orçamento" (gaveta com o construtor), lista com código, status, nome, datas, R$, "Remover da OS" | Sempre ("Nenhum orçamento vinculado a esta OS.") | V | ITENS (linha "Orçamentos", só quando há); "Vincular orçamento" e "Criar orçamento" em MAIS |
| Itens da OS | Total (serviços e peças), Executado; linhas com quantidade, unitário, total, etiquetas (do orçamento, material de campo, valor manual, peça de serviço), "Marcar executado" e "Desmarcar", lápis de edição (motivo da alteração de preço), "Materiais deste item", excluir, cadeado com o motivo da trava | Sempre ("Nenhum item na OS.") | D, R (totais repetem o Financeiro) | ITENS (tabela única de itens) e VAL (os totais) |
| Novo item | "Serviço do catálogo", "Produto do catálogo", "Linha livre" | `ordens.editar`, OS não travada | D | ITENS ("Adicionar item"); com a OS sem itens, ação discreta em VAL |
| Material de campo a conferir | Linhas com quantidade e preço, "Remover da cobrança", "Confirmar" | Há material de campo a conferir | | CONF (junto com a quantidade, no mesmo painel); depois, a linha fica em ITENS |
| Materiais do contrato | Texto da regra (junto na fatura, à parte, incluso); "Faturar materiais" | OS de contrato com regra | X | COB |

### 3.8 Aba Materiais & Compras

| Bloco | O que mostra ou faz | Quando aparece | Marcas | Vai para |
|---|---|---|---|---|
| Conferência de materiais | "Materiais a conferir", destaques (Não usei material, Fora do previsto, Estoque negativo), "Aprovar conferência"; ou "Materiais conferidos por…" | OS na fila de conferência | | CONF (painel "Conferir", aberto pela próxima ação de quem confere); depois, "conferido por…" em MAT |
| Material da OS (separação) | Situação (a separar, parcial, separado, consumo a informar, sobra a devolver, contas prestadas), "Separar material", "Ver separação", "Devolver material", "Informar consumo", "Desfazer", produtos fora da separação; vazio "Esta OS não tem material nos itens: nada a separar." | Sempre | V | MAT (some quando não há material; separação e consumo pendentes entram no "Também falta") |
| Materiais usados em campo | O que o técnico lançou, por quem, quando, veículo; "Corrigir", "Estornar" | Há lançamento | D | AT (resumo "Material usado" no equipamento) e MAT (corrigir e estornar) |
| Compras | "Solicitar compra de material", lista de pedidos; vazio "Nenhum pedido de compra para este registro." | Sempre | V | MAT (só quando há pedido) e MAIS ("Solicitar compra") |

### 3.9 Aba Financeiro e aba Relatórios & Anexos

| Bloco | O que mostra ou faz | Quando aparece | Marcas | Vai para |
|---|---|---|---|---|
| 3 cartões | Orçamento total, Executado, Medido ou Faturado | Sempre | R | VAL |
| Aviso da OS de contrato | "a mensalidade sai pelo contrato…" | OS de contrato | | ⓘ em VAL |
| Nada a cobrar | Texto e "Ver os itens" | Contrato sem nada a cobrar | | VAL ("Coberto pelo contrato") |
| Medições e faturas | Cartões com rótulo, status, R$; vazio "Esta OS ainda não foi faturada." | Sempre | V, R | COB (só quando há) |
| Contas a receber | Conta ou parcela, valor, situação, recebido e falta, "Abrir" | Há conta | | COB e VAL (situação) |
| Notas fiscais | "Emitir NFS-e" (modal de emissão), notas com número, verificação, PDF e XML, rejeição; textos de quando a nota sai | `financeiro.fiscal` ou `financeiro.medicoes` | | COB |
| Faturar (forma completa) | "Pronto para faturar · R$", à vista ou parcelado, "Faturar parcial" (percentual ou valor), histórico das faturas; "Conclua a OS para faturar."; "Nada a faturar ainda…" | OS avulsa | D | PROX ("Faturar R$ …", com a escolha à vista ou parcelado no próprio botão) e COB (faturar parcial, histórico) |
| Gerar medição (forma completa) | "Gerar medição (itens executados + adicionais)" | OS de contrato | D, R | PROX e COB |
| Despesas de campo | Custo aprovado, cada despesa com situação | Há despesa e `financeiro.visualizar` | | COB |
| Relatório (resumo) | Cartões Atividades, Técnicos, Fotos, Equipamentos atendidos; período | Sempre | R | sai (já está em AT) |
| Versão interna e versão do cliente | Abrir o relatório da OS; link público depois de concluída | Sempre | D | DOC e MAIS ("Ver relatório") |
| Gerar Medição (de novo) | Terceiro lugar com esse botão, outro endpoint | Financeiro e `financeiro.medicoes` | R | sai (fica um lugar só: PROX e COB) |
| Relatório por atividade | "Ver relatório", "Copiar link", "Novo link", "Cancelar link", "Conteúdo do relatório" (quem acompanhou, situação de cada equipamento, produto aplicado, conclusão, próximo passo), "Conferir e enviar" (prévia, texto do técnico com "Corrigir" e "Ver original", quem recebe, e-mail e WhatsApp), envios com "Aberto em" e "Reenviar" | Por atividade | D | AT (rodapé da visita: "Relatório: enviado por e-mail em…, aberto em…", "Conferir e enviar") e DOC |
| Fotos & anexos | Por equipamento e "Geral da OS", origem, legenda editável, "No relatório", excluir, "Adicionar foto", "Adicionar anexo", lightbox; vazios por seção | Sempre | V | AT (fotos no equipamento) e DOC (fotos gerais, anexos, legendas, "No relatório") |

### 3.10 Gavetas e modais

Todos continuam, no mesmo componente, abertos de um lugar novo:

- **Editar a OS** (equipamentos previstos, responsável, dia e hora, prazo para finalizar, observações, prioridade, descrição; leitura com motivo quando travada): MAIS e lápis da FICHA.
- **Justificar atraso**, **Cancelar a OS**, **Reabrir**, **Ajustar status**: MAIS.
- **Aceite do cliente** (assinatura e avaliação): menu do botão de confirmação.
- **Preço do serviço adicional**: AT, no pedido.
- **Novo orçamento** (com as notas da OS ao lado), **Dispensar orçamento**: AVISO da pendência de orçamento e MAIS.
- **Conferir e enviar relatório**, **Conteúdo do relatório**: rodapé da visita.
- **Planejar, replanejar, incluir dia, mover, tirar o dia**: régua das visitas.
- **Corrigir material**, **Estornar**, **Informar consumo**, **Faturar parcial**, **Emitir NFS-e**: MAT e COB.
- **Pedido do cliente** (conferir, registrar, liberar): AVISO e FICHA.

### 3.11 "O que falta" hoje (`lib/os/central.ts`)

Todas viram a **próxima ação** (a primeira da lista, pela ordem de prioridade) ou entram em "Também falta":

| Pendência | Texto atual | Na proposta |
|---|---|---|
| Sem atividade | "Criar a primeira atividade (quem executa e quando)" | PROX "Agendar" |
| Sem quem execute | "N atividades sem quem execute" | PROX "Definir quem executa" |
| Sem data | "Agendar N atividades sem data" | PROX "Agendar" |
| Atividade fora do prazo | "N atividades fora do prazo" | frase de situação e "Também falta" |
| Prazo da OS vencido | "Prazo da OS vencido (…)" | frase de situação ("Atrasada 2 dias") |
| Etapa com prazo atrasada | "N etapas com prazo atrasadas" | "Também falta" |
| Adicional a decidir | "Decidir a cobrança de N serviços adicionais" | PROX "Decidir n adicionais" |
| Orçamento enviado | "N orçamentos aguardando aprovação do cliente" | "Também falta" |
| Consumo de material | "Informar o consumo de N materiais…" | "Também falta" (PROX quando trava a conclusão) |
| Devolução de material | "Devolver a sobra de N materiais…" | "Também falta" (PROX quando trava o faturamento) |
| Sem serviço para comissão | "Sem serviço lançado, esta OS não gera comissão…" | "Também falta" |
| Faturar | "Gerar a medição…", "Marcar os itens executados…", "Faturar a OS" | PROX "Faturar R$ …" ou "Gerar medição" |
| Aceite | "Aguardando a confirmação do cliente" | PROX "Pedir a confirmação do cliente" quando o envio ainda não foi feito; depois, frase de situação |
| Cobrança vencida | "Cobrança vencida — acompanhar o recebimento" | PROX "Cobrar o cliente" |

## 4. O que muda com o status da OS

| Situação | O que aparece hoje além do básico | O que o escritório quer saber |
|---|---|---|
| Aberta, sem agenda | Trilha em "Aberta", cartões zerados ("Nenhuma", "0", "R$ 0,00 · R$ 0,00", "Sem cobrança"), "O que falta: Criar a primeira atividade", painel vazio, Resumo com 10 cartões quase vazios | Quem vai e quando |
| Agendada | Selo, trilha, painel com a atividade agendada, avisos de prazo | Se está tudo certo para a visita |
| Em execução | Selo ao vivo, cartões, adicionais pedidos (faixa), painel com "Em andamento", pausas | O que o técnico já fez e se ele precisa de algo |
| Concluída, aguardando o cliente | Selo "Concluída" e "Aguardando confirmação do cliente", faixa do aceite com 3 botões, "Faturar" ou "Gerar medição" e "Emitir NFS-e" no cabeçalho, "O que falta" com 2 linhas que repetem a faixa | O que foi feito, se o cliente confirmou, quanto faturar |
| Concluída e confirmada | Faixa verde do aceite com assinatura e avaliação | Faturar |
| Faturada | Trilha completa, Pagamento (Em aberto, Vencido, Pago) | Se o cliente pagou |
| Cancelada | Faixa vermelha, sem trilha, "Reabrir" | Por que foi cancelada; reabrir |
| Status ajustado à mão | Selo "ajuste manual", aviso divergente, linha de ajuste | Por que, e voltar ao automático |
| OS de contrato | Contrato, PMOC, prazo de atendimento, materiais do contrato, "Gerar medição", "Nada a cobrar" | Andamento por bloco e por equipamento |
| OS em campanha (muitos equipamentos) | Plano de visitas, progresso somado | Quantos faltam, onde, quando |

## 5. Problemas encontrados no caminho

Achados que não são de desenho e ficam registrados aqui para a sessão que cuida da OS. Esta sessão não mexe no código.

1. **"Gerar medição" em três lugares com regras diferentes.** O cabeçalho exige OS concluída e a permissão `financeiro.medicoes`. A aba Financeiro mostra o botão sem conferir nem o status nem a permissão (`components/os/os-financeiro.tsx`, ação final). A aba Relatórios tem "Gerar Medição", que chama outro endpoint (`/gerar-medicao-completa`) e também não confere contrato nem status (`components/os/os-relatorios.tsx:137`). O servidor recusa o que não pode, mas a pessoa vê o botão.
2. **"Executar" sem conferência de permissão** no cartão da atividade (`components/os/os-atividades.tsx`). Quem só visualiza vê o link.
3. **O relato do técnico não diz que é dele.** A observação da atividade é o texto que o técnico grava (`lib/relatorio-os/texto-atividade.ts`), mas a tela mostra o texto sem rótulo.
4. **Colher a assinatura** aceita quem tem `ordens.concluir` no servidor (`lib/os/aceite.ts:159`), mas a tela só oferece para `ordens.editar`.
5. **A "assinatura" do formulário** é só o nome digitado; a imagem da assinatura existe só no aceite.

## 6. Conferir e faturar: quem faz o quê, o que já existe e o que falta

Contexto do Edione (08/12): na Termofrio, três papéis usam a OS.

| Papel | O que faz | Onde |
|---|---|---|
| Encarregado (supervisor) | Cuida da agenda, vê os chamados, abre e organiza as OS e fecha a parte técnica | Escritório, tela da OS |
| Técnicos | Executam (corretiva, troca de peça) e lançam em campo: relato, checklist, fotos, material, adicional | App do técnico |
| Auxiliar administrativo | Confere os materiais e as peças usados e a parte financeira da OS, para cobrar o cliente. **Hoje lança tudo à mão** | Escritório, tela da OS |

A pergunta do Edione: o auxiliar deveria ser avisado quando a OS é concluída? A resposta está na proposta (seção 3.9). Aqui fica o levantamento do que o Frivo já tem.

### 6.1 O que já existe e está ligado de verdade

| Peça | O que faz | Quem vê ou faz | Onde |
|---|---|---|---|
| Fila "Materiais a conferir" (A17) | Lista as OS concluídas **com destaque**: "Não usei material" num tipo que usa, lançado fora do previsto além da tolerância, estoque negativo. Aprovação em lote | Permissão `ordens.conferirMateriais` | `/ordens/conferir-materiais`, menu "Conferir materiais" (`components/layout/sidebar.tsx`), regras em `lib/materiais/regras.ts`, servidor em `lib/materiais/conferencia-server.ts` |
| Bloco "Conferência de materiais" na aba Materiais | Os destaques da OS e "Aprovar conferência"; depois, "Materiais conferidos por…" | Ver: `ordens.visualizar`. Aprovar: `ordens.conferirMateriais` | `components/os/conferencia-materiais-os.tsx` |
| Ligar e desligar a fila | Liga ou desliga a conferência e define a tolerância (%) | Configurações | `components/forms/configuracoes-client.tsx`; padrão: ligada |
| Contagem em Pendências e no sino | "Materiais a conferir" (área Operação) | Quem tem `ordens.conferirMateriais` | `lib/alertas/pendencias.ts`, `lib/alertas/sino.ts` |
| Filtro na lista de OS | Chip "Materiais a conferir" (`/ordens?conferencia=materiais`) | Quem vê a lista | `components/ordens/ordens-lista-client.tsx` |
| Material de campo a conferir (PJ4.2) | O material que o técnico lançou só entra na cobrança depois de confirmado: "Confirmar" ou "Remover da cobrança", com quantidade e preço | Pendência e sino: `ordens.editar` | Aba Comercial (`components/os/material-campo-conferir.tsx`), regra em `lib/contratos/materiais-campo.ts`, pendência "Material de campo a conferir" (área Financeiro) |
| "O que falta: Faturar" | "Faturar a OS", "Gerar a medição…" ou "Marcar os itens executados…" | Quem abre a OS | `lib/os/central.ts` |
| Portão da prestação de contas (E4.3) | Com "Exigir prestação de contas de material" ligado, só fatura com o material separado 100% prestado contas | Configurações | `app/api/ordens/[id]/faturar/route.ts` |
| Aviso de aceite | Notificação no celular quando o cliente confirma (`ACEITE`) | Quem escolheu receber | `lib/push/tipos.ts` |

O que isso quer dizer: **o Frivo já tem o começo do "A conferir"**. O técnico lança em campo, o escritório confere e aprova, e há contagem em Pendências e no sino. O auxiliar não precisaria redigitar nada que o técnico já lançou.

### 6.2 O que falta ou não conversa entre si

1. **Duas conferências separadas, com permissões e abas diferentes.** A quantidade (A17) fica na aba Materiais e pede `ordens.conferirMateriais`. O preço (PJ4.2) fica na aba Comercial, e a pendência e o sino usam `ordens.editar`. Quem confere uma OS precisa passar por duas abas e por duas filas, com nomes parecidos ("Materiais a conferir" e "Material de campo a conferir").
2. **A fila A17 só pega OS com destaque.** Uma OS concluída com material dentro do previsto não entra na fila. Para o auxiliar que confere **toda** OS antes de cobrar, isso não basta: falta "todas as concluídas ainda não conferidas".
3. **Não há fila "A faturar".** Pendências e sino não contam as OS conferidas que esperam faturamento. A lista de OS filtra por etapa (Concluída), mas não por "conferida e não faturada". O auxiliar descobre o que faturar abrindo OS uma a uma.
4. **Faturar não espera a conferência.** O botão "Faturar" só respeita o portão da prestação de contas (E4.3). Uma OS com material ainda não conferido pode ser faturada.
5. **Os perfis prontos não batem com os papéis.** O perfil Supervisor tem `ordens.conferirMateriais`, então hoje a fila cai no encarregado. O perfil Financeiro (o mais perto do auxiliar administrativo) só tem `ordens.visualizar`: não aprova conferência, não corrige material e não decide adicional. O perfil Auxiliar é o ajudante de campo, não o auxiliar do escritório (`lib/permissoes.ts`).
6. **A tela da OS não olha para quem está vendo.** O "O que falta" é igual para todos. O encarregado vê "Faturar a OS" como pendência dele, e o auxiliar vê pendências de agenda que não são dele.
7. **"A conferir" não é uma etapa visível.** A trilha vai de Concluída direto a Faturada. A conferência aparece só como um bloco dentro da aba Materiais.
8. **Não há aviso de OS concluída para o escritório.** Os avisos no celular cobrem OS nova, reagendada, cancelada, comentário, aceite e outros, mas não a conclusão. Isso está certo: o pedido do Edione é atendido pela fila com contagem, não por um aviso a cada OS (proposta, seção 3.9).

## 7. Conclusão

A tela tem funções demais **à vista ao mesmo tempo**, e não funções demais. Quase tudo é útil em algum momento; o problema é que tudo disputa o mesmo espaço em todos os momentos. O redesenho não precisa tirar nenhuma função. Precisa:

1. dizer a situação uma vez, numa frase;
2. mostrar uma ação por vez, a de quem está olhando (o encarregado opera, o auxiliar confere e fatura);
3. trazer o atendimento (equipamentos, fotos, checklist, relato) para a frente;
4. esconder o que está vazio e o que é exceção, sem apagar;
5. juntar as duas conferências que já existem numa etapa só, "A conferir", com fila e contagem, antes de "A faturar" (seção 6).

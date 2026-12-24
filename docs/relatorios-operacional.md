# Relatórios do Operacional

Item **Relatórios** no menu do Operacional (`/relatorios`), com as abas do Field, na mesma ordem. Um PR por grupo de abas.

| Aba | Situação |
| --- | --- |
| Atividades, Avaliações, Colaboradores | PR 1 |
| Formulários, Pontuação de formulários, Mapa de calor | PR 2 |
| Orçamentos, Ordens de serviço, Prazos | PR 3 |
| Veículos, Despesas, Climatização | PR 4 |

## Regras de todas as abas

- O período abre em **Últimos 7 dias**. Os filtros (Cliente, Colaborador, Tipo de OS) ficam no endereço e valem para todas as abas.
- **Todo número abre a lista que o formou**: o mesmo endereço, com `lista=` e o recorte (`em`, `nota`, `colab`, `tipo`). O número e a lista saem do mesmo filtro (`whereAtividadesRelatorio` e `avaliadasDaTela`, em `lib/relatorios-operacional/servidor.ts`). O teste `relatorios-operacional-pg` compara um a um.
- Permissão: Relatórios › Visualizar abre; Relatórios › Exportar libera PDF e Excel; OS › Visualizar libera o link da OS.
- O técnico vê só o que é dele, mesmo com outro colaborador no endereço. "Ver só os próprios" vale nas OS.
- Solicitação do portal ainda não aceita não conta.

## Que data vale em cada cartão

| Cartão | Conta | Data |
| --- | --- | --- |
| Pendentes | sem colaborador definido | todo o período, como no Field |
| Agendadas | com colaborador, não iniciadas | dia do agendamento |
| Em deslocamento | "A caminho" de hoje, sem "Cheguei" | dia do agendamento |
| Em andamento, Pausadas, Impedidas | iniciadas e não concluídas; a pausa aberta decide qual | dia do início |
| Concluídas | concluídas, de OS não cancelada | dia da conclusão |
| Canceladas | canceladas ou de OS cancelada | dia do agendamento |

Cada atividade está em um cartão só, pela regra da Linha do tempo (`situacaoDaAtividade`). A soma dos cartões, menos Pendentes, é o total da Distribuição por tipo de OS.

## Formulários e Pontuação

- **Formulário respondido** é um cartão da aba Formulários da OS com ao menos uma resposta: o formulário de um equipamento, o da atividade ou o checklist do equipamento.
- **Data:** o dia da última resposta. O formulário da atividade não guarda data nem autor: valem o dia e o responsável da atividade.
- **Colaborador:** quem deu a última resposta. O checklist guarda o login; ele se liga ao colaborador pelo e-mail, como no app. Sem colaborador, vale o responsável da atividade.
- A atividade cancelada não conta. A pergunta que saiu do formulário continua, marcada "versão anterior", se tiver resposta.
- **Pontuação:** só os formulários marcados "Formulário avaliado", com ao menos uma pergunta com pontos respondida. Os pontos são os da OS (`somaDosPontos`). A nota é a soma dos pontos sobre o máximo das perguntas respondidas: a pergunta escondida por uma condição não derruba a nota.
- O Excel leva as respostas, com uma coluna por pergunta. O PDF leva o resumo.

## Mapa de calor

- São as mesmas atividades da Distribuição por tipo de OS. As do mapa e as sem endereço somam o total do período.
- Locais próximos viram um número só. O clique abre os locais que o somam, cada um com a lista dele, e o Aproximar.
- O endereço é a posição do local da OS. Local sem posição entra em "sem endereço no mapa", com a lista para completar o cadastro.

## Orçamentos

- Só para quem tem Orçamentos › Visualizar, com o módulo ligado. Sem isso, a aba não aparece e o endereço, a lista e o Exportar são recusados.
- **Aprovado** é o aprovado e o convertido em OS ou contrato. O dia é o da aprovação ou o da recusa; o antigo, sem essa data, fica no dia em que foi criado.
- Os valores são os gravados no orçamento (`lib/orcamentos/calculo`). Total = serviços + produtos + despesas.
- O orçamento não tem colaborador nem tipo de OS: a aba filtra por Cliente e Vendedor. O técnico e "Ver só os próprios" veem os orçamentos de que a pessoa é vendedora.

## Ordens de serviço

- **Abertas:** o dia da abertura do chamado; sem chamado, o da criação da OS. **Concluídas:** o dia da conclusão.
- **Atrasadas:** as de agora, de todo o período, pela regra da lista de OS e do sino (`lib/os/prazo-execucao`).
- **Tipo:** o da OS ou, sem ele, o das atividades. Com atividades de tipos diferentes, a OS entra em "Mais de um tipo". A distribuição soma as abertas.

## Prazos

- É o Cumprimento de prazos, com a mesma regra (`lib/prazos/cumprimento`). O endereço antigo (`/ordens/cumprimento`) abre esta aba, no mês, com os filtros que tinha. O PDF do cliente continua.
- Prazo de resposta é o de comparecer; Prazo de solução, o de resolver. O Prazo de execução é da casa.
- **Em risco** usa a mesma antecedência dos avisos de prazo. As cinco situações, a causa do cliente e o sem registro somam as OS com aquele prazo.
- **Motivos de violação:** os prazos violados, pela justificativa da OS. O que ainda não tem justificativa aparece como tal.

## Veículos

- Só para quem tem Veículos › Visualizar, com o módulo ligado.
- **Uso** é um dia de um veículo: atividade iniciada com ele, "A caminho", "Cheguei" ou o checklist diário. Cada dia conta uma vez.
- **Em uso, Sem uso e Em manutenção** somam o total. O veículo inativo só entra se foi usado no período.
- **Tempo percorrido:** do "A caminho" ao "Cheguei" do mesmo dia. Dois deslocamentos ao mesmo tempo no mesmo veículo contam uma vez.
- **Quilômetros rodados:** pela quilometragem do checklist diário do veículo (`lib/veiculos/hodometro`), da última leitura antes do período até a última dentro dele. Com uma leitura só, ou com a última menor que a primeira, aparece o traço. O checklist inativado não conta.

## Despesas

- Só para quem tem Financeiro › Visualizar, como a tela Despesas de campo.
- **Total do período** = reembolsado + pendente de reembolso + pago pela empresa, pelo dia da despesa. A recusada fica fora. A que espera aprovação entra em pendente.
- **Reembolsado** pede a conta do reembolso paga (`lib/tecnico/despesas`).
- **Total em orçamentos:** as despesas dos orçamentos aprovados no período. Pede acesso aos orçamentos, não entra no total e some com o filtro de Colaborador ou Tipo de despesa, que o orçamento não tem.

## Climatização

- **PMOC do mês:** os planos ativos e publicados, com a regra do documento do PMOC (`lib/pmoc-cumprimento`). Período de até 31 dias mostra o mês em que ele termina; maior, os meses que ele toca. Pede PMOC › Visualizar.
- **Equipamentos com mais retorno:** a regra do Desempenho (`lib/desempenho/retornos-server`), com os dias de retorno e os tipos de OS da empresa. Mostra os dez primeiros; a lista tem todos.
- **Retornos em garantia por técnico:** a OS de garantia conta para quem fez o serviço original. Com dois técnicos, conta para os dois, e a soma dos percentuais passa de 100%.

## Tempo em empresa grande

Base local com 60 mil OS, 90 mil atividades e 24 mil avaliações em 24 meses, com o índice `2027-07-07_relatorios_operacional_indice.sql`. Leitura do servidor, sem a rede:

| Aba | 7 dias | 30 dias | 12 meses | Todo o período |
| --- | --- | --- | --- | --- |
| Atividades | 0,03 s | 0,09 s | 0,9 s | 2,2 s |
| Avaliações | 0,01 s | 0,06 s | 0,8 s | 1,9 s |
| Colaboradores | 0,03 s | 0,19 s | 2,6 s | 5,9 s |

As três do PR 2, com mais 302 mil respostas de formulário, 434 mil de checklist e 3 mil locais, e os índices `2027-07-08_relatorios_formularios_indices.sql`. Página inteira, no servidor de produção local:

| Aba | 7 dias | 30 dias | 12 meses | Todo o período |
| --- | --- | --- | --- | --- |
| Formulários | 0,15 s | 0,33 s | 2,5 s | 4,7 s |
| Pontuação de formulários | 0,15 s | 0,37 s | 2,0 s | 3,7 s |
| Mapa de calor | 0,24 s | 0,38 s | 1,5 s | 1,2 s |

As três do PR 3, com mais 30 mil orçamentos e 30 mil OS com prazo. Não precisou de índice novo:

| Aba | 7 dias | 30 dias | 12 meses | Todo o período |
| --- | --- | --- | --- | --- |
| Orçamentos | 0,12 s | 0,11 s | 0,3 s | 0,6 s |
| Ordens de serviço | 0,17 s | 0,19 s | 0,9 s | 1,5 s |
| Prazos | 0,21 s | 0,26 s | 1,9 s | 3,9 s |

As três do PR 4, com 43 veículos, 172 mil avisos de deslocamento, 24 mil checklists diários, 45 mil despesas, 40 mil manutenções do PMOC e 2,4 mil OS de garantia. Não precisou de índice novo:

| Aba | 7 dias | 30 dias | 12 meses | Todo o período |
| --- | --- | --- | --- | --- |
| Veículos | 0,14 s | 0,15 s | 0,5 s | 0,9 s |
| Despesas | 0,10 s | 0,09 s | 0,2 s | 0,3 s |
| Climatização | 0,20 s | 0,17 s | 1,4 s | 2,9 s |

## Sem segundo cálculo

- **Tempo:** `horasSemDobra`, a mesma conta do Desempenho. Desconta a pausa, começa no início da atividade (o deslocamento fica fora) e não conta em dobro duas OS ao mesmo tempo. Numa lista de atividades, o tempo da linha é o da ficha da OS.
- **Quem conta:** o responsável e a equipe; quando a OS diz quem estava, só quem estava.
- **Avaliação:** a nota do aceite da OS (`osAvaliadas`), pelo dia da confirmação.

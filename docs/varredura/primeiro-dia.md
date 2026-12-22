# O primeiro dia de uma empresa nova

Jornada feita no navegador, em 1440 (escritório) e 390 (escritório e app), com uma empresa recém-criada e sem nenhum cadastro: dados da empresa e logo, usuário, colaborador, cliente, local, equipamento, serviço, OS, atendimento no app, orçamento, receita, despesa e conta financeira. Base local, dados fictícios. As telas de Clientes e de Fornecedores ficaram como estavam (outra sessão).

Prints: `prints/primeiro-dia/` (antes à esquerda, depois à direita).

## Cliques

Contados com a tela já aberta, até o registro gravado.

| Tarefa | Antes | Depois |
|---|---|---|
| Receita com cliente novo | não dava: sair, cadastrar o cliente e recomeçar | 5 cliques |
| Despesa com conta financeira nova | não dava: sair, cadastrar a conta e recomeçar | 9 cliques |
| Conta financeira nova | data de início em branco | data de hoje já preenchida (1 campo a menos) |
| Equipamento na OS de cliente sem local | fechar a gaveta, cadastrar o local, reabrir | 5 cliques, sem fechar a gaveta |
| Agendar uma OS aberta sem data | 3 a 4 cliques | 2 cliques e a data |
| Agendar para hoje ao abrir a OS | digitar a data | 1 clique |
| Colaborador novo até a tela do convite | salvar, achar na lista, abrir, trocar de aba | 2 cliques |
| Cadastrar o primeiro registro numa lista vazia | achar o botão no topo | botão no meio da tela |

Sem mudança, porque já estavam curtos: dados da empresa e logo (6 cliques), orçamento com serviço novo (cerca de 7), primeiro acesso no app (7 a 8 toques) e atendimento no app (11 toques).

## Achados e correções

### 1. Nova receita sem cliente: beco sem saída
- Reproduzir: conta vazia, Contas a receber › Nova receita, pesquisar um nome. A lista dizia "Nenhum cliente encontrado." e mais nada.
- Causa: `cliente-combobox` só escolhia quem já existia.
- Correção: "Novo cliente" no fim da lista. O nome pesquisado (ou o CPF/CNPJ) já vai no cadastro, e o cliente criado fica escolhido. Vale em todas as telas que usam o campo; na régua de cobrança fica só a escolha. Respeita a permissão de criar cliente.
- Prints: `receita-cliente`.

### 2. Conta financeira na receita, na despesa e na baixa: beco sem saída
- Reproduzir: conta vazia, Nova despesa › Conta de pagamento. "Nenhum resultado.".
- Causa: a conta tem editor próprio e o seletor não o abria.
- Correção: "Nova conta financeira" abre o editor de sempre por cima do lançamento e a conta criada fica escolhida. A data de início da conta nova vem com hoje e pode ser trocada.
- Prints: `conta-financeira`.

### 3. Celular: fechar um cadastro rápido perguntava se era para sair do formulário
- Reproduzir (390): Nova OS, escrever a descrição, abrir o cadastro de cliente e fechar. Aparecia "Sair sem salvar?"; aceitar jogava fora o que foi digitado.
- Causa: o navegador chama os ouvintes do voltar na ordem em que foram registrados. O do formulário vinha antes do da pilha de janelas.
- Correção: a pilha se registra ao carregar (`components/ui/camadas.ts`). Vale para todo formulário aberto no celular.
- Prints: `aviso-ao-fechar-cadastro`.

### 4. Nova OS: equipamento de cliente sem local
- Reproduzir: Nova OS, cliente sem local, Vincular equipamento. A gaveta mandava fechar e cadastrar o local em outro campo.
- Correção: "Cadastrar local" na própria gaveta, que segue direto para o equipamento.
- Prints: `os-equipamento-sem-local`.

### 5. OS sem data: some da lista e do app, sem aviso
- Reproduzir: abrir a OS sem data. A lista do mês dizia "Nenhuma OS encontrada" e o app do colaborador, "Nada agendado hoje".
- Correção: a Nova OS avisa que sem data ela não aparece no app e oferece "Agendar para hoje". A lista vazia oferece "Ver N OS sem agendamento".
- Prints: `nova-os`, `os-sem-agendamento-depois`.

### 6. "Agendar visita" não abria nada
- Reproduzir: OS com colaborador e sem data, botão Agendar visita. A tela só rolava até o painel.
- Correção: abre a atividade sem data, com o campo do agendamento. Sem atividade nenhuma, segue até o painel.
- Prints: `agendar-visita`.

### 7. Listas vazias sem o primeiro passo
- Correção: botão de cadastrar no meio da tela em Equipamentos, Veículos, Orçamentos, Contratos, Atividades, Contas a pagar, Contas a receber, Contas financeiras, Faturas e nos cadastros de Configurações. Só para quem pode criar. Em Equipamentos e Veículos, sem filtro, o texto diz "cadastrado", não "encontrado".
- Prints: `vazio-*`.

### 8. Usuário novo nascia sem acesso
- Reproduzir: Usuários › Novo, nome e e-mail, Criar. O perfil vinha "Sem perfil (sem acesso)" e a pessoa era convidada para um sistema em branco.
- Correção: o perfil é obrigatório ao criar. Na edição, tirar o perfil continua possível.
- Prints: `novo-usuario`.

### 9. Colaborador novo: o convite do app ficava para depois
- Correção: na aba Acesso ao app, "Cadastrar e liberar o acesso" grava e abre a ficha já no convite.
- Prints: `colaborador-acesso`.

### 10. Implantação só servia a quem tem planilha
- Correção: ao lado de Importar, o cadastro pela tela. Entraram três etapas opcionais (Serviços, Contas financeiras e Primeira OS), que não contam no progresso: quem já concluiu continua em 100%. Os Colaboradores mostram quantos têm acesso ao app. "1 usuário com acesso", no singular.
- Prints: `implantacao`.

## Testes

`tests/unit/primeiro-dia-ui.test.ts` (novo), mais `implantacao-3`, `implantacao-3-pg`, `nova-os-ajustes` e `os-ficha-regras` ajustados ao comportamento novo.

## Para decidir

- O cadastro rápido de cliente exige CPF ou CNPJ. No primeiro dia é comum ter só nome e telefone; aceitar sem documento é decisão de produto.
- A câmera obrigatória no app trava o atendimento se a pessoa negar a permissão do aparelho.
- O Primeiro acesso do app mostra o celular sem máscara.
- O app e o escritório alternam "técnico" e "colaborador" (assunto da sessão de palavras).

## Não coberto

- Busca de CEP e de CNPJ com resposta real: a rede do ambiente não alcança esses serviços.
- Envio real do convite por e-mail e WhatsApp.
- No app, a jornada foi até a tela de concluir a atividade, sem o toque final.
- Um aviso do React (418, diferença entre servidor e navegador) apareceu uma vez em Contas a receber no celular e não se repetiu nas cargas seguintes.

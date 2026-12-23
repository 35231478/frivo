# Aplicativo do Conta Azul e o Frivo no celular (23/12)

O que o gestor faz pelo aplicativo Conta Azul de Bolso, item a item, comparado com o Frivo instalado no celular. A fonte
é só a Central de Ajuda pública do Conta Azul (lista no fim). O aplicativo não foi aberto: o que os artigos não dizem não
está aqui.

**Situação.** *Já tem*: o Frivo faz. *Corrigido*: faltava e entrou no PR do app do gestor no celular (5). *Corrigir*:
falta e não depende de loja. *Depende de loja* ou *de banco*: não dá para fazer só com o Frivo instalado pelo navegador.

## Instalar, entrar e avisos

| O gestor faz | Aplicativo do Conta Azul | Frivo no celular | Situação |
|---|---|---|---|
| Instalar | Pela loja, Android 10 ou mais novo (1, 2) | Pelo navegador, sem loja. No Android, a faixa Instalar. No iPhone, a faixa Como instalar leva ao passo a passo | Corrigido no iPhone: não havia faixa |
| Ícone | O da loja | Ícone próprio para o iPhone, o recorte do Android e a versão de uma cor (Android 13) | Corrigido: faltavam o recorte de 192 px e o de uma cor |
| Ver o relógio e a bateria com o aplicativo aberto | Sim | No iPhone, o texto branco do relógio ficava sobre o topo branco. Agora há uma faixa na cor do Frivo | Corrigido. Falta conferir num iPhone de verdade |
| Entrar com a digital ou o rosto | Sim (3) | Senha, com duas etapas por aplicativo autenticador. A sessão continua aberta entre um uso e outro | Corrigir: dá para fazer pelo navegador (chave de acesso). Pede tabela nova e mudança no login |
| Trocar de empresa | Várias empresas no mesmo aplicativo (4) | Um login por empresa | Corrigir: depende de decisão sobre um usuário em mais de uma empresa |
| Atalhos ao segurar o ícone | Não citado nos artigos | No Android: Nova despesa, Nova OS, Contas em atraso e Agenda. No iPhone, o sistema não oferece atalhos a aplicativo instalado pelo navegador | Corrigido no Android. iPhone: depende de loja |
| Aviso de pagamento recebido | Não. Os avisos são de solicitação de pagamento, de estorno e de novidades da Conta PJ (5) | Boleto pago no banco e recebimento registrado por outra pessoa, com o valor e o cliente | Corrigido |
| Aviso de conta que vence | Não (5) | Um por dia, de manhã, com o total a pagar e a receber | Corrigido |
| Tocar no aviso | Não abre nada (5) | Abre a conta ou a lista | Já tem |
| Escolher os avisos | Liga ou desliga no aparelho (5) | Por tipo, em Meu perfil. Cada pessoa só recebe o que pode ver | Já tem |
| Rever os avisos que chegaram | Central de notificações (5) | O sino mostra o que está pendente, não a lista dos avisos enviados | Corrigir |

## Tela inicial

| O gestor faz | Aplicativo do Conta Azul | Frivo no celular | Situação |
|---|---|---|---|
| Ver o saldo das contas | Sim (3) | Painel financeiro, Saldo em contas | Já tem |
| Ver o que vence hoje e o que está em atraso | A receber e a pagar (3) | Painel financeiro: vencidos, vencem hoje e restante do mês | Já tem |
| Ocultar valores | Ícone de olho (3) | O mesmo | Já tem |
| Criar de qualquer lugar | ⊕ na tela inicial: orçamento, venda, cliente, produto, serviço, receita, despesa (3) | Menu Mais, Novo: OS, orçamento, cliente, contrato, conta a receber e conta a pagar. Antes, só dentro de cada lista | Corrigido. Produto e serviço continuam na lista deles |
| Gráfico de vendas de 12 meses | Sim (3) | Faturamento por mês do ano, e o toque no mês abre as contas | Já tem |

## Despesas e documentos

| O gestor faz | Aplicativo do Conta Azul | Frivo no celular | Situação |
|---|---|---|---|
| Foto do recibo que vira despesa | A foto ou o PDF vai para Importações pelo WhatsApp ou por e-mail (6, 7). Os artigos do aplicativo não citam leitura da foto dentro dele | Nova despesa, Ler documento: tirar foto, escolher arquivo ou colar o código do boleto. Usa o módulo Frivo IA | Já tem |
| Compartilhar um PDF ou uma foto direto do celular | Pelo contato de WhatsApp das Importações (6) | No Android, Compartilhar › Frivo abre Arquivo recebido. Um toque manda para Importações ou para a Nova despesa. O arquivo fica no aparelho até esse toque | Corrigido no Android |
| O mesmo, no iPhone | Pelo WhatsApp (6) | O iPhone não mostra aplicativo instalado pelo navegador na lista de Compartilhar. O caminho é Nova despesa, Ler documento | Depende de loja |
| Anexar arquivo ao lançamento | Sim (1) | Sim, com foto, galeria ou arquivo | Já tem |

A fila de Importações está nos PRs #1291 e #1473. Enquanto não for publicada, o arquivo compartilhado abre a Nova despesa.
Depois, o botão passa a ser Enviar à fila de Importações, sem mudança no código.

## Receber e cobrar

| O gestor faz | Aplicativo do Conta Azul | Frivo no celular | Situação |
|---|---|---|---|
| Ver quem está atrasado | Só o total em atraso na tela inicial (3) | Análise de inadimplentes, por cliente e por conta, com dias de atraso e % do total | Já tem |
| Cobrar pelo WhatsApp | Compartilhar a cobrança ou a fatura (8) | Na conta e na Análise de inadimplentes, com prévia da mensagem e registro no histórico | Já tem |
| Gerar boleto ou Pix | Sim, com as cobranças ligadas no site (8) | Boleto com Pix, pelo banco configurado | Já tem |
| Cobrar por link de cartão | Sim (8) | Não | Depende de contrato com uma operadora de cartão |
| Mandar o PDF, e não o link | Link ou PDF (9) | Link pelo WhatsApp. O PDF precisa ser baixado e anexado | Corrigir: abrir o Compartilhar do celular com o PDF. Na sessão dos boletos e na do orçamento |
| Dar baixa | Marcar como recebido ou pago, e desfazer (1, 10) | Informar recebimento ou pagamento, e estornar | Já tem |

## Financeiro

| O gestor faz | Aplicativo do Conta Azul | Frivo no celular | Situação |
|---|---|---|---|
| Consultar o extrato, criar e editar | Sim. Não exclui lançamento (1) | Sim, e também exclui e clona, conforme a permissão | Já tem |
| Fluxo de caixa diário | Sim, com a soma de todas as contas (3) | Sim, com escolha das contas | Já tem |
| Conciliar | Até 40 pendentes por vez. Ignora, concilia e desvincula (11) | Sim, com paginação | Já tem |
| Centro de custo ao lançar | Não: só a categoria (8) | Sim, com rateio | Já tem |
| Relatórios | Fluxo diário e vendas por vendedor (3, 10) | Todos os do computador, com Tela cheia | Já tem |
| Ver os boletos emitidos contra a empresa (DDA) | Sim (12) | Não | Depende de banco |
| Pagar boleto, Pix e tributos | Pela Conta PJ (13) | O Frivo registra o pagamento. O dinheiro sai pelo aplicativo do banco | Depende de banco |

## Vendas, notas e cadastros

| O gestor faz | Aplicativo do Conta Azul | Frivo no celular | Situação |
|---|---|---|---|
| Orçamento: criar, editar, clonar, enviar, virar venda | Sim (10) | Sim. O aprovado vira OS | Já tem |
| Ver o que vem de contrato | Não aparece no aplicativo (10) | Contratos, faturas e contas aparecem | Já tem |
| Emitir nota de serviço | Não: só pelo navegador do celular (1) | Na fatura e em Notas fiscais | Já tem |
| Cadastrar cliente, produto e serviço | Sim (14) | Sim | Já tem |
| Abrir o endereço no mapa | Sim (14) | Sim | Já tem |

## O que falta, na ordem sugerida

1. Entrar com a digital ou o rosto.
2. Compartilhar o PDF do boleto e do orçamento pelo celular.
3. Lista dos avisos que chegaram.
4. Um usuário em mais de uma empresa, se for do interesse.

## Fonte

Central de Ajuda do Conta Azul, artigos públicos, em `https://ajuda.contaazul.com/hc/pt-br/articles/` mais o número:

| Nº | Artigo | Número |
|---|---|---|
| 1 | O que é possível fazer no aplicativo | 8097128854413 |
| 2 | Versões do Android que recebem atualizações | 49976005278733 |
| 3 | Como funciona a Tela inicial | 9883828247309 |
| 4 | Acesso de multiempresas | 31876681203213 |
| 5 | Como ativar notificações | 26341085302413 |
| 6 | Importações, por onde enviar os arquivos | 37914642326413 |
| 7 | Importações, arquivos aceitos | 45121120046989 |
| 8 | Cobranças no aplicativo | 4414550709133 |
| 9 | Compartilhar a venda por WhatsApp | 45687226963853 |
| 10 | Vendas e Orçamentos | 4407192178189 |
| 11 | Conciliações pendentes | 44909948213901 |
| 12 | DDA | 44909943584397 |
| 13 | Pagar contas pelo aplicativo | 45285755424141 |
| 14 | Clientes | 9885117996557 |

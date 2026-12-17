# Varredura geral do Financeiro (16/12)

Como foi feita: build de produção local (`npm run build` + `next start`) sobre um banco de teste (`frivo_qa`, seed `scripts/vendas/seed-demo.ts`), login de administrador, tela a 1366 px. Cada tela foi aberta e clicada por completo (`docs/financeiro/varredura-cliques.mjs`, agora com as telas que faltavam e com captura de respostas 4xx/5xx e erros de página), e os fluxos de criar, editar, baixar, cancelar e excluir foram feitos à mão, com dados de teste. Os valores entre telas foram conferidos contra o banco.

Resultado geral: as 34 rotas do Financeiro abrem sem erro 4xx/5xx e sem rolagem horizontal a 1366 px; não há emoji na interface. Os problemas estão em números que não batem entre telas, em listas que não se atualizam depois de uma ação e em textos.

Legenda: **[quebrado]** não funciona; **[diverge]** números ou estados que não batem; **[redundante]**; **[texto]**; **[visual]**. "PR" indica o que já foi corrigido.

## 1. Números que não batem entre telas

1. **[diverge] Pagamentos sem conta somem do realizado quando surge uma conta com saldo inicial mais recente.** Ao criar uma conta financeira com saldo inicial em 30/11, os pagamentos sem conta anteriores a essa data deixaram de contar: o saldo de todas as contas pulou de 95.290 para 152.490 (+57.200 = 1.000 de saldo inicial + 56.400 de pagamentos antigos), o Fluxo mensal "Realizado" de 2026 caiu de -65.200 para -10.228, o gráfico do Painel continua mostrando saídas de jul–nov que o Fluxo não mostra, e o Fluxo diário de novembro passou a dizer "Pagamentos R$ 0,00" com CP-626 a CP-629 pagos no mês. Causa: `lib/financeiro/movimentos.ts` corta o que não tem conta antes da data de saldo inicial mais antiga entre as contas. Pede decisão: o que fazer com baixa sem conta (atribuir à conta principal? mostrar sempre na linha "(Em branco)"?).
2. **[diverge] Fluxo diário x Fluxo mensal no mesmo mês.** Dez/2026: Diário recebimentos 48.740 x Mensal previsto 46.290; pagamentos -21.814,40 x -21.714,40. O diário soma pela data da baixa (CT-38/202701 vence 01/01 e foi recebida 16/12; CP-642/2 vence 21/01 e teve pagamento parcial 16/12), o mensal previsto pela data de vencimento.
3. **[diverge] Saldo inicial de conta aberta no meio do mês não aparece no Fluxo diário.** Dezembro: 134.710 + 48.740 - 21.864,40 = 161.585,60, mas o "Saldo final" mostra 163.086,10 (os 1.500,50 de saldo inicial da conta criada em 01/12 não estão em linha nenhuma). O mensal tem a linha "Saldo inicial"; o diário não.
4. **[diverge] Fluxo mensal 2027, "Realizado":** o "Saldo do mês anterior" de jan/2027 é o saldo previsto de dezembro (163.086,10), não o realizado (152.862,50).
5. **[diverge] Cards de Contas a receber e a pagar não fecham com o "Total do período".** Pagamento parcial não aparece em card nenhum (R$ 400 recebidos de CR-953/1: A vencer 21.150 + Recebidos 23.930 = 45.080, Total 45.480; em pagar, 100 pagos de CP-642/2 somem); na renegociação o Total conta a original (1.600) e o A vencer a parcela nova (810).
6. **[diverge] Conta com situação "Previsto" vencendo hoje** (CR-954, medição MED-8) entra em "A vencer" e não em "Vencem hoje"; o Painel mostra "Vencem hoje: 1 a receber" e o link abre "Nenhuma conta vence hoje". A soma dos cards dá 15 contas e a lista tem 16 linhas.
7. **[diverge] Painel "Recebido este mês" 26.380 (8 contas) abre a lista com 7 contas / 23.930:** a lista filtra pelo vencimento, o card conta pelo recebimento (MED-1, 2.450, vence 01/01 e foi recebida em 16/12).
8. **[diverge] Painel "A receber este mês" e "A pagar este mês" abrem a lista sem filtro de card**, com recebidas e pagas juntas; a ajuda da página promete "os mesmos filtros". Observação: o card "A receber" soma de propósito os orçamentos aprovados a faturar (linha "inclui R$ ... a faturar"), decisão do Edione (Opção A); 25.800 = 20.170 em aberto + 5.630 a faturar.
9. **[diverge] Cards de Contas a receber ignoram o filtro de Conta;** o Extrato, com o mesmo filtro, recalcula (diferença de 1.810 no teste).
10. **[diverge] Visão de competência:** conta parcela cancelada (CR-953/2) e some com a parcela ativa 2/2 de uma despesa cuja parcela 1/2 foi cancelada (Despesas fica 600 a menos).
11. **[diverge] Histórico mostra valores e descrições de hoje, não os do momento da ação** ("Adicionou a despesa ... -600,00", criada com 800; "Editou ... R$ 500,00 → R$ 550,00 -600,00"). Faltam eventos de "Marcar/Desmarcar como agendado" e da edição de transferência; "Cancelar lançamento" de despesa aparece como "Excluiu"; a renegociação sai em nome do usuário "Frivo".
12. **[diverge] Custo de pessoal:** lançamento de hora extra em quem não tem salário deixa a linha com "—" e "Sem dados de folha" enquanto o resumo do topo soma R$ 326; o custo-hora da ficha (22,58) difere da lista (24,06) porque a ficha não conta os lançamentos do mês.
13. **[diverge] Medições:** depois de editar o rascunho (MED-3 para 4.720), a conta a receber ligada segue 4.300 até a aprovação; o Faturamento de contratos mostra o valor do contrato e não o da medição; medições de jan/2027 vencem 01/01 (dia de faturamento) e não no dia de vencimento do contrato (10); a categoria gerada é o texto "Contrato" (sem cadastro) e a de dezembro é "Contratos de manutenção"; "Registrar NF emitida" não muda o quadro "Nenhuma nota emitida ainda".
14. **[diverge] DRE / Visão de caixa:** as categorias principais do demo não têm grupo, então tudo cai em "Outras receitas/despesas", Receita bruta fica perto de zero e a AV% sai "—" ou absurda (1.536,0%). É dado (categorias antigas sem grupo), mas a tela não avisa.

## 2. O que não funciona

1. **[quebrado] Lista de Contas a receber / a pagar não se atualiza depois de "Informar recebimento/pagamento"** (inteiro ou parcial, na linha ou na gaveta): POST 201, aviso "CR-953/1 recebida.", e a linha continua "A vencer" até recarregar a página; ações em lote seguintes usam o estado velho. Cancelar e Excluir atualizam.
2. **[quebrado] Contas financeiras: depois de "Reativar" na aba Inativas**, as abas somem e a lista fica em "Nenhuma conta inativa" até recarregar.
3. **[quebrado] Contas financeiras: erro de hidratação do React (#418) em todo carregamento** (visto também, uma vez, em Fornecedores, Categorias, Contas a pagar, Medições e Despesas de campo).
4. **[quebrado] Nova medição: Enter em "Pesquisar produto…" não adiciona o produto e envia o formulário inteiro** (foi assim que a MED-8 nasceu sem item).
5. **[quebrado] Relação de contas em "Tela cheia":** o menu Exportar abre atrás da camada; Esc não sai da tela cheia.
6. **[quebrado] Painel: as barras do gráfico Entradas × Saídas são botões que não fazem nada** (a varredura de cliques acusou o mesmo nas barras dos gráficos do Fluxo diário e mensal; as linhas da tabela do diário abrem o extrato do dia normalmente).
7. **[quebrado] Categorias › Configurar categorias padrão:** depois de ligar uma operação a uma categoria não há "Sem categoria" para desfazer.
8. **[quebrado] Categorias:** aceita dois grupos com o mesmo número (3.01).
9. **[quebrado] Fornecedores:** a busca pelo CNPJ formatado ("11.222.333/0001-81") não acha; só sem pontuação.
10. **[quebrado] Nova receita lista categorias de despesa** (Aluguel, Combustível, Ferramentas, Materiais e peças: tipo vazio no banco) e Nova despesa lista no Fornecedor só colaboradores quando não há fornecedor ativo.
11. **[quebrado] Contas financeiras:** Agência aceita letras ("12a34"); telefone do fornecedor digitado fica sem máscara.
12. **[quebrado] Importar (receitas e custo de pessoal) recusa os clientes e colaboradores do demo** por CNPJ/CPF com dígito inválido (dado do seed, não da tela).
13. **[não é defeito] `/financeiro/contas-pagar/imprimir` e `/financeiro/contas-receber/imprimir`** não existem como rotas. O primeiro cai no redirecionamento dos links antigos da conta a pagar (`contas-pagar/[id]`), que abre a lista com o painel mostrando "Conta não encontrada."; o segundo dá 404. Nenhum botão leva a eles e não há código a remover.

## 3. Cadastro sem editar ou excluir, e diferenças entre cadastros

- Contas a pagar não tem "Excluir" (só "Cancelar lançamento"), mas o Extrato oferece "Excluir lançamento" na mesma conta; parcela de receita tem "Excluir parcela" desabilitado ("use Cancelar") e o Extrato exclui.
- Despesas de campo: sem Editar, sem Exportar; despesa recusada não volta.
- Centros de custo, Fornecedores e Modelos de encargos: só Inativar, nem quando não usados. Categorias: só Excluir (que inativa em silêncio se usada).
- Filtro de inativos: Categorias usa caixa "Mostrar inativas"; Centros, Fornecedores e Encargos usam abas Ativos/Inativos/Todos; Contas financeiras mostra abas só quando existe inativa.
- Botão de criar: "Cadastrar" (menu) em Categorias x "Novo …/Nova …" nos outros.
- Exportar só em Centros de custo, Fornecedores e Extrato; Notas fiscais não exporta.
- Sem aviso de sucesso em: editar categoria, criar/editar/excluir grupo, "Aplicar" em A classificar, Salvar em Configurar padrão, Fechar mês.

## 4. Redundâncias

- Categorias: "Configurar categorias padrão", "Criar o plano padrão" e Cadastrar › "Completar com o plano padrão" (o primeiro configura categorias das operações automáticas, não o plano).
- Contas financeiras: "Editar" da lista abre uma página de leitura; "Editar saldo inicial" e "Ações › Editar saldo da conta" fazem o mesmo; a página da conta tem mais duas entradas para a mesma gaveta.
- Menus de um item só: Importar › "Por planilha manualmente" (Receber, Extrato, Competência, conta); "Acessar relatório avançado" › "Análise por categorias"; Custo de pessoal › "Fechar outro mês".
- Custo de pessoal: "Importar planilha" no topo e no estado vazio; "Preencher salários" só abre a ficha do primeiro colaborador. **PR** "Fechar outro mês" confirma duas vezes (#932).
- Parcelamento oferece "À vista" e "1x". **Não mexer**: é o seletor do Conta Azul, e os dois diferem no vencimento sugerido (à vista = competência; 1x = competência + 30 dias, `lib/financeiro/parcelas.ts`).
- Notas fiscais: rodapé "Totais do período" repete os 4 cards; "Cancelar nota" fica sempre desabilitado ("Em breve"); **PR** "Emitir NFS-e" aparece em medição cancelada (#929).
- Ajuda duplicada com texto quase igual em Centros de custo e Fornecedores (título e bloco "Sobre").
- Mesma mensagem de erro duas ou três vezes (faixa, campo e aviso) em Categorias, Lançamentos do mês, CNPJ duplicado e OFX inválido.
- Relatórios: "Voltar para Relatórios" e "Acessar outro relatório" levam ao mesmo lugar; Faturamento de contratos e Posição de estoque estão listados como relatórios; Cumprimento de prazos mostra "Cumprimento no período" e "Prazo de execução" iguais.
- Despesas de campo: aprovar sugere criar "Material comprado em campo (nova)" com "Materiais e peças" já existente; o plano tem "Combustível" e "Combustíveis".

## 5. Textos e termos inconsistentes

- **PR** Competência: "Receitas (R$)" com o valor já em "R$ 44.100,00" (o card formata com moeda).
- **PR** Histórico/conta a receber: "(status anterior: A_RECEBER)" com código interno; "Observações alterada".
- **PR** Erro da NFS-e cita a variável de ambiente ("falta PLUGNOTAS_API_TOKEN").
- **PR** Fluxo de caixa: "-R$ 0,00" nos totais zerados (#864).
- Nomes da mesma situação: Contas a receber "A vencer"/"Recebidos" x Extrato "Em aberto"/"Receitas realizadas"; lote "Definir como quitado" (Extrato) x "Definir como recebido/pago"; resto de pagamento parcial "Pago parcial" na despesa e "A vencer" na receita; "Cancelar cobrança" abre modal com botão "Cancelar conta".
- Linha x gaveta: "Editar" / "Editar parcela"; "Ver detalhes do lançamento" / "Visualizar lançamento".
- Contas a pagar: filtro Situação é lista sem "Pago" nem "A vencer"; receber usa botões com todas.
- Repetição de despesa: "Cobrar sempre no" e predefinições diferentes do modal "Repetir lançamento".
- Migalhas: "Competencia" sem acento e "Notas-fiscais" (vêm do mapa de rótulos do cabeçalho, `components/layout/header.tsx`, que está com outra sessão).
- Medições: selo "Pedido recebido" sem pedido de compra; **PR** "0 criadas, 6 ignoradas." em verde de sucesso (#927); "Selecione um cliente." só no topo, fora da vista.
- Despesas de campo: "Do meu bolso" x "Do bolso do colaborador"; "Reembolso – OS nº 1261 — …" (dois tipos de travessão e "OS nº" em vez de "OS-1261"; **não mexer**: o formato é decisão do dono, registrada em `lib/tecnico/despesas.ts`); "a conta nasce incompleta".
- **PR** Fornecedores (importação): "(mesmo id_sistema, CNPJ/CPF (ou nome, sem documento))"; "Serão gravados 1 novo(s) e 1 atualização(ões). As 1 linha(s) com erro…"; coluna "1 conta(s)". Receber/pagar: "0 registro(s) selecionado(s)" (#922).
- Categorias: **PR** dica "Ex.: 3.01" no grupo de despesa (é número de receita) e "Lançamentos automáticos" ao lado de "Despesas automáticas" (#928); nota de "A classificar" diz que aparecem nos dois lados e não aparecem.
- Custo de pessoal: ajuda de ~700 caracteres com aviso legal repetido em Modelos de encargos; diálogo de inativar com "Tem certeza? … Antes de confirmar, saiba que: Não está em uso em nenhum registro."; cabeçalho "NÚMERO DA LINHA" na importação.
- Contas financeiras: **PR** "Excluir bloqueado: 2 extratos do banco foram importados nela" (foi 1 arquivo com 2 lançamentos) e título do diálogo só "Confirmar" (#916: agora conta arquivos e o diálogo se chama "Não dá para excluir"); "Conta principal" com Tipo vazio; linha "(Em branco)" sem explicação; valores com e sem "R$" na mesma coluna.
- Dados fiscais: "Dados salvos. Para cadastrar no emissor de NFS-e, falta o que aparece em cima, na situação."; subtítulo cita o fornecedor ("Emitente de NFS-e no PlugNotas").
- Relatórios: **PR** "Voltar para Relatórios" x "Voltar aos relatórios" x "← Relatórios" (#926); "Relação de lançamentos no caixa" abre a impressão do Extrato em outra aba sem filtros; **PR** Manutenções de contratos diz "com os filtros aplicados" sem filtro (#926).

## 6. Visual a 1366 px

- DRE e Visão de caixa: dez/2026 e a coluna Total ficam cortados e pedem rolagem dentro da tabela.
- Topo do eixo dos gráficos ("R$ 200 mil") cortado no Fluxo diário.
- Nova receita: placeholder do Cliente cortado; Nova despesa com Repetir: "Valor de cada ocorrência" quebra a linha.
- Fornecedores: CNPJ cortado e Contato truncado com a coluna Fornecedor quase vazia.
- Fluxo diário não diferencia dia realizado de dia previsto; saldo inicial de conta nova aparece como salto sem linha.

## 7. Sujeira

- `/financeiro/contas-bancarias` e `/financeiro/faturas` são redirecionamentos de propósito (endereços antigos).
- A busca de rotas sem tela (rotas `app/api` e páginas sem link) não acusou mais nada: as de exportação da competência e do extrato e as de conciliação parecem órfãs, mas são chamadas por URL montada. Não foi feita uma busca ampla de código morto (funções exportadas sem uso).

## PRs desta varredura

| Tema | PR | Situação |
|---|---|---|
| Zero negativo nos totais ("-R$ 0,00") | #864 | mergeado |
| Textos: "(R$)" da competência, histórico, erro da NFS-e | #897 | mergeado |
| Lista parada depois de informar recebimento/pagamento (2.1) | #911 | mergeado (receber e pagar conferidos no navegador) |
| Busca de cliente ignorava acento ("clinica" não achava "Clínica"), placeholder | #910 | mergeado |
| Contas financeiras: padrão da lista, logo dos bancos, Reativar, hidratação, agência (2.2, 2.3, 2.11) | #916 | mergeado |
| Enter na busca de produto da medição (2.4) | #914 | mergeado |
| Fornecedores: busca pelo CNPJ com pontuação (2.9) | #915 | mergeado |
| Painel: regra única dos cards, links pelo filtro da lista, barras dos gráficos (1.6–1.8, 2.6) | #917 | aberto, verde |
| Relação de contas em tela cheia: menu Exportar por cima, Esc sai (2.5) | #921 | mergeado |
| Textos: plural escrito no lugar de "(s)" (seção 5) | #922 | mergeado |
| Relatórios: volta "← Relatórios" sem o link repetido; vazio de contratos sem citar filtro (seções 4 e 5) | #926 | mergeado |
| Teste instável da NFS-e (ordem dos números das notas da medição) | #923 | fechado: o #920, de outra sessão, faz o mesmo (mergeado) |
| Medições: gerar o mês sem criar nada não aparece em verde (seção 5) | #927 | aberto |
| Categorias: exemplo do número pelo tipo e "Receitas automáticas" (seção 5) | #928 | aberto |
| NFS-e: medição cancelada não oferece "Emitir NFS-e" (seção 4) | #929 | aberto |
| Custo de pessoal: "Fechar outro mês" confirma uma vez só (seção 4) | #932 | aberto |

Em 16/12 a varredura parou duas vezes: primeiro pelo PMOC da Belma (cancelado depois) e depois pela relação dos ambientes climatizados do PMOC (#913, fora do Financeiro, mergeado).

## Anotações do Edione (Financeiro, 16/12)

| Anotação | Situação |
|---|---|
| Contas bancárias: profissionalizar no padrão; logo dos bancos | Feito em #916. Logo: um selo na cor de cada banco, pelo código COMPE, sem copiar arquivo de marca de terceiros. |
| Contas a receber › Nova: o filtro de busca não funciona | Corrigido em #910: a busca de cliente diferenciava acento. A busca por CNPJ já funcionava. |
| Contas a receber › Nova: tela fora do padrão | Pede decisão: a tela usa o `Select` nativo (`components/ui/select.tsx`), como o resto do sistema, enquanto outras telas novas usam seletores próprios. Trocar só aqui deixaria duas linguagens; a troca vale para o sistema todo. |
| Configurações financeiras: organização igual à das outras abas | Conferido: `/configuracoes/financeiras` abre o grupo "Comercial e financeiro", com os mesmos cartões e gavetas dos outros grupos (subgrupos Comercial e Financeiro). Em 17/12, a única tela fora do padrão era Categorias financeiras: ganhou a barra das outras listas (Ativas / Inativas / Todas com o número, busca com "/", botões à direita, Cadastrar por último) e as abas sublinhadas para receita e despesa, no lugar da caixa "Mostrar inativas" e das abas grandes. |
| ISS e retenções por município (01/12 e 04/12) | Já entrou. Dados fiscais › ISS por município: alíquota e ISS retido por cidade, mais IR, PIS, COFINS, CSLL e INSS retidos por cidade (a alíquota federal fica no serviço). O faturamento e a NFS-e usam a cidade do local de prestação; sem a cidade na tabela, vale o cadastro do serviço. A conta a receber guarda as retenções. |

## O que falta (para a próxima sessão)

Em ordem de prioridade, um tema por PR, saindo da master:

1. Cards de receber/pagar com parcial e renegociação (1.5; a linha a mais de 1.6 é a original RENEGOCIADO) e filtro de conta (1.9). Mexe no mesmo código do #917 (`lib/listas/filtros.ts` e as duas listas): começar depois que ele entrar.
2. Pede decisão do Edione antes de mexer: pagamento sem conta e saldo inicial (1.1–1.4), histórico com valor da época (1.11), excluir em Contas a pagar (seção 3).
3. Redundâncias (seção 4) e textos restantes (seção 5), os que não têm **PR**. Os da seção 5 que sobram são quase todos nomes da mesma situação em telas diferentes ("A vencer" x "Em aberto", "quitado" x "recebido/pago", "Pago parcial"): pedem uma decisão de vocabulário antes, para não trocar um termo por outro só em parte do sistema.

Em 16/12 à noite o CI parou de rodar os testes em todos os PRs e na master: o Docker Hub recusava baixar a imagem `postgres:16`. Resolvido na master por outra sessão (o Postgres do CI vem do espelho público da AWS); os PRs voltaram a passar depois de atualizados com a master.

Medições: em 16/12 à noite o Edione aprovou "Medições vira Faturas" e depois pediu para parar (está repensando: talvez sem menu próprio, escolhendo as OS do mês na hora de faturar). Nada foi publicado; a troca de nome e rota ficou num commit local da sessão. Até a decisão, os itens de Medições desta varredura (selo "Pedido recebido", "Selecione um cliente." fora da vista) ficam parados.

Dados de teste deixados em `frivo_qa` (banco local, não vai para produção): lançamentos "QA-B …", contas "Caixa QA-B" e "QA Conta Itau Ed", medições MED-1 a MED-14, 4 despesas de campo, fornecedores e centro de custo "QA …", modelo de encargos "QA Modelo PJ Ed", colaborador "QA Novo Colab", novembro/2026 fechado.

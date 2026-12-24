# A instalação grande, do orçamento à entrega

Percorrida pela tela na base de QA, com cliente, obra e pessoas fictícios: 24 evaporadoras e 2 condensadoras VRF num prédio de seis andares, 18 dias úteis, duas equipes e um terceirizado. O relógio do servidor e do navegador andou dia a dia, de 24/12/2026 a 21/01/2027.

Não repete o que já está em `caca-obras-pmoc.md`, `cacada-obras-dinheiro.md` e `cacada-obra-orcamento.md`. Sem SQL.

## Cliques e tempo (1440)

O tempo é o do roteiro automático digitando em ritmo de pessoa. Serve para comparar um passo com o outro.

| Passo | Cliques | Campos | Teclas | Tempo |
|---|---:|---:|---:|---:|
| Aprovar o orçamento | 3 | 1 | | 12 s |
| Gerar a obra | 4 | 2 | | 13 s |
| Planilha do contrato, digitada de novo (17 itens) | 18 | 70 | 924 | 4 min 28 s |
| Um item do catálogo na planilha de custo (são 12) | 6 | 2 | | 17 s |
| Uma etapa (são 16: cerca de 208 cliques e 10 min) | 13 | 6 | | 39 s |
| Gerar as 26 OS das etapas | 3 | 0 | 0 | 6 s |
| Solicitar a compra do que falta | 1 | 0 | 0 | 2 s |
| Trocar a equipe de uma etapa e das OS dela | 4 | 0 | 0 | 8 s |
| Medição de 40% (17 itens) | 5 | 18 | 58 | 32 s, mais a aprovação |
| Aditivo de duas máquinas | 7 | 8 | 129 | 44 s |
| Cadastro dos 26 equipamentos com QR | 10 | 109 | 830 | 4 min 20 s |
| OS de start-up das 26 máquinas | 6 | 0 | 0 | 12 s |
| Garantia e envio do termo de entrega | 4 | 1 | | 9 s |

Os três passos pesados são os que obrigam a digitar o que o sistema já tem ou poderia repetir: planilha do contrato, etapas por andar e cadastro dos equipamentos.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| G1 | Gerar e reagendar as OS da obra marcavam visita em feriado. A agenda e o prazo da OS já pulavam | Etapa de 25/03 a 29/03/2027 › Ordens de serviço › Gerar OS: 26/03 é Sexta-feira Santa e ganhava OS | O feriado nacional e o cadastrado pela empresa ficam sem OS, e a prévia diz quais são |
| G2 | Reservar sugeria a quantidade da obra inteira, sempre na primeira OS | Material com 4 por andar em três andares › Reservar: sugeria 12 na OS do 1º andar | Sugere 4, o que a etapa da OS usa. Trocar a OS troca a quantidade. A etapa já separada não vem marcada |
| G3 | O material usado em campo ficava fora do custo sem nenhum aviso: 24 evaporadoras instaladas, estoque ainda em 24, "Margem real até agora 100%" | Empresa sem controle de estoque do veículo › lançar material no app › Resumo da obra | Avisos de custo diz quantos produtos, em quais OS. Sem nenhum custo lançado, a margem real fica "—" |
| G4 | As 24 etiquetas saíam iguais: "Daikin FXFQ71, Edifício Mirante" | Etiquetas dos equipamentos do prédio › Imprimir | A etiqueta traz TAG, setor e ambiente antes do local |
| G5 | A obra cadastrava os 26 equipamentos com QR e não levava à impressão | Obra › Entrega | Imprimir etiquetas, só com as da obra, e a seta volta à obra |
| G6 | "Repetir para as linhas abaixo" escrevia o modelo da evaporadora nas condensadoras | Entrega › Cadastrar equipamentos › duas linhas do contrato › Repetir | Só repete nas linhas do mesmo item do contrato |
| G7 | O mesmo documento com dois nomes e duas situações: "MED-2, Pedido recebido" na obra e "Fatura 2, A emitir" no Financeiro | Obra › Financeiro | Fatura 2, A emitir, nos dois lugares |
| G8 | Aditivo: o texto da lista Etapa saía cortado. Fatura: os links Origem e Obra ficavam colados | Obra › Mais › Novo aditivo › Item novo. Financeiro › Faturas › Fatura 2 | Texto inteiro e links separados |
| G9 | Despesas de campo com uma só sem alerta: "Marcar as 1 sem alerta" | Financeiro › Despesas de campo | "Marcar a despesa sem alerta" |

## O que confere

- A equipe trocada na etapa vai para as OS futuras, e as já feitas ficam com quem fez.
- A compra do que falta sai num clique, com a quantidade certa por etapa.
- A medição de 40% bate no centavo (R$ 191.232,00) e vira conta a receber num clique.
- O aditivo aprovado atualiza o valor vigente, a planilha do contrato e a de custo.
- A despesa de campo lançada no app, depois de aprovada, entra nas despesas indiretas da obra.
- O diário aceita fotos, dia de chuva e impedimento do cliente, com o motivo.
- O formulário de instalação de VRF da biblioteca registra a pressão (550 psi por 24 h) e o vácuo.
- O termo lista os 26 equipamentos. A garantia começa na data da entrega, na obra e em cada equipamento.
- No fim, a obra oferece contrato de manutenção e plano de PMOC para os 26 equipamentos.

## Comparação com o Field

| Tela | Igual ou melhor | Falta no Frivo |
|---|---|---|
| Nova OS | Informações gerais ao lado das Atividades (1/20), anexos já na abertura, equipe e materiais na mesma tela | Nada que trave. No Field a atividade abre inteira; aqui classificação, duração e observação ficam recolhidas |
| Linha do tempo | Dia, zoom, otimizador, filtro, atualizar periodicamente, arrastar e a barra cinza do deslocamento antes da atividade | "Aplicar horário ao arrastar atividades sem hora marcada", pesquisa por colaborador e o ponto de quem está conectado (D-65) |
| Movimentações da OS | Mesmas abas, filtro por depósito, pesquisa e lista vazia, mais materiais e compras da OS | Paginação. Com o volume de uma OS, não faz falta |

## Decisões e funções novas, com recomendação

Em ordem de ganho para quem coordena.

- **D-52 Trazer os itens do orçamento para as planilhas da obra.** Hoje os 29 itens são digitados de novo. Recomendação: sim, com o botão "Trazer do orçamento" nas duas planilhas, enquanto estiverem vazias. É o maior ganho da obra: cerca de 8 minutos e o risco de errar valor.
- **D-53 Conferir a OS dá baixa no material usado em campo?** Vale para a empresa sem controle de estoque do veículo. Hoje nada baixa, e o G3 só avisa. Recomendação: sim, na conferência, com a quantidade à vista e a opção de não baixar.
- **D-54 Repetir etapa por andar.** Recomendação: duplicar a etapa com nome, dias, equipe e quantidade, e escolher quantos andares. As 16 etapas cairiam de 208 para cerca de 30 cliques.
- **D-55 Separar o material da etapa inteira.** Hoje é uma reserva por material e por OS, cerca de 36 nesta obra. Recomendação: "Separar a etapa", com a lista já preenchida pela regra do G2.
- **D-56 Fatura automática da aprovação e obra por medição.** A aprovação cria a fatura do valor inteiro, e ela trava a medição até ser cancelada: 9 cliques. Recomendação: Gerar obra oferece cancelar essa fatura quando o plano escolhido é por medição.
- **D-57 Aditivo ligado ao catálogo, com etapa e OS.** As duas máquinas a mais não chegam a Materiais nem à compra, e ninguém é avisado de que falta OS para elas. Recomendação: escolher o produto no item do aditivo e, ao aprovar, oferecer Gerar OS.
- **D-58 Obra na Agenda e na Linha do tempo.** Não há filtro por obra, e a barra mostra só o cliente, com o serviço ao passar o mouse: seis andares do mesmo prédio ficam iguais. Recomendação: filtro Obra e, na OS de obra, o nome da etapa na barra.
- **D-59 Duração da OS de obra.** A OS nasce sem duração e ocupa 1 hora na Linha do tempo, com a equipe o dia inteiro no prédio. Recomendação: nascer com a jornada da equipe. Gerar OS também avisaria quando a equipe já tem visita no dia.
- **D-60 Terceirizado como executor da etapa.** Hoje só entra como custo. Recomendação: aceitar o fornecedor como executor, sem acesso ao app, com a conta a pagar ligada à etapa.
- **D-61 Feriado no prazo em dias e no custo da mão de obra.** O G1 pulou o feriado nas OS; a conta de dias da planilha de custo ainda o cobra como dia de trabalho. Recomendação: descontar também ali. Muda valor previsto, por isso a decisão.
- **D-62 Teste de pressão e vácuo no equipamento.** A OS do teste não tem equipamento, então o formulário só pode ser respondido no start-up, e os valores não saem no termo. Recomendação: a OS da etapa aceitar os equipamentos da obra, e o termo trazer pressão, vácuo e data.
- **D-63 Formulário do start-up.** Para o cassete novo, a OS pede limpeza de filtro e as fotos da preventiva. Recomendação: usar "Instalação com start-up", da biblioteca, quando a OS nasce da entrega da obra.
- **D-64 Medição por percentual único.** Medir 40% da obra pede 17 campos. Recomendação: "Aplicar % a todos os itens", com cada linha ainda editável.
- **D-65 Linha do tempo como no Field.** Horário ao arrastar a atividade sem hora, pesquisa por colaborador e ponto de conectado. Recomendação: os dois primeiros sim. O terceiro só se houver uso, porque o Mapa já mostra a última posição.
- **D-66 Cadastro em lote com sequência.** Recomendação: preencher TAG em sequência (EV-101, EV-102), colar uma coluna da planilha e ligar a evaporadora à condensadora.

Menores, sem número:

- A hora além da jornada soma no total de horas da obra e no custo pela hora normal. Não aparece separada nem com o adicional.
- A obra nasce "Em orçamento" mesmo gerada de um orçamento aprovado.
- O Resumo não leva ao orçamento de origem.
- A OS aberta na aprovação do orçamento fica solta, fora da obra.
- O start-up aparece "Em andamento" assim que a OS é gerada, antes de alguém começar.
- "28 HP" conta como equipamento sem capacidade cadastrada.
- A aba Ordens de serviço da obra mostra só o líder da equipe.
- Retomada a visita impedida, o motivo sai do cartão da atividade e fica só no histórico.
- A aba Produtos da OS diz que nenhum produto foi usado quando o uso veio do campo. É da sessão da tela da OS, que foi avisada.

## O que quem coordena não vê num lugar só

Andamento por andar, equipe do dia, material que falta e impedimento aberto estão em quatro abas da obra e na Agenda. Recomendação: com D-52, D-55 e D-58 aprovadas, um quadro "Hoje na obra" no Resumo, com os quatro. Antes disso ele mostraria dado incompleto.

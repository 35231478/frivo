# App do gestor no celular — mapa de telas, botões e resultados

O sistema do escritório usado no celular, instalado na tela inicial: login de administrador, gestor e financeiro; barra de baixo Início, OS, Agenda, Clientes e Mais. O app do técnico (`/tecnico`) fica de fora.

- **Base:** só a base local de QA (empresa Polar, demonstração + `npm run robo:seed` + `npm run robo:volume`), servidor local de produção (`tests/robo/servidor.mjs`), rede de fora bloqueada. Nada de produção nem de dado real.
- **Aparelhos:** iPhone (WebKit 390x844, relógio de 47 px e barra de início de 34 px simulados, como no app instalado) e Android (Chromium 360x800).
- **Perfis:** administradora (Marina, tudo ligado), gestor só do operacional (`gestor.robo@`, Supervisor), financeiro (`financeiro.robo@`) e mínimo (`minimo.robo@`, só o painel).
- **Robôs:** `tests/robo/app-gestor.mjs` (cada tela, menu e janela, sem gravar) e `tests/robo/app-gestor-fluxos.mjs` (os fluxos que gravam). Como rodar: `tests/robo/README.md`, seção "App do gestor no celular".
- **Resultado:** ok (sem problema), corrigido (o problema foi corrigido neste PR, em componente compartilhado), pendente (fica para depois, com o motivo).

## Navegação

| Perfil | Barra de baixo | Menu Mais | Telas com acesso (de 171) |
|---|---|---|---|
| Administradora | Início, OS, Agenda, Clientes, Mais | Operacional e Financeiro completos, Configurações | 166 |
| Gestor (operacional) | Início, OS, Agenda, Clientes, Mais | Operacional, sem Financeiro | 67 |
| Financeiro | Início, OS, Clientes, Mais | Painel, Pendências, Atendimento, Clientes, Financeiro | 85 |
| Mínimo | Início, Mais | Painel, Pendências | 6 (painel, pendências, perfil, instalar, Frivo IA) |

Nenhuma tela fora da permissão abriu para o gestor (nada do financeiro) nem para o mínimo.

## Fluxos que gravam

| Fluxo | Aparelho | Resultado | O que foi visto |
|---|---|---|---|
| Entrar e sair | iPhone | ok | login pelo formulário, sair pelo topo volta ao login |
| Link aberto sem sessão | iPhone | ok | vai ao login e, depois de entrar, volta ao link |
| Cadastros (`/novo` de cada cadastro) | iPhone | ok | todos abrem e validam vazio; cliente e colaborador vão até salvar, editar e excluir. Nos outros o preenchimento automático do robô não cobre os campos obrigatórios (data, marca, modelo): limite do robô, não do sistema |
| Toque duplo no salvar | iPhone | ok | grava um registro só |
| Internet lenta no salvar | iPhone | ok | o botão fica desligado até a resposta; grava um registro |
| Internet caindo no salvar | iPhone | ok | "Erro de conexão." e o formulário fica com os dados |
| Sessão vencida no meio do formulário | iPhone | corrigido | antes: o salvar ia para a lista, caía no login e o que foi digitado se perdia sem aviso. Agora: "Sessão expirada: nada foi salvo. Entre de novo para continuar." e os dados ficam na tela |
| Teclado aberto | iPhone | ok | campo e botão à vista com o teclado |
| Girar o aparelho (844x390) | iPhone | pendente | "Contas a pagar" e "Contas a receber" cortam o título ("Contas a…") ao lado dos botões |
| Voltar do Android com gaveta aberta | Android | corrigido | antes: com os Filtros abertos, o voltar fechava a gaveta e saía da tela. Agora fecha só a gaveta |
| PDF do orçamento | iPhone | ok | abre a página de impressão em nova aba (200) |
| Trocar senha | iPhone | ok | com o perfil mínimo; a senha volta no fim |
| Duas etapas | iPhone | ok | Perfil › Segurança › Ativar pede a senha e mostra o QR (o robô para antes do código) |
| Anexo de foto na ficha do cliente | iPhone | ok | aba Anexos, a foto aparece na ficha |
| Informar recebimento pela linha | iPhone | ok | Mais ações › Informar recebimento › Confirmar; a conta fica Recebido |
| Informar pagamento pela linha | Android | ok | Ações da conta › Informar pagamento › conta › Confirmar; a conta fica Paga |
| Reagendar OS | iPhone | ok | OS › Editar atividade › nova data › Salvar; a data aparece na OS reaberta |
| Trocar a equipe da atividade | Android | ok | OS agendada › Editar atividade › Quem executa: toca na equipe escolhida (sai) e na nova (entra) › Salvar e continuar; relida do servidor, só a nova. Escolher outra equipe sem tirar a antiga soma as duas (várias equipes por atividade, A9) |
| Acompanhar e encerrar OS | iPhone | ok | OS em andamento › Acompanhar leva às atividades; Mais opções › Ajustar a situação à mão › Concluída › Aplicar; a OS fica Concluída |
| Aprovar e recusar despesa de campo | Android | ok | Financeiro › Despesas de campo: a paga pela empresa pede a conta ou o cartão (o Aprovar fica desligado até escolher) e gera a conta paga; a do bolso entra no reembolso; a recusa grava o motivo |
| Aprovar orçamento (Cliente aprovou) | iPhone | corrigido | o card "Em aberto" não aparecia no celular (ver abaixo). Agora: Em aberto › orçamento › Mais ações › Cliente aprovou › quem aprovou e por onde › Registrar aprovação; a situação vira Aprovado |
| Enviar orçamento por e-mail pela linha | iPhone | ok | o ícone de e-mail da linha chama o envio (serviço de fora bloqueado pelo servidor do robô) |
| Busca do topo | iPhone | ok | a lupa abre o campo; "Clínica Vitta" leva à ficha do cliente |
| Sino (abrir por notificação) | Android | ok | a lista abre dentro da tela (16 a 344 px de 360) e o alerta leva à tela dele |
| Conversas | iPhone | ok | a conversa abre com o campo de mensagem acima da barra de início |
| QR do equipamento | iPhone | ok | a janela mostra o QR, o código, o link público, Imprimir etiqueta e Baixar |
| Frivo IA | iPhone | ok | com o módulo desligado na empresa, a tela diz como ligar |

Boleto, nota fiscal, e-mail e WhatsApp: só até a confirmação, com a rede de fora bloqueada pelo servidor do robô. O código de emissão de boletos não foi alterado.

## Corrigido no primeiro PR (componentes compartilhados)

| Problema | Onde aparecia | Correção | Teste |
|---|---|---|---|
| Topo sob o relógio do iPhone (app instalado com a barra translúcida) | todas as telas: menu, busca, conversas, sino, sair | `components/layout/header.tsx` soma a área segura no topo | `tests/unit/app-gestor-celular.test.ts` |
| Menu Mais sob o relógio e o fim dele sob a barra de início | menu Mais | `components/layout/sidebar.tsx` (celular): `safe-top safe-bottom` | idem |
| Título e X das gavetas sob o relógio; "Ver a lista", "Salvar" e "Cancelar" sob a barra de início | Filtros de todas as listas, Novo fornecedor, Nova conta financeira, Novo modelo de encargos, Equipes, checklists de veículo | `components/ui/drawer.tsx`: área segura no painel (no computador vale 0) | idem |
| Botões do cabeçalho passam da borda (Criar orçamento) | formulários com `PageHeader` (62 telas) | `components/ui/page-header.tsx`: as ações quebram a linha no celular | idem |
| Voltar do Android sai da tela com gaveta ou janela aberta | Filtros de OS e Clientes e toda gaveta ou modal comum | `components/layout/mobile-shell.tsx` liga o voltar das camadas (o mesmo do app do técnico) só em tela de toque estreita | idem |
| Sessão vencida: o salvar seguia o redirecionamento, achava que tinha salvo e perdia o que foi digitado | todo formulário do escritório | `middleware.ts` + `lib/acesso/sem-sessao.ts`: API do escritório sem sessão responde 401 com o aviso; navegação continua indo ao login | `tests/unit/sessao-vencida-api-escritorio.test.ts` |
| "Mais filtros" abre para fora da tela (até 1074 px numa tela de 844) | Contas a receber e a pagar, extrato, medições, conta financeira | `components/listagem/barra-filtros.tsx`: no celular abre acima da barra de baixo | `tests/unit/app-gestor-celular.test.ts` |
| Toque pequeno no topo (36 e 32 px) | lupa, conversas, sino, sair | 44 px abaixo do lg; no computador igual | idem |

### Conferido depois da correção

Com o servidor já corrigido, o robô passou de novo por 29 telas (administradora e financeiro, iPhone: listas de OS e clientes, orçamento novo, contas a receber, fornecedores, contas financeiras, extrato, medições, equipes, configurações, cadastros de veículo e equipamento). O topo, o menu Mais, as gavetas (título, X e rodapé) e o "Mais filtros" não aparecem mais. Os fluxos de sessão vencida, voltar do Android, toque duplo, internet caindo, teclado, entrar e sair e link sem sessão passaram. Prints antes e depois em 390: `docs/prints/app-gestor-celular/`.

No painel "Montar equipes" (Equipes) o robô ainda marca itens da lista interna que a rolagem escondeu sob o topo do painel; no print, o painel rola inteiro com o título e o rodapé à vista (falso positivo do robô).

## Corrigido na segunda rodada

| Problema | Onde aparecia | Correção | Teste |
|---|---|---|---|
| A barra fixa de Cancelar e Cadastrar ficava 176 px acima do fim da tela e cobria o fim do formulário mesmo rolado até o fim | Novo veículo ("Documentos e observações"), Novo equipamento | `app/globals.css`: abaixo do lg a barra (`data-barra-acoes`) encosta no fim da área rolável, que já reserva a barra de baixo | `tests/unit/app-gestor-celular-2.test.ts` |
| O X e o número da ficha sob o relógio; "Salvar e continuar" sob a barra de início no fim | ficha da OS (todas as abas e o Editar atividade), ficha do orçamento, fichas sobre a lista (cliente, colaborador, equipamento) | `components/os/ficha/painel-os.tsx`, `components/orcamento/painel-orcamento.tsx` e `components/listagem/painel-sobre-lista.tsx`: área segura no topo e no fim (no computador vale 0; na impressão, sem espaço) | idem |
| Baixar e Fechar da foto ampliada sob o relógio | fotos da OS, do relatório, das despesas, das conversas | `components/ui/lightbox.tsx` | idem |
| "Cancelar" da folha de ações em massa sob a barra de início | Inativar, Reativar e as outras ações em massa de clientes, OS, orçamentos, equipamentos, veículos, colaboradores e QR Codes | `components/acoes-massa/barra.tsx` (no sm+, a janela no meio, igual) | idem |
| Fim das Solicitações sob a barra de início; em tela cheia, topo sob o relógio; X com 28 px | Agenda › Solicitações | `components/calendario/solicitacoes-gaveta.tsx` | idem |
| O funil some: ao lado do período, a faixa dos contadores (Em aberto, Aprovados, Recusados, Total, Aguardando pedido) ficava com 19 px, sem nada à vista nem onde tocar | lista de Orçamentos | `components/orcamento/orcamentos-periodo.tsx`: no celular os contadores descem para a linha de baixo, com rolagem para o lado (como a lista de OS); no computador, igual. O robô passou a acusar "rolagem espremida" | idem |
| X de remover (18 px) e "Tornar responsável" (20 px de altura) | quem executa: nova OS, gerar OS do orçamento, editar atividade | `components/os/seletor-tecnicos.tsx`: 44 px de toque abaixo do lg, sem mudar a altura do chip; mais folga entre as linhas | idem |

## Corrigido na terceira rodada

| Problema | Onde aparecia | Correção | Teste |
|---|---|---|---|
| Com o aparelho deitado (844 px) o título cortava ("Contas a…") ou sumia, e "Imprimir" passava da tela | Contas a pagar e Contas a receber | `components/financeiro/contas-pagar-view.tsx` e `contas-receber-view.tsx`: abaixo do lg o título fica inteiro e os botões descem para a linha de baixo; no computador, igual | `tests/unit/app-gestor-celular-2.test.ts` |
| "Faturar o mês" não aparecia no celular (só do md para cima e fora do Mais opções) | Contas a receber | o item entra no Mais opções do celular, com a mesma permissão do botão | idem; `tests/unit/lista-receber-ui.test.ts` |
| A coluna Descrição (260 px, sem quebrar linha) tomava a tela e os meses ficavam fora | DRE e Visão de caixa | `components/financeiro/dre-view.tsx`: abaixo do sm a coluna fica estreita e quebra linha, como no DRE por centro de custo | `tests/unit/app-gestor-celular-2.test.ts` |
| Com a internet lenta o botão só desligava e girava o ícone; não dizia que estava salvando | botão principal de salvar (Salvar, Cadastrar, Criar, Registrar) | `components/ui/button.tsx`: abaixo do lg, "Salvando…" no lugar do rótulo enquanto espera, e `aria-busy`; o secundário ao lado, as outras ações e o computador, iguais | `tests/unit/botao-salvando.test.ts` |
| A área de toque do ⓘ (44 px) era cortada pela faixa que rola: 9 de 16 pontos de toque caíam no botão | faixa de totais (Contas a pagar e a receber, Extrato, Competência) | `app/globals.css`: no celular a área desce para dentro do card; o ícone fica no mesmo lugar | `tests/unit/app-gestor-celular-2.test.ts` |
| A tabela de cada cliente passava da largura e o card cortava a coluna Valor; o rodapé deixava o "Gerar faturas" fora da tela | Faturar o mês | `components/financeiro/faturar-mes-view.tsx`: abaixo do md o tipo vai para baixo do título, os valores sem largura fixa, e o rodapé quebra linha com o Gerar faturas na largura toda | `tests/unit/app-gestor-celular-2.test.ts` |

## Corrigido na quarta rodada

| Problema | Onde aparecia | Correção | Teste |
|---|---|---|---|
| Título e X sob o relógio; Cancelar e Salvar sob a barra de início | cadastros em tela cheia: Novo PMOC, Novo orçamento e os cadastros do operacional que abrem em tela cheia (a tela cheia entrou na master pelo #1331) | `components/ui/tela-cheia.tsx`: a barra do título soma a área segura do topo (64 px mais o relógio) e o rodapé soma a de baixo; sem rodapé, o fim do corpo soma a de baixo. No computador a área vale 0 | `tests/unit/app-gestor-celular-3.test.ts`, `tests/unit/tela-cheia.test.ts` |
| Título e X do painel "Detalhes da despesa" (e da receita) sob o relógio | Contas a pagar e a receber › abrir uma conta | `components/financeiro/detalhe/painel-detalhe.tsx`: o cabeçalho soma a área segura do topo; o rodapé passa a usar a mesma variável do resto do app (antes lia o `env()` direto, com o mesmo valor no iPhone) | `tests/unit/app-gestor-celular-3.test.ts` |
| O formulário aparecia por trás do cabeçalho fixo (Cancelar, Salvar), sem desfoque | Novo contrato e Editar contrato, no Safari do iOS 17 e anteriores | `app/globals.css`: `-webkit-backdrop-filter` junto do `backdrop-blur` (o CSS gerado não levava o prefixo, que o Safari exigia até a versão 17). O WebKit do robô (26.6, Linux) não desenha desfoque no print: esta parte fica sem print | idem |
| Faixa de 16 px entre a barra do topo e o cabeçalho fixo, por onde o formulário passava ao rolar ("Início da vigência" acima de "Novo contrato") | Novo contrato e Editar contrato, iPhone e Android | `components/forms/contrato-form.tsx`: no celular o cabeçalho sobe os 16 px do `p-4` do `main` (`-top-4`) e gruda rente à barra do topo; do sm para cima, igual | idem |
| Com o "Mais filtros" aberto, o voltar do Android saía da tela (de Contas a receber voltava para a tela anterior) em vez de fechar a lista | Contas a receber e a pagar, Extrato, Medições, conta financeira | `components/listagem/barra-filtros.tsx`: a lista liga o voltar das camadas, como o menu de ações; no computador o voltar das camadas não está ligado | `tests/unit/app-gestor-celular-3.test.ts`; fluxo `voltar-android` do robô |
| Dicas Alt+R, Alt+D e Alt+T no menu Nova, sem teclado no celular | Extrato, Fluxo de caixa, Competência › Nova | `components/financeiro/menu-novo-lancamento.tsx`: as dicas aparecem só do lg para cima; os atalhos continuam | idem |

Prints antes e depois em 390 e 360: `docs/prints/app-gestor-celular/21-` a `26-`. Conferido no computador (1440) depois da correção: dicas Alt à vista, cabeçalho do contrato com `top: 0` e barra da tela cheia com 64 px, sem folga a mais no rodapé.

Correções no robô nesta rodada: o fluxo `voltar-android` conta a lista do "Mais filtros" como camada aberta (ela é um menu, sem `role=dialog`; antes o robô dizia "janela não abriu" e dava ok) e falha quando a camada nem abre; o fluxo `receber` escolhe a conta de recebimento, que passou a ser obrigatória na master (pergunta 7), como o `pagar` já fazia; o `trocar-senha` devolve a senha pelo seed do robô, que precisa do `DATABASE_URL` da base de QA no ambiente.

### Menus testados na quarta rodada

Administradora no iPhone e no Android, e os outros três perfis em cada tela (gestor, financeiro e mínimo, como diz a coluna Perfis). Tudo na base de QA, com o servidor local.

| Tela | Botões e ações | Resultado | O que foi visto |
|---|---|---|---|
| Contratos › Novo contrato | cliente, número, início, item "Manutenção preventiva de split" (R$ 180,00), Salvar | ok (cabeçalho corrigido) | grava e abre a ficha com "Contrato criado."; iPhone e Android |
| Contratos › Reajustes, Relatório de manutenções | abrir, filtros, mês | ok | sem quebra de largura; listas vazias com o aviso de como preencher |
| PMOC › Novo PMOC | nome, cliente, local, datas, Criar PMOC | ok (tela cheia corrigida) | grava e abre na aba Equipamentos, "Rascunho · não publicado"; iPhone e Android |
| Estoque › Lançar (Bomba de dreno compacta) | Entrada, Saída, Ajuste, Lançar outro | ok | entrada recalcula o custo médio certo ((8 × 190,81 + 3 × 125,50) / 11 = 173,00); saída pede o motivo; ajuste volta o saldo a 14 un |
| Estoque › saída maior que o saldo | Saída de 999 com motivo | ok (regra do sistema) | o lançamento é aceito e avisa "o saldo ficou negativo (-982 un) … confira as entradas"; o ajuste seguinte corrige |
| Estoque › Contagens, A separar, A devolver, Notas de compra | abrir, Novo, Filtros | ok | sem quebra de largura |
| Extrato | Nova (Receita, Despesa, Transferência), Relatórios, Exportar, Imprimir, Importar, Mais filtros, busca | ok (dicas Alt corrigidas) | os botões do topo ocupam três linhas no celular (fica; ver Pendente) |
| Extrato › Nova › Transferência | Conta principal → Caixinha robô, R$ 150,00, Salvar | ok | as duas pernas aparecem no extrato (Transferido, Transferência de Entrada) |
| Contas financeiras › Nova conta financeira | assistente na gaveta: tipo, nome, início, saldo inicial | ok | criou "Caixinha robô" com R$ 500,00; a gaveta respeita a área segura |
| Conta financeira › Importar extrato (.OFX) | arquivo com 2 lançamentos (crédito de 150,00 e tarifa de 12,90), Importar | ok | "2 lançamentos do banco entraram em Caixinha robô"; saldo do banco no dia R$ 637,10 e pendente R$ 137,10 |
| Conciliação › Lançamento encontrado | Conciliar | ok | o crédito do banco casou com a transferência; pendentes de 2 para 1 |
| Conciliação › Novo lançamento | descrição, categoria (Pedágio), Conciliar | ok | a tarifa vira despesa; saldo de R$ 800,00 para R$ 787,10 e nenhuma pendência |
| Fluxo de caixa diário e mensal | Diário, Mensal, mês, conta, Exportar, Acessar relatório avançado | ok | gráfico e tabela sem quebra de largura; no diário os rótulos dos cartões de cada dia cortam (ver Pendente) |
| Fluxo de caixa › Análise por categorias | período, conta, Realizado/Previsto, Exportar | ok | sem quebra de largura |
| Faturamento de contratos | Ver faturas, Faturar o mês, competência | ok | lista dos contratos com a cobrança de cada um |
| Notas fiscais › fatura a emitir › Emitir nota | abrir a janela "Emitir NFS-e" e rolar até "Emitir a nota" | ok, só até a confirmação | a janela abre em homologação e lista o que falta (emitente, documento e CEP do cliente, código do serviço e ISS); o botão fica desligado; nada foi enviado |
| Notas recebidas | abrir, NFS-e e NF-e, Abrir Dados fiscais | ok | "Busca automática desligada" com o caminho para ligar |
| Estoque › Relatórios › Giro e curva ABC, Movimentações (entraram na master nesta rodada) | período, classe, tipo, origem, Exportar | ok | a tabela rola para o lado dentro do card, com o nome do produto cortado com reticências; o robô marcou a última linha da lista interna sob a barra de início (lista que rola dentro do card, não é defeito). Os arquivos estão nos PRs #1307 e #1358 |

Perfis nas mesmas telas (endereço digitado e menu Mais):

| Perfil | Abre | Vai para "Sem permissão" |
|---|---|---|
| Administradora | todas as 24 | nenhuma |
| Gestor (operacional) | Estoque (lista, separar, devolver, notas de compra) e PMOC | Contratos, Contagens de estoque e todo o Financeiro |
| Financeiro | Contratos, Estoque (lista e notas de compra, sem o botão Lançar) e todo o Financeiro | Contagens, separar, devolver e PMOC |
| Mínimo | nenhuma | todas |

As gravações também foram tentadas direto pela API com cada perfil: quem não tem a permissão recebe 403 (contrato, transferência e conciliação para o gestor; PMOC e lançamento de estoque para o financeiro; contagem para os dois; tudo para o mínimo).

## Pendente

| Problema | Onde | Motivo de ficar para depois |
|---|---|---|
| Leitor de QR (folha que sobe) sem a área segura | Nova OS › equipamento, execução da atividade | o componente é usado sobretudo pelo app do técnico (outra sessão) |
| Relação de contas: a primeira coluna não fica presa ao rolar para o lado | Relatórios › Relação de contas a receber/pagar | o #1306 já entrou e o arquivo está livre; fica para a rodada dos relatórios, porque a tabela tem vários níveis em colunas (a do segundo nível com 288 px) e prender só a primeira não basta |
| Itens da fatura: Unitário e Total só aparecem rolando para o lado | detalhe da fatura | o arquivo (`medicao-documento.tsx`) está no PR #1325 |
| "Voltar à OS" e "Imprimir / PDF" sob o relógio | relatório da OS (`/ordens/[id]/relatorio`) | a página está no PR #1325 (o #1312 já entrou) |
| Rótulos dos cartões de cada dia cortados ("Transferências (en…", "(sa…") | Fluxo de caixa diário, no celular | o arquivo (`fluxo-diario-view.tsx`) está no PR #1284 (outra sessão) |
| Botões do topo do Extrato em três linhas (Nova e Relatórios; Exportar e Imprimir; Importar) | Extrato, no celular | `extrato-view.tsx` está em vários PRs abertos; caberia num menu "Mais opções", como em Contas a receber |
| Erro de hidratação (React #418) intermitente no Android, cada vez numa tela (Painel, ART, Custo de pessoal, conta financeira) | várias | não se repete ao abrir a tela de novo, nem no fuso de São Paulo, UTC ou Tóquio; falta pegar a mensagem completa no servidor de desenvolvimento |

Conferido no aparelho depois da correção e retirado da lista: as telas de configurações abrem na gaveta comum e o Salvar fica acima da barra de início; o painel "Montar equipes" rola inteiro com o topo e o rodapé à vista; a ajuda do Horário comercial abre abaixo do relógio; Equipes, Desempenho, Portal do cliente e Retornos mostram o fim inteiro, com o Salvar acima da barra de início (o robô marcava itens de listas internas).

Permissões conferidas no aparelho: cada item do Mais abre a tela, sem cair em "Sem permissão" (gestor 15 itens, financeiro 17, mínimo 5); o mínimo vai para "Sem permissão" em 154 de 160 endereços digitados e abre só Painel, Pendências, Frivo IA, Instalar e Meu perfil. Trocar a senha: a nova entra e a senha sem número é recusada com aviso. Pedido de compra e Novo envio de documentação têm o botão no fim ("Solicitar compra", "Continuar"), acima da barra de baixo.

Tabelas largas conferidas no aparelho: DRE por centro de custo, Baixas, Posição de contas, Situação dos contratos e dos orçamentos, Análise por centro e Categorias por mês rolam para o lado com a primeira coluna presa (dá para ler de quem é cada linha); ficam assim.

Falsos positivos do robô, conferidos: os ícones de ajuda (ⓘ, componente `Dica`) desenham 18 px, mas têm área de toque invisível de 44 px em volta (medida ponto a ponto em 8 telas: só a da faixa de totais era cortada, corrigida acima); o "fora da tela" nos Filtros de Orçamentos é um item da lista interna do filtro, escondido pela rolagem dela.

Correções no robô nesta rodada: no Android a área segura do topo é 0 (o app instalado começa abaixo da barra de status; antes ele acusava o topo inteiro); relógio e barra de início contam só a parte visível do elemento (itens de listas internas que a rolagem esconde não contam); campo dentro de seção recolhida não conta (o "dd/mm/aaaa" de Novo equipamento).

Ruído do robô (não é defeito): no WebKit, "Fetch API cannot load … due to access control checks" e "Failed to fetch RSC payload" são pré-carregamentos cancelados pela própria navegação do robô.

## Telas

Colunas de perfil: administradora, gestor, financeiro, mínimo (✓ abre, — sem permissão, · não visitada). Botões: menus de três pontos e janelas que o robô abriu na tela. Na coluna do resultado, "(toque < 44 px)" marca botões menores que 44 px (fora os ícones de ajuda).

| Tela | Perfis | Menus e janelas abertos | Resultado | Pendente |
|---|---|---|---|---|
| `/admissoes` | ✓ — — — | Filtros, Novo | corrigido (toque < 44 px) |  |
| `/anotacoes` | — — — — | — | ok |  |
| `/arts` | ✓ ✓ ✓ — | Mais ações, Filtros, Novo | corrigido (toque < 44 px) |  |
| `/atendimento` | ✓ — — — | — | corrigido (toque < 44 px) |  |
| `/atividades` | ✓ ✓ ✓ — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/calendario` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/clientes` | ✓ ✓ ✓ — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/clientes/[id]` | ✓ ✓ ✓ · | Novo, Novo, Adicionar etiquetas | ok (toque < 44 px) |  |
| `/clientes/[id]/editar` | ✓ ✓ · · | — | corrigido (toque < 44 px) |  |
| `/clientes/novo` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/colaboradores` | ✓ ✓ — — | Mais ações, Filtros, Novo | corrigido (toque < 44 px) |  |
| `/colaboradores/[id]/editar` | ✓ ✓ · · | — | pendente (toque < 44 px) | sob-barra-iphone: Data de nascimento (iphone); sob-barra-iphone: Abrir calendário (iphone) |
| `/colaboradores/novo` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/compras/pedidos` | ✓ — ✓ — | Filtros | corrigido (toque < 44 px) |  |
| `/compras/pedidos/novo` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/configuracoes` | ✓ ✓ ✓ — | — | corrigido (toque < 44 px) |  |
| `/configuracoes/admissao` | ✓ ✓ ✓ — | App do colaborador O que o técnico vê e , Cargos Cargo do funcionário (usado no Cu, Faturar o mês Dia de corte e a geração a | corrigido (toque < 44 px) |  |
| `/configuracoes/cargos` | ✓ — — — | App do colaborador O que o técnico vê e , Cargos Cargo do funcionário (usado no Cu | corrigido (toque < 44 px) |  |
| `/configuracoes/categorias-produto` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/checklists-veiculo` | ✓ ✓ — — | Novo modelo | corrigido (toque < 44 px) |  |
| `/configuracoes/classificacoes` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/conta` | ✓ — — — | Dados da empresa Razão social, CNPJ, end | corrigido (toque < 44 px) |  |
| `/configuracoes/contador` | ✓ — — — | Usuários Pessoas com acesso ao sistema, Perfis de acesso Permissões de cada perf | corrigido (toque < 44 px) |  |
| `/configuracoes/dados-fiscais` | ✓ ✓ ✓ — | Orçamentos e propostas Validade, garanti, Comissões Regras de comissão do vendedor, Faturar o mês Dia de corte e a geração a, Dados fiscais (NFS-e) Emitente de NFS-e: | pendente (toque < 44 px) | sob-barra-iphone: Nenhum Microempresa municipal Estimativa Sociedade de profis (iphone) |
| `/configuracoes/email` | ✓ — — — | Portal do cliente Tipos de problema, apa, E-mail transacional Envio de e-mails aut | pendente (toque < 44 px) | sob-barra-iphone: Ajuda: Enviar boleto ao emitir (iphone); sob-barra-iphone: base em 837px (tela 844, área segura 34px) (iphone) |
| `/configuracoes/email/templates` | ✓ — — — | Portal do cliente Tipos de problema, apa, E-mail transacional Envio de e-mails aut | corrigido (toque < 44 px) |  |
| `/configuracoes/financeiras` | ✓ — — — | Orçamentos e propostas Validade, garanti | corrigido (toque < 44 px) |  |
| `/configuracoes/financeiro/categorias` | ✓ — — — | Orçamentos e propostas Validade, garanti, Comissões Regras de comissão do vendedor | corrigido (toque < 44 px) |  |
| `/configuracoes/financeiro/centros-custo` | ✓ — — — | Orçamentos e propostas Validade, garanti, Comissões Regras de comissão do vendedor | corrigido (toque < 44 px) |  |
| `/configuracoes/formularios` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/formularios-por-tipo` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/frivo-ia` | ✓ — — — | Dados da empresa Razão social, CNPJ, end | corrigido (toque < 44 px) |  |
| `/configuracoes/horario-comercial` | ✓ — — — | Dados da empresa Razão social, CNPJ, end, Horário comercial Dias e horas de expedi | pendente (toque < 44 px) | sob-barra-iphone: Restaurar padrão (iphone); sob-barra-iphone: Salvar (iphone) |
| `/configuracoes/impressao-os` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | pendente (toque < 44 px) | sob-barra-iphone: Ajuda: Horários e duração (android) |
| `/configuracoes/integracoes/inter` | ✓ — — — | Orçamentos e propostas Validade, garanti, Comissões Regras de comissão do vendedor | corrigido (toque < 44 px) |  |
| `/configuracoes/kits-material` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/marcadores` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/modelos-documento` | ✓ ✓ ✓ — | App do colaborador O que o técnico vê e , Cargos Cargo do funcionário (usado no Cu, Faturar o mês Dia de corte e a geração a | corrigido (toque < 44 px) |  |
| `/configuracoes/motivos-pausa` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | pendente (toque < 44 px) | erro-hidratacao: React #418 (HTML) (android) |
| `/configuracoes/nfe-produto` | ✓ ✓ ✓ — | Orçamentos e propostas Validade, garanti, Comissões Regras de comissão do vendedor, Faturar o mês Dia de corte e a geração a, Dados fiscais (NFS-e) Emitente de NFS-e: | pendente (toque < 44 px) | sob-barra-iphone: Ações de Remessa para conserto (iphone); erro-hidratacao: React #418 (HTML) (android) |
| `/configuracoes/numeracao` | ✓ — — — | Dados da empresa Razão social, CNPJ, end, Horário comercial Dias e horas de expedi | pendente (toque < 44 px) | sob-barra-iphone: Ajuda: Medição / Fatura (iphone) |
| `/configuracoes/operacionais` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz | corrigido (toque < 44 px) |  |
| `/configuracoes/orcamento` | ✓ — — — | Orçamentos e propostas Validade, garanti, Comissões Regras de comissão do vendedor | pendente (toque < 44 px) | sob-barra-iphone: Ajuda: Não incluso (iphone) |
| `/configuracoes/perfis` | ✓ — — — | Usuários Pessoas com acesso ao sistema, Perfis de acesso Permissões de cada perf | corrigido (toque < 44 px) |  |
| `/configuracoes/portal` | ✓ — — — | Portal do cliente Tipos de problema, apa, E-mail transacional Envio de e-mails aut | corrigido (toque < 44 px) |  |
| `/configuracoes/prazos` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/produtos` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/qr-code` | ✓ — — — | Portal do cliente Tipos de problema, apa, E-mail transacional Envio de e-mails aut | corrigido (toque < 44 px) |  |
| `/configuracoes/retornos` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/servicos` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | pendente (toque < 44 px) | sob-barra-iphone: Ações de Manutenção preventiva de split |
| `/configuracoes/tabelas-preco` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/termos` | ✓ — — — | Orçamentos e propostas Validade, garanti | corrigido (toque < 44 px) |  |
| `/configuracoes/tipos-equipamento` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/tipos-os` | ✓ — — — | Tipos de OS Cada tipo de OS com seu praz, Formulários Checklists e formulários pre | corrigido (toque < 44 px) |  |
| `/configuracoes/usuarios` | ✓ — — — | Usuários Pessoas com acesso ao sistema, Perfis de acesso Permissões de cada perf | corrigido (toque < 44 px) |  |
| `/configuracoes/whatsapp` | ✓ ✓ ✓ — | Portal do cliente Tipos de problema, apa, Faturar o mês Dia de corte e a geração a | corrigido (toque < 44 px) |  |
| `/contratos` | ✓ — ✓ — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/contratos/[id]` | ✓ · ✓ · | — | pendente (toque < 44 px) | tabela-no-celular: Serviço, Detalhes, Quantidade, Valor unitário (R$), Subtotal (R$) |
| `/contratos/[id]/editar` | ✓ · ✓ · | Mais opções | corrigido (toque < 44 px) |  |
| `/contratos/novo` | ✓ — ✓ — | Mais opções | corrigido (toque < 44 px) |  |
| `/contratos/reajustes` | ✓ — ✓ — | Mais ações | corrigido (toque < 44 px) |  |
| `/contratos/relatorio` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/conversas` | ✓ ✓ ✓ — | — | corrigido (toque < 44 px) |  |
| `/dashboard` | ✓ ✓ ✓ ✓ | Novo | corrigido (toque < 44 px) |  |
| `/desempenho` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/desempenho/colaborador/[id]` | ✓ ✓ · · | — | corrigido (toque < 44 px) |  |
| `/desempenho/configuracao` | ✓ — — — | Novo grupo do ranking | corrigido (toque < 44 px) |  |
| `/desempenho/fechamento` | ✓ — — — | — | corrigido (toque < 44 px) |  |
| `/desempenho/premiacoes` | ✓ ✓ — — | Nova premiação | corrigido (toque < 44 px) |  |
| `/desempenho/revisao` | ✓ — — — | — | corrigido (toque < 44 px) |  |
| `/documentacao-equipe` | ✓ — — — | Filtros | corrigido (toque < 44 px) |  |
| `/documentacao-equipe/novo` | ✓ — — — | — | corrigido (toque < 44 px) |  |
| `/documentos-empresa` | — — — — | — | ok |  |
| `/equipamentos` | ✓ ✓ — — | Mais ações, Outros jeitos de novo equipamento, Filtros | corrigido (toque < 44 px) |  |
| `/equipamentos/[id]` | ✓ ✓ · · | — | ok (toque < 44 px) |  |
| `/equipamentos/[id]/editar` | ✓ ✓ · · | — | corrigido (toque < 44 px) |  |
| `/equipamentos/conferir` | ✓ ✓ — — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/equipamentos/novo` | ✓ ✓ — — | — | pendente (toque < 44 px) | coberto-pela-barra: dd/mm/aaaa; coberto-pela-barra: Abrir calendário |
| `/equipamentos/novo/foto` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/equipes` | ✓ ✓ — — | Mais ações, Filtros, Novo | pendente (toque < 44 px) | sob-barra-iphone: TB Thiago Barros Técnico em refrigeração Equipe Corretiva (iphone); sob-barra-iphone: Adicionar Thiago Barros a uma equipe (android); sob-barra-iphone: TB Thiago Barros Técnico em refrigeração (iphone) |
| `/equipes/[id]/editar` | ✓ ✓ · · | — | corrigido (toque < 44 px) |  |
| `/equipes/app-colaborador` | ✓ ✓ ✓ — | App do colaborador O que o técnico vê e , Cargos Cargo do funcionário (usado no Cu, Faturar o mês Dia de corte e a geração a | pendente (toque < 44 px) | sob-barra-iphone: base em 813px (tela 844, área segura 34px) (iphone) |
| `/equipes/app-colaborador/metricas` | ✓ — — — | — | corrigido (toque < 44 px) |  |
| `/equipes/montador` | ✓ ✓ — — | Mais ações, Filtros, Novo | pendente (toque < 44 px) | sob-barra-iphone: TB Thiago Barros Técnico em refrigeração Equipe Corretiva (iphone); sob-barra-iphone: Adicionar Thiago Barros a uma equipe (android); sob-barra-iphone: TB Thiago Barros Técnico em refrigeração (iphone) |
| `/equipes/novo` | ✓ ✓ — — | Mais ações, Filtros, Novo, Mais ações | pendente (toque < 44 px) | sob-barra-iphone: TB Thiago Barros Técnico em refrigeração Equipe Corretiva (iphone); sob-barra-iphone: Adicionar Thiago Barros a uma equipe (android); sob-barra-iphone: TB Thiago Barros Técnico em refrigeração (iphone) |
| `/estoque` | ✓ ✓ ✓ — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/estoque/[id]` | ✓ ✓ ✓ · | Mais filtros | pendente (toque < 44 px) | erro-hidratacao: React #418 (HTML) (android) |
| `/estoque/contagens` | ✓ — — — | Novo | corrigido (toque < 44 px) |  |
| `/estoque/devolucao` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/estoque/notas` | ✓ ✓ ✓ — | Filtros, Novo | corrigido (toque < 44 px) |  |
| `/estoque/separacao` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/financeiro` | ✓ — ✓ — | Novo | corrigido (toque < 44 px) |  |
| `/financeiro/categorias` | ✓ — ✓ — | Cadastrar | corrigido (toque < 44 px) |  |
| `/financeiro/centros-custo` | ✓ — ✓ — | Novo centro de custo | corrigido (toque < 44 px) |  |
| `/financeiro/competencia` | ✓ — ✓ — | Nova, Relatórios, Importar, Mais filtros, Ações do lançamento | corrigido (toque < 44 px) |  |
| `/financeiro/contas-bancarias` | ✓ — ✓ — | Nova conta financeira | corrigido (toque < 44 px) |  |
| `/financeiro/contas-financeiras` | ✓ — ✓ — | Nova conta financeira | corrigido (toque < 44 px) |  |
| `/financeiro/contas-financeiras/[id]` | ✓ · ✓ · | Ações da conta, Nova, Relatórios, Importar, Mais filtros, Ações do lançamento | corrigido (toque < 44 px) |  |
| `/financeiro/contas-pagar` | ✓ — ✓ — | Mais opções, Mais filtros, Ações da conta VQA-5PSO-21, Ações da conta VQA-5PSO-111, Ações da conta VQA-5PSO-19, Ações da conta VQA-5PSO-109 | corrigido (toque < 44 px) |  |
| `/financeiro/contas-pagar/[id]` | ✓ · ✓ · | Mais filtros, Ações da conta VQA-5PSO-21, Ações da conta VQA-5PSO-111, Ações da conta VQA-5PSO-19, Ações da conta VQA-5PSO-109, Ações da conta VQA-5PSO-199 | corrigido (toque < 44 px) |  |
| `/financeiro/contas-pagar/duplicadas` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/contas-pagar/importar` | ✓ — ✓ — | — | pendente (toque < 44 px) | texto-longo: A planilha só lança despesas novas. A que já existe (mesmo f |
| `/financeiro/contas-pagar/nova` | ✓ — ✓ — | Mais opções de salvar | corrigido (toque < 44 px) |  |
| `/financeiro/contas-receber` | ✓ — ✓ — | Nova receita, Mais opções, Mais filtros, Mais ações | corrigido (toque < 44 px) |  |
| `/financeiro/contas-receber/importar` | ✓ — ✓ — | — | pendente (toque < 44 px) | texto-longo: A planilha só lança receitas novas. A que já existe (mesmo c |
| `/financeiro/contas-receber/nova` | ✓ — ✓ — | Mais opções de salvar | corrigido (toque < 44 px) |  |
| `/financeiro/custo-pessoal` | ✓ — ✓ — | Mais ações do fechamento | corrigido (toque < 44 px) |  |
| `/financeiro/custo-pessoal/colaborador` | ✓ — ✓ — | Mais ações do fechamento | corrigido (toque < 44 px) |  |
| `/financeiro/custo-pessoal/colaborador/[id]` | ✓ · ✓ · | — | corrigido (toque < 44 px) |  |
| `/financeiro/custo-pessoal/encargos` | ✓ — ✓ — | Ações de CLT (padrão), Ações de PJ (padrão), Ações de Diarista (padrão), Ações de Autônomo (padrão), Novo modelo de encargos | corrigido (toque < 44 px) |  |
| `/financeiro/custo-pessoal/importar` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/despesas-campo` | ✓ — ✓ — | Configurar despesas de campo, Mais filtros | corrigido (toque < 44 px) |  |
| `/financeiro/extrato` | ✓ — ✓ — | Nova, Relatórios, Importar, Mais filtros, Ações do lançamento | corrigido (toque < 44 px) |  |
| `/financeiro/faturamento-contratos` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/faturar` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/faturas` | ✓ — ✓ — | Mais filtros | corrigido (toque < 44 px) |  |
| `/financeiro/faturas/nova` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/fiscal` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/fluxo-caixa` | ✓ — ✓ — | Acessar relatório avançado, Exportar | corrigido (toque < 44 px) |  |
| `/financeiro/fluxo-caixa/categorias` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/fornecedores` | ✓ — ✓ — | Ações de Associação Beneficente dos Func, Novo fornecedor | corrigido (toque < 44 px) |  |
| `/financeiro/historico` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/medicoes` | ✓ — ✓ — | Nova receita, Mais opções, Mais filtros | corrigido (toque < 44 px) |  |
| `/financeiro/notas-fiscais` | ✓ — ✓ — | Mais filtros | corrigido (toque < 44 px) |  |
| `/financeiro/notas-recebidas` | ✓ — ✓ — | Filtros | corrigido (toque < 44 px) |  |
| `/financeiro/relatorios` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/relatorios/baixas` | ✓ — ✓ — | Exportar | pendente (toque < 44 px) | tabela-no-celular: Conta, Baixas, Valor da parcela, Juros, Multa; tabela-no-celular: Data, Cliente e descrição, Conta, Forma, Valor da parcela |
| `/financeiro/relatorios/dre` | ✓ — ✓ — | Expandir ou recolher | pendente (toque < 44 px) | tabela-no-celular: Descrição, jan/2026, fev/2026, mar/2026, abr/2026 |
| `/financeiro/relatorios/dre-centro-custo` | ✓ — ✓ — | Exportar, Expandir ou recolher | pendente (toque < 44 px) | tabela-no-celular: Centro de custo, Receita líquida, Custos, Lucro bruto, Margem bruta; tabela-no-celular: Descrição, Sem centro de custo, Total, 01 (+) Receita bruta, 02 (−) De |
| `/financeiro/relatorios/inadimplentes` | ✓ — ✓ — | Ações de Clínica Vitta | corrigido (toque < 44 px) |  |
| `/financeiro/relatorios/margem` | ✓ — ✓ — | Exportar | corrigido (toque < 44 px) |  |
| `/financeiro/relatorios/relacao-contas` | ✓ — ✓ — | Exportar | pendente (toque < 44 px) | tabela-no-celular: Data de vencimento, Valor em aberto, Valor a vencer, Valor vencendo ho |
| `/financeiro/relatorios/retencoes` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/financeiro/relatorios/visao-de-caixa` | ✓ — ✓ — | Expandir ou recolher | pendente (toque < 44 px) | tabela-no-celular: Descrição, jan/2026, fev/2026, mar/2026, abr/2026 |
| `/frivo-ia` | ✓ ✓ ✓ ✓ | — | corrigido (toque < 44 px) |  |
| `/inicio` | ✓ ✓ ✓ ✓ | Novo | corrigido (toque < 44 px) |  |
| `/instalar` | ✓ ✓ ✓ ✓ | — | corrigido (toque < 44 px) |  |
| `/leads-site` | — — — — | — | ok |  |
| `/licitacoes` | — — — — | — | ok |  |
| `/linha-do-tempo` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/mapa` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/ocorrencias` | ✓ ✓ — — | Filtros, Novo | corrigido (toque < 44 px) |  |
| `/orcamentos` | ✓ — ✓ — | Filtros, Mais ações, Filtros | pendente (toque < 44 px) | menu-fora-da-tela: Filtros › Marina Duarte |
| `/orcamentos/[id]` | ✓ · ✓ · | Mais ações, Mais ações, Adicionar | pendente (toque < 44 px) | sob-barra-iphone: base em 815px (tela 844, área segura 34px) (iphone) |
| `/orcamentos/[id]/editar` | ✓ · ✓ · | — | pendente (toque < 44 px) | coberto-pela-barra: on (iphone) |
| `/orcamentos/novo` | ✓ — ✓ — | — | corrigido (toque < 44 px) |  |
| `/ordens` | ✓ ✓ ✓ — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/ordens/[id]` | ✓ ✓ ✓ · | Mais opções, Mais opções | corrigido (toque < 44 px) |  |
| `/ordens/[id]/relatorio` | ✓ ✓ ✓ · | — | corrigido (toque < 44 px) |  |
| `/ordens/conferir-materiais` | ✓ ✓ ✓ — | Mais ações, Filtros | pendente (toque < 44 px) | erro-hidratacao: React #418 (HTML) (android) |
| `/ordens/cumprimento` | ✓ ✓ ✓ — | Mais ações, Filtros | pendente (toque < 44 px) | texto-longo: Causa do cliente O prazo não foi atendido por uma causa do c |
| `/ordens/etapas` | ✓ ✓ ✓ — | Filtros | corrigido (toque < 44 px) |  |
| `/ordens/nova` | ✓ ✓ ✓ — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/pendencias` | ✓ ✓ ✓ ✓ | — | corrigido (toque < 44 px) |  |
| `/perfil` | ✓ ✓ ✓ ✓ | — | corrigido (toque < 44 px) |  |
| `/perfis-acesso` | ✓ ✓ ✓ — | Usuários Pessoas com acesso ao sistema, Perfis de acesso Permissões de cada perf, Faturar o mês Dia de corte e a geração a | corrigido (toque < 44 px) |  |
| `/pmoc` | ✓ ✓ — — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/pmoc/[id]` | ✓ ✓ · · | Mais ações do plano | corrigido (toque < 44 px) |  |
| `/pmoc/novo` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/prazos` | ✓ ✓ ✓ — | Mais ações, Filtros 1 | corrigido (toque < 44 px) |  |
| `/projetos` | ✓ — — — | Filtros, Novo, Nova obra | corrigido (toque < 44 px) |  |
| `/qrcodes` | ✓ ✓ — — | Filtros, Novo | corrigido (toque < 44 px) |  |
| `/retornos` | ✓ ✓ — — | — | pendente (toque < 44 px) | erro-hidratacao: React #418 (HTML) (android) |
| `/retornos/confirmar` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/sem-permissao` | — — — — | — | ok |  |
| `/tecnicos` | ✓ ✓ — — | Mais ações, Filtros, Novo | corrigido (toque < 44 px) |  |
| `/tecnicos/novo` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/veiculos` | ✓ ✓ — — | Mais ações, Filtros | corrigido (toque < 44 px) |  |
| `/veiculos/[id]/editar` | ✓ ✓ · · | — | corrigido (toque < 44 px) |  |
| `/veiculos/checklist` | ✓ ✓ — — | — | corrigido (toque < 44 px) |  |
| `/veiculos/novo` | ✓ ✓ — — | — | pendente (toque < 44 px) | coberto-pela-barra: base em 763px, barra de baixo em 756px (iphone); coberto-pela-barra: base em 885px, barra de baixo em 756px (iphone); coberto-pela-barra: base em 841px, barra de baixo em 746px (android) |

## Corrigido na quinta rodada (relatórios e painel do financeiro)

O que ficou diferente do computador ou do Conta Azul, com a decisão de cada ponto, está em
`docs/financeiro/diferencas-celular.md`.

| Problema | Onde aparecia | Correção | Teste |
|---|---|---|---|
| Os meses não apareciam: a coluna presa tomava 323 dos 346 px. Sem Tela cheia, e o cabeçalho sumia ao rolar | DRE, Visão de caixa, DRE por centro de custo, Fluxo de caixa mensal, Categorias por mês, Posição de contas, Vendas por cliente | `components/relatorios/quadro-relatorio.tsx`: tabela única, rolagem dentro dela, cabeçalho e primeira coluna presos, Recolher e Tela cheia (sai no Sair, no voltar do aparelho e no Esc) | `tests/unit/app-gestor-celular-4.test.ts` |
| Tela cheia sem efeito no iPhone, primeira coluna solta, lista da engrenagem fora da tela | Relação de contas | `components/financeiro/relacao-contas-view.tsx` | idem |
| Valor de nove dígitos passava da borda do cartão | Painel financeiro, Análise de inadimplentes, resumo dos relatórios | `components/ui/valor-que-cabe.tsx`: a letra diminui até caber | idem |
| Exportar do menu Mais opções não baixava nada (fechar o menu volta o histórico e cancelava o download) | Contas a receber, Contas a pagar, Extrato | `baixarPeloLink` em `lib/baixar-cliente.ts`; os outros Exportar do financeiro também passam a baixar por link | idem |
| Rótulos cortados nos cartões do dia | Fluxo de caixa diário | uma linha por valor, só os que têm valor | idem |
| Botões do topo em três linhas | Extrato | Nova à vista, o resto no menu Mais opções | idem |
| Descrição, categoria, cliente e serviço cortados | cartões do Extrato e da Competência, Análise de inadimplentes, Atividades do dia, Equipe hoje | o texto quebra a linha no celular | idem |
| Voltar e Imprimir embaixo do relógio | relatório da OS, recibo, proposta de licitação | `app/(impressao)/layout.tsx`: área segura no topo | idem |

Prints antes e depois em 390: `docs/prints/app-gestor-celular/27-` a `39-`. Esta rodada resolve quatro linhas dos
pendentes: tabela larga no celular (nos relatórios de vários meses), Relação de contas, rótulos do Fluxo de caixa diário
e topo do Extrato. Resolve também o relatório da OS sob o relógio.

Pendente novo: o botão Tela cheia do Mapa não faz nada no iPhone, porque usa a tela cheia do navegador, que o aparelho
não tem. A correção é a mesma da Relação de contas.

### Relatórios e painel testados na quinta rodada

Administradora, gestor, financeiro e mínimo, no iPhone (390) e no Android (360).

| Tela | Administradora e financeiro | Gestor e mínimo | Resultado |
|---|---|---|---|
| Painel do início | abre | abre (o mínimo, sem os blocos) | corrigido |
| Painel financeiro | abre | sem permissão | corrigido |
| DRE, Visão de caixa, DRE por centro de custo | Recolher, Expandir, Tela cheia, Sair, voltar, Exportar | sem permissão | corrigido |
| Fluxo de caixa mensal e diário | os mesmos, no mensal; cartões por dia, no diário | sem permissão | corrigido |
| Relação de contas | filtros, engrenagem, expandir, Tela cheia, Exportar | sem permissão | corrigido |
| Posição de contas, Vendas por cliente, Categorias por mês | Tela cheia, Sair, voltar, Exportar | sem permissão | corrigido |
| Análise de inadimplentes | abas, cartões, Exportar | sem permissão | corrigido |
| Extrato | Nova, Mais opções, Exportar, Imprimir | sem permissão | corrigido |

## Corrigido na sexta rodada (itens "Corrigir" e o Frivo como aplicativo)

A comparação com o aplicativo do Conta Azul, item a item, está em `docs/financeiro/diferencas-aplicativo.md`.

| Problema | Onde aparecia | Correção | Teste |
|---|---|---|---|
| Não havia como ordenar nem selecionar a página nos cartões | todas as listas com `TabelaPro` | `components/listagem/barra-cartoes.tsx`: os dois acima dos cartões, com a regra da tabela | `tests/unit/app-gestor-celular-5.test.ts` |
| Relatórios sem Tela cheia | Margem, Vendas por vendedor, Situação dos contratos e dos orçamentos, Análise por centros, Baixas | o quadro comum (`useQuadroRelatorio`) | idem |
| Texto cortado ou situação escondida | Retenções, Análise por categorias, Custo de pessoal, Despesas duplicadas, Atividades do dia, inadimplentes | o texto quebra a linha, e a situação aparece | idem |
| Um PDF ou uma foto do celular não ia direto para o Frivo | Compartilhar do Android | `/compartilhar` (Arquivo recebido): um toque manda à fila de Importações ou abre a Nova despesa | `tests/unit/aplicativo-celular.test.ts` |
| A foto da câmera ia no tamanho original e, acima de 4,5 MB, não subia: a política de segurança do site recusava a redução | Ler documento, chat da Frivo IA e Compartilhar | `corpoDaLeitura` sem `fetch` da imagem embutida | `tests/unit/ler-documento-foto-csp.test.ts` |
| A tela Importações envia a foto sem reduzir (pendente, o arquivo está no #1473) | Importações › Enviar | pendente | |
| Segurar o ícone não mostrava nada, e o Android recortava ou pintava mal o ícone | tela inicial do Android | atalhos e ícones novos no manifesto (`scripts/gen-pwa-icons.mjs`) | idem |
| Pagamento recebido e conta que vence não avisavam no celular | avisos do aparelho | dois tipos novos em Meu perfil, uma vez por recebimento e uma vez por dia | `tests/unit/avisos-uma-vez-pg.test.ts` |
| O iPhone não mostrava como instalar, e o relógio branco sumia no topo branco | Frivo no iPhone | faixa Como instalar, e faixa na cor do Frivo atrás do relógio | `tests/unit/aplicativo-celular.test.ts` |
| Criar algo pedia entrar na lista antes | menu Mais | Novo, com o que a pessoa pode criar | `tests/unit/novo-celular.test.ts` |

Prints em 390 e 360: `docs/prints/app-gestor-celular/40-` a `50-`.

## Corrigido na sétima rodada (um dia do dono)

Onze tarefas de um dia, com internet lenta, em toques e segundos: `docs/app-gestor/um-dia-do-dono.md`.

| Problema | Onde aparecia | Correção | Resultado |
|---|---|---|---|
| Saldo abaixo de A receber e A pagar | Painel financeiro | o saldo é o primeiro quadro no celular | corrigido |
| Equipe hoje seis rolagens abaixo | Painel | vem logo depois de Precisa da sua atenção; Sua semana fica no fim | corrigido |
| Resumo do dia escondido em Preferências | Painel | botão Resumo de hoje, com as mesmas linhas | corrigido |
| Cliente aprovou só em Mais ações | Orçamento enviado | botão no rodapé, com os contatos do cliente | corrigido |
| Linhas vazias em volta dos três pontos e da caixa de marcar | Despesas de campo | os dois na linha do texto | corrigido |
| Painel do Ler documento cortado à esquerda | Nova despesa e Nova receita | o painel ocupa a largura da tela | corrigido |
| Conta por foto pedia abrir a Nova despesa antes | menu Mais › Novo | Conta por foto, com a Frivo IA ligada | corrigido |
| Receber e cobrar só pelos três pontos | Contas a receber | botões no cartão da conta vencida ou que vence hoje | corrigido |
| Título espremido e botões desiguais | OS › Conferir o que foi lançado em campo | título e botões na largura toda | corrigido |
| Trocar a visita para amanhã pedia o calendário | Agenda › Editar a OS | Hoje e Amanhã abaixo da data | corrigido |
| Borda do cartão cortada pela caixa de marcar | Ordens de serviço | a caixa não cobre mais a borda | corrigido |
| Selo de garantia atrás dos botões | topo da OS | o selo quebra a linha | corrigido |
| Aviso Status ajustado à mão espremido | topo da OS | o texto ocupa a largura, e o botão desce | corrigido |
| Nota de uma OS em seis toques | sino › OS a conferir | pendente: tirar a confirmação da fatura é decisão do dono | pendente |

Prints em 390: `docs/prints/app-gestor-celular/51-` a `59-`.

## Corrigido na oitava rodada (o dono e o supervisor, 390 e 360)

Toques de cada tarefa e comparação com o Conta Azul: `docs/app-gestor/um-dia-do-dono.md`, segunda medição.

| Problema | Onde aparecia | Correção | Resultado |
|---|---|---|---|
| Campo da resposta e Enviar atrás da barra de baixo | Atendimento e Conversas | a conversa ocupa o espaço livre | corrigido |
| Assumir só com ícone | Atendimento | botão com o nome | corrigido |
| Painel do contato sob o relógio e a barra de início | Atendimento | respeita as duas barras | corrigido |
| Trocar o técnico só dentro da OS | Agenda | Trocar técnico na gaveta da visita | corrigido |
| Equipe hoje em tabela | Painel | um cartão por técnico | corrigido |
| Três linhas de botões antes do mapa | Mapa | Filtrar, três pontos e Nova na linha do título | corrigido |
| Solicitações por cima do painel do sino | Agenda | fica abaixo do painel | corrigido |
| Pendências a mais um toque | sino | abre em Pendências sem notificação nova | corrigido |
| Conta por foto só no menu Mais | ⊕ do topo | mesma ação no ⊕ | corrigido |
| Toque menor que 44 px | peças comuns do escritório | regra única abaixo de 1024 px | corrigido |
| Botões do topo em três linhas | Contas a receber, Contas a pagar | título, três pontos e Nova numa linha | corrigido |
| Até oito botões empilhados | Pedido de compra | um botão principal e três pontos | corrigido |
| Menos separado do valor e dois botões empilhados | Contas financeiras | o saldo não quebra; Nova e três pontos | corrigido |
| Topo da conta com uma tela de altura | Conta financeira, Conciliação | Conta e Ações na mesma linha, saldos em duas colunas, lote só com algo marcado | corrigido |
| Quatro linhas antes do primeiro número | todos os relatórios | título e três pontos | corrigido |
| Tabela aberta em janeiro | DRE | abre no mês de hoje | corrigido |

Prints em 390: `docs/prints/app-gestor-celular/60-` a `66-`.

## Corrigido na nona rodada (o encarregado, 390 e 360): acesso do perfil Supervisor

| Problema | Onde aparecia | Correção | Resultado |
|---|---|---|---|
| Reabrir OS concluída não existia para o Supervisor | OS, Mais opções | permissão "Reabrir OS" no perfil padrão | corrigido |
| Despesa de campo sem quem aprovasse na equipe | sino, Despesas de campo, OS | permissão nova "Aprovar despesas de campo", desligada em todo perfil pronto, também no Supervisor (o dono liga em Perfis de acesso); quem aprova só por ela não aprova a própria | corrigido |
| PIX, banco, PIS, CTPS e filiação na resposta da API | ficha do colaborador | corrigido no #1770, que atende também o Supervisor | corrigido no #1770 |
| Volta "Relatórios" caía em "sem permissão" | Giro ABC e Movimentações do estoque | leva à lista de relatórios que o perfil abre | corrigido |
| Exportar para o Excel respondia "sem permissão" | Colaboradores, Mais ações | some para quem não vê CPF, RG e documentos | corrigido |
| Lista de categorias vazia ao aprovar | Despesas de campo | some para quem não vê o financeiro | corrigido |

Prints em 390: `docs/prints/app-gestor-celular/67-` e `68-`.

Conferido como Supervisor em 390: 124 telas, 1.087 cliques e 490 links, sem nenhuma resposta "sem permissão" depois das duas
últimas correções. Pela API, 1.972 leituras sem CPF, RG nem documento de colaborador, e com a correção do #1770 também sem PIX e conta bancária.

## Corrigido na nona rodada (o encarregado, 390 e 360): o dia na rua

Toques e segundos de cada tarefa: `docs/app-gestor/um-dia-do-encarregado.md`.

| Problema | Onde aparecia | Correção | Resultado |
|---|---|---|---|
| Urgência com 11 toques | ⊕ do topo | OS urgente abre a nova OS já com a prioridade | corrigido, 9 toques |
| Remarcar sem dizer por quê | Editar a OS | Motivo da mudança, opcional, vai para o histórico | corrigido |
| Acompanhar parava na lista de atividades | OS em andamento | abre a visita em andamento | corrigido |
| Solicitar compra só no fim da aba Movimentações | OS | também em Mais opções | corrigido |
| Cliente ausente sem registro | OS, confirmação do cliente | Cliente ausente, com observação | corrigido |
| Sem o horário de cada pessoa | Atividades do dia | aba Equipe | corrigido |
| Linha da atividade sem quem executa | Atividades do dia | nome na linha | corrigido |
| Campo da pesquisa atrás do relógio | lupa do topo | abaixo da barra | corrigido |
| Itens de menu e botões da OS com menos de 44 px | OS | 44 px abaixo de 1024 px | corrigido |

Prints em 390: `docs/prints/app-gestor-celular/69-` a `72-`.

## Modelos de relatório (31/12)

Regras: `docs/relatorio-modelos-empresa.md`. Prints em 1440, 390 e PDF: `docs/prints/relatorio-modelos/`.

| Tela | Botão ou campo | Resultado |
|---|---|---|
| Configurações › Impressão da OS | Novo modelo, editar, excluir | ok |
| Configurações › Impressão da OS | Modelo de relatório por tipo de OS | ok |
| Ficha do cliente | Modelo de relatório | ok |
| Relatório da OS (página, link e PDF) | Materiais usados, itens conforme o modelo | ok |
| Configurações › Impressão da OS | Exige responsável técnico (no modelo) | ok |
| OS › Relatórios | Revisar e assinar | ok |
| Relatório da OS | Assinar relatório | ok |

## O dia do dono da empresa pequena (30/12)

Medição em 390 e 360: `docs/app-gestor/um-dia-do-dono-pequena.md`.

| Problema | Tela | O que mudou | Resultado |
|---|---|---|---|
| Primeiros passos tomava a primeira tela | Início | no celular, uma linha a partir do 4º passo feito; o toque abre | corrigido, em PR próprio |
| Salvar e Confirmar atrás do teclado | toda janela e tela cheia | ocupam só o espaço acima do teclado | corrigido |
| Campo da resposta e Enviar atrás do teclado | Atendimento, Conversas | a conversa encolhe com o teclado | corrigido |
| Lista de nomes atrás do teclado | Trocar técnico, abrir OS | a pesquisa sobe para o topo | corrigido |
| Primeiro toque no pino se perdia | Mapa | abre o cartão no primeiro toque | corrigido, em PR próprio |
| Medir ambiente sem pavimento | Novo orçamento | mostra o pavimento e cria o ambiente | corrigido, em PR próprio |
| Baixa com os campos no fim e a conta vazia | Informar recebimento, Informar pagamento | dinheiro primeiro, conta única escolhida | corrigido, em PR próprio |
| Caixa de marcar de 17 px, rodapé quebrado | Folha do mês | 44 px, total em cima dos botões | corrigido, em PR próprio |
| Saldo do fim do mês só no Fluxo de caixa | Painel financeiro | Saldo previsto no fim do mês no topo, com o mesmo número e o atalho | corrigido, em PR próprio |
| Vencem hoje, aprovar despesa, DRE e Painel | Financeiro | nada | ok |

## OS do que já foi feito (31/12)

| Problema | Tela | O que mudou | Resultado |
|---|---|---|---|
| Serviço feito e ninguém abriu a OS | Ordens de serviço, seta do Novo | Serviço já feito: fala, QR, etiqueta e fotos montam o cartão | pronto |
| O que não foi dito | Cartão de conferência | fica em branco, com "Não informado" | pronto |
| Nomes e ordem diferentes da OS | Cartão de conferência | Dados do cliente, Dados da OS, Atividade e Atribuição de equipe, na ordem da OS | pronto |
| Uma data só para início e fim | Cartão de conferência | Data e Hora de início, Data e Hora de conclusão, Descrição da conclusão | pronto |
| Foto sem legenda | Cartão de conferência | legenda ao lado de cada foto, e Adicionar fotos sem voltar ao relato | pronto |
| Checklist preenchido pela fala | Cartão de conferência | só entra depois de conferido | pronto |
| Medição que não foi dita | Resultado | a OS fica em andamento, com o que falta | pronto |
| Tempo da OS que falta concluir | Ficha, lista, painel, custo e app do técnico | vale o término informado: a duração não corre, e concluir depois mantém a hora | pronto |
| Dois toques, rede caindo | Registrar OS | uma OS só | pronto |
| Sem sinal | Relato e Registrar OS | guarda no aparelho e envia depois | pronto |
| Quem registrou e quando | Topo da OS | Registrada depois do serviço, com nome, dia e hora | pronto |
| Técnico que fez e não tinha OS | App, Nova OS | Serviço já feito, com a OS em nome de quem está no aparelho | pronto |

Prints: `docs/prints/os-ja-feita/`.

## O dia inteiro do dono pelo celular (05/01)

Medição em 390 e 360: `docs/app-gestor/um-dia-do-dono-celular.md`.

| Problema | Tela | O que mudou | Resultado |
|---|---|---|---|
| Visita parada sem aviso | Início › Equipe hoje, topo da OS | "Não iniciada há 35 min", em vermelho | corrigido |
| Próxima visita atrasada sem aviso enquanto o técnico está em outra | Início › Equipe hoje | segunda linha com a OS, o cliente e o atraso | corrigido |
| Lápis abria a OS, e não a edição | Atividades | abre direto em Editar atividade, com 44 px | corrigido |
| Número da OS quebrado no hífen | Início, topo da OS em 360 | uma linha só | corrigido |
| Chamado urgente igual aos outros | Sino, Início, Solicitações | no topo, com "1 urgente" e a descrição à vista | corrigido, em PR próprio |
| Desconto a aprovar fora do sino | Sino, Pendências | abre o orçamento direto | corrigido, em PR próprio |
| Aba Pendências cortada em 360 | Sino | as três abas cabem | corrigido, em PR próprio |
| Fotos longe da conferência | OS › Conferir | Ver as fotos, em tela cheia | corrigido, em PR próprio |
| Foto do cupom sem destino quando não é lida | Nova despesa, Nova receita | fica no Anexo, e o aviso diz isso | corrigido, em PR próprio |
| Pesquisa do cliente, cobrar, baixa, faturar | Topo, Financeiro, OS | nada | ok |

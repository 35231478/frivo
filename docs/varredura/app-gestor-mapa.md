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

## Pendente

| Problema | Onde | Motivo de ficar para depois |
|---|---|---|
| Leitor de QR (folha que sobe) sem a área segura | Nova OS › equipamento, execução da atividade | o componente é usado sobretudo pelo app do técnico (outra sessão) |
| Título cortado com o aparelho deitado ("Contas a…") | Contas a pagar e a receber | os dois arquivos estão em 4 PRs abertos (1242, 1250, 1253, 1264) |
| "Faturar o mês" some no celular (só `md:` para cima e fora do Mais opções) | Contas a receber | mesmo arquivo dos PRs acima |
| Tabela larga no celular (rola para o lado dentro do quadro) | relatórios DRE, DRE por centro de custo, visão de caixa, baixas, relação de contas; itens do contrato | tabela por mês é larga por natureza; virar cartão é mudança de tela, não de componente |

Conferido no aparelho depois da correção e retirado da lista: as telas de configurações abrem na gaveta comum e o Salvar fica acima da barra de início; o painel "Montar equipes" rola inteiro com o topo e o rodapé à vista; a ajuda do Horário comercial abre abaixo do relógio; o erro de hidratação não se repetiu (Chrome no fuso de São Paulo e em UTC); o salvar lento mostra o botão desligado com o ícone girando (o robô procurava o texto).

Falsos positivos do robô, conferidos: os ícones de ajuda (ⓘ, componente `Dica`) desenham 18 px, mas já têm área de toque invisível de 44 px em volta; o "fora da tela" nos Filtros de Orçamentos é um item da lista interna do filtro, escondido pela rolagem dela.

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

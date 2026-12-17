import { Link } from "react-router-dom"

import { LegalDocumentPage, type LegalSection } from "./LegalDocumentPage"
import { LEGAL_CONTACT_EMAIL, LEGAL_OWNER } from "./legalVersion"

const contact = (
  <a className="font-medium text-[color:var(--primary)] underline" href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
    {LEGAL_CONTACT_EMAIL}
  </a>
)

const privacyLink = (
  <Link className="font-medium text-[color:var(--primary)] underline" to="/privacidade">
    Política de Privacidade
  </Link>
)

const sections: LegalSection[] = [
  {
    title: "Quem oferece o serviço e definições",
    body: (
      <>
        <p>
          O Ostrian Enterprise é um programa de computador desenvolvido, mantido e oferecido por {LEGAL_OWNER},
          pessoa física, titular de todos os direitos sobre o software (“Ostrian”, “nós”). Todo contato sobre estes
          termos, o serviço, a cobrança ou os dados pessoais é feito pelo e-mail {contact}.
        </p>
        <p>Neste documento:</p>
        <ul>
          <li>
            <strong>Serviço</strong> é o Ostrian Enterprise acessado pelo navegador, com todos os seus módulos,
            telas, funções do servidor e integrações.
          </li>
          <li>
            <strong>Cliente</strong> é a empresa (ou o profissional autônomo) cadastrada no Serviço, que contrata
            o plano e é dona dos dados que insere.
          </li>
          <li>
            <strong>Responsável pela conta</strong> é a pessoa que cria a conta da empresa e tem o perfil de dono.
          </li>
          <li>
            <strong>Usuários</strong> são todas as pessoas que acessam o Serviço com um acesso criado pelo
            Cliente: administradores, gerentes, supervisores, operadores e fiscais.
          </li>
          <li>
            <strong>Dados do Cliente</strong> são todas as informações inseridas no Serviço pelo Cliente e pelos
            seus Usuários.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Aceite destes termos",
    body: (
      <>
        <p>
          Para criar uma conta é obrigatório marcar que leu e aceita estes Termos de Uso e a {privacyLink}. Quem
          já tem conta precisa aceitar a versão vigente antes de continuar usando o Serviço. O Serviço registra
          na conta de cada pessoa a versão aceita e a data e hora do aceite.
        </p>
        <p>
          Quem cria a conta em nome de uma empresa declara ser maior de 18 anos e ter poderes para contratar por
          ela. O Cliente responde pelo cumprimento destes termos por todos os seus Usuários.
        </p>
        <p>Se você não concorda com estes termos, não crie a conta nem use o Serviço.</p>
      </>
    ),
  },
  {
    title: "O que o Ostrian Enterprise oferece",
    body: (
      <>
        <p>
          O Ostrian Enterprise é um sistema de gestão operacional e empresarial oferecido como serviço (SaaS),
          acessado pelo navegador ou pelo aplicativo opcional para Windows (veja o item 4). No cadastro, o Cliente escolhe o tipo de negócio
          (supermercado, atacado e varejo, restaurante, farmácia ou outro) e o Serviço sugere setores, postos e
          regras adequados. Conforme o plano, o Serviço reúne:
        </p>
        <ul>
          <li>
            <strong>Operação da loja:</strong> painel ao vivo da equipe, mapa de postos e caixas, sala de
            intervalo, alertas de atrasos, faltas e intervalos estourados, escalas com conciliação da presença
            real, checklists, anotações de ocorrências e formulários.
          </li>
          <li>
            <strong>Cadastros:</strong> filiais e setores, colaboradores, clientes, usuários e permissões, acessos
            de fiscais por código da loja e regras operacionais (tolerâncias, horários de pico, intervalos).
          </li>
          <li>
            <strong>Vendas (PDV):</strong> frente de caixa; abertura, sangria, suprimento e fechamento de caixa;
            produtos com variantes e embalagens; descontos; troca de moedas; encomendas; ordens de produção;
            editor de cartazes de preço com geração de PDF; histórico de vendas; entregas; e controle local de
            cupons e rascunhos de NFC-e, com a configuração fiscal de cada filial (veja o item 14).
          </li>
          <li>
            <strong>Restaurante:</strong> mesas e comandas (dividir, transferir e juntar), fila da cozinha e do
            bar, cardápio digital público com QR Code, pedidos feitos pelo cliente final no cardápio digital,
            delivery, balcão e retirada, reservas, couvert e taxa de serviço, e fichas técnicas com custo e CMV.
          </li>
          <li>
            <strong>Gestão:</strong> financeiro (contas a pagar e a receber, contas bancárias), estoque
            (depósitos, lotes, movimentações), compras (fornecedores com ficha completa, solicitações,
            cotações, pedidos) e comercial (orçamentos, tabelas de preço, metas e comissões).
          </li>
          <li>
            <strong>Relatórios e auditoria:</strong> relatórios de faltas, atrasos, recorrência e vendas,
            exportação de algumas listas em planilha (CSV), histórico de ações com autor e horário e avaliação da
            maturidade operacional da loja.
          </li>
          <li>
            <strong>Recursos adicionais:</strong> comunicados internos, gamificação da equipe, treinamentos e
            assistente de inteligência artificial (veja o item 13).
          </li>
        </ul>
        <p>
          A lista acima descreve o Serviço na data desta versão. O que está liberado para cada Cliente é o que
          aparece no seu plano, na tela “Plano e cobrança”.
        </p>
      </>
    ),
  },
  {
    title: "Um serviço em evolução contínua",
    body: (
      <>
        <p>
          O Ostrian Enterprise é desenvolvido de forma contínua. Novas versões são publicadas com frequência, às
          vezes mais de uma vez no mesmo dia, e passam a valer para todos os Clientes ao mesmo tempo, sem
          necessidade de instalação. Por isso:
        </p>
        <ul>
          <li>telas, textos, menus, fluxos e relatórios podem mudar de aparência, de lugar ou de funcionamento;</li>
          <li>
            funcionalidades podem ser incluídas, melhoradas, substituídas ou, quando deixarem de fazer sentido,
            retiradas;
          </li>
          <li>
            alguns módulos podem ser oferecidos ainda em desenvolvimento, com funções parciais, e são
            identificados como tal na própria tela quando isso afetar o uso;
          </li>
          <li>
            o Cliente não tem direito a manter uma versão antiga do Serviço nem a exigir funcionalidades que não
            foram contratadas.
          </li>
        </ul>
        <p>
          Quando uma mudança retirar ou reduzir de forma relevante algo que o Cliente usa no plano pago,
          avisaremos com antecedência razoável, sempre que possível, pelo próprio sistema ou pelo e-mail do
          Responsável pela conta. Se a mudança tornar o Serviço inadequado para o Cliente, ele pode cancelar
          conforme o item 18.
        </p>
      </>
    ),
  },
  {
    title: "Limitações conhecidas desta versão",
    body: (
      <>
        <p>Para que o Cliente decida com clareza, informamos o que o Serviço não faz hoje:</p>
        <ul>
          <li>
            <strong>Depende de internet.</strong> O Serviço não funciona sem conexão, inclusive a frente de
            caixa. Se a internet ou os fornecedores falharem, vendas e registros não podem ser feitos no Serviço
            até a conexão voltar. O Cliente deve ter um procedimento alternativo para essas situações.
          </li>
          <li>
            <strong>NFC-e sem validade fiscal.</strong> O Cliente já pode registrar a configuração fiscal de
            cada filial, mas o envio pelo provedor fiscal ainda não foi ligado: o módulo de cupons e NFC-e opera
            apenas em modo local, não transmite documentos à SEFAZ, não obtém autorização e os documentos gerados
            nele não têm validade fiscal.
          </li>
          <li>
            <strong>Integração limitada com equipamentos.</strong> O Serviço não se conecta a máquinas de cartão
            (TEF), balanças, gavetas ou impressoras fiscais. Os pagamentos recebidos são registrados manualmente.
            No navegador, a impressão usa a janela de impressão do próprio navegador. No aplicativo para Windows,
            cupom, pedido da cozinha e conta saem direto na impressora térmica configurada no computador; os
            demais documentos continuam abrindo a janela de impressão.
          </li>
          <li>
            <strong>Aplicativo para Windows.</strong> É opcional e abre o mesmo Serviço on-line numa janela
            própria: também depende de internet e recebe as atualizações sem reinstalar. O instalador ainda não
            tem assinatura digital, por isso o Windows mostra o aviso “Editor desconhecido”. Baixe-o somente pelo
            site oficial do Ostrian Enterprise. Sem o aplicativo, o acesso é pelo navegador, em computador,
            tablet ou celular; recomendamos navegadores atualizados (Chrome, Edge, Firefox ou Safari). Algumas
            telas foram pensadas para telas maiores e podem ficar menos práticas no celular.
          </li>
          <li>
            <strong>Recuperação de senha.</strong> Contas com e-mail podem criar uma nova senha pela opção
            “Esqueci minha senha”, com um link enviado ao e-mail cadastrado. A senha de fiscais (acesso por código)
            é redefinida pelo gerente que criou o acesso.
          </li>
          <li>
            <strong>Sem verificação em duas etapas.</strong> O acesso é feito com e-mail e senha, ou com código
            da loja, código e senha, no caso de fiscais.
          </li>
          <li>
            <strong>Exportação parcial.</strong> Algumas listas e relatórios podem ser baixados em planilha. Não
            há, nesta versão, um botão para exportar todos os dados de uma vez; a exportação completa é feita
            sob pedido, conforme o item 11.
          </li>
          <li>
            <strong>Cálculos e regras de apoio.</strong> Alertas, sugestões de escala, intervalos, metas,
            comissões e relatórios seguem as regras configuradas e os dados registrados. Não substituem a
            conferência humana, a folha de pagamento, o sistema contábil ou o controle de ponto oficial.
          </li>
        </ul>
        <p>
          Esta lista é atualizada a cada nova versão destes termos. Se uma limitação for resolvida antes disso, a
          funcionalidade nova passa a valer normalmente.
        </p>
      </>
    ),
  },
  {
    title: "Falhas, erros e como reportar",
    body: (
      <>
        <p>
          Por estar em evolução contínua, o Serviço pode apresentar falhas (bugs), como telas que não carregam,
          botões que não respondem, valores ou totais exibidos incorretamente, dados que demoram a aparecer
          para outros usuários, registros duplicados ou não gravados, mensagens de erro e lentidão. Uma nova
          versão também pode, por engano, alterar algo que funcionava antes.
        </p>
        <p>Diante disso, o Cliente se compromete a:</p>
        <ul>
          <li>
            conferir as informações importantes antes de usá-las em decisões financeiras, fiscais, trabalhistas
            ou com clientes, como fechamentos de caixa, valores a pagar e a receber, estoque e escalas;
          </li>
          <li>manter registros próprios do que for exigido por lei, sem depender só do Serviço;</li>
          <li>
            avisar pelo contato do item 1 qualquer falha que encontrar, descrevendo a tela, o que fez, o que
            esperava e o que aconteceu, com imagem da tela quando possível.
          </li>
        </ul>
        <p>
          De nossa parte, analisamos cada falha relatada, priorizamos as que impedem a operação ou afetam dados e
          publicamos as correções assim que ficarem prontas. Não há prazo garantido de correção, e algumas
          falhas podem ser resolvidas por um caminho diferente do esperado ou com a retirada da função afetada.
        </p>
      </>
    ),
  },
  {
    title: "Conta, perfis e acessos",
    body: (
      <ul>
        <li>Os dados do cadastro devem ser verdadeiros, completos e mantidos atualizados.</li>
        <li>
          O Cliente cria e gerencia os acessos da sua equipe, define o perfil de cada um (dono, administrador,
          gerente de filial, supervisor, operador, colaborador ou fiscal) e as telas que cada acesso pode abrir.
          Usuários que não são administradores só veem os dados da própria filial.
        </li>
        <li>
          Cada pessoa usa o próprio acesso. Senhas e códigos são pessoais, não devem ser compartilhados e devem
          ser trocados ou desativados quando a pessoa deixar a empresa.
        </li>
        <li>
          O Cliente responde por tudo o que for feito com os acessos que criou, inclusive por fiscais e
          funcionários que já saíram e não tiveram o acesso desativado.
        </li>
        <li>
          Suspeita de uso indevido, vazamento de senha ou acesso não autorizado deve ser comunicada imediatamente
          pelo contato do item 1.
        </li>
      </ul>
    ),
  },
  {
    title: "Teste grátis",
    body: (
      <ul>
        <li>
          Cada empresa tem direito a um único teste grátis de 14 dias, com todos os módulos liberados, sem
          pagamento nem cartão.
        </li>
        <li>
          O direito ao teste é verificado pela conta, pelo e-mail e pelo CPF ou CNPJ informado. Uma nova conta
          com dados já usados começa sem teste grátis.
        </li>
        <li>
          Ao fim do teste valem os mesmos prazos de pagamento do item 9. Sem pagamento, a conta passa a
          funcionar apenas para consulta.
        </li>
        <li>
          Se nenhum pagamento for feito, a conta da empresa e todos os seus dados são excluídos definitivamente
          14 dias após o fim do teste grátis, e não é possível recuperá-los depois. Guardamos apenas o registro
          de que o teste foi usado, para impedir um novo teste.
        </li>
      </ul>
    ),
  },
  {
    title: "Planos, cobrança e atraso",
    body: (
      <ul>
        <li>
          Os planos atuais são Starter (1 filial e até 30 colaboradores), Growth (até 5 filiais e 150
          colaboradores) e Enterprise (sem esses limites). Os valores, os módulos de cada plano e os limites são
          os mostrados na tela “Plano e cobrança” no momento do pagamento.
        </li>
        <li>
          A cobrança é mensal e antecipada, por PIX. O sistema gera o código PIX do valor; o Cliente paga e envia
          o comprovante pela mesma tela. Não há cobrança automática nem pagamento por cartão nesta versão.
        </li>
        <li>
          A confirmação do pagamento é feita manualmente pela nossa equipe. Enquanto o comprovante é analisado,
          o acesso continua liberado por até 72 horas. Um comprovante que não corresponda a um pagamento
          recebido é recusado, e o prazo volta a correr.
        </li>
        <li>
          A partir de 7 dias antes do vencimento, o sistema mostra o aviso de renovação. No dia do vencimento e
          nas 24 horas seguintes aparece o aviso de cobrança; entre 24 e 48 horas, o aviso final. Passadas 48
          horas sem pagamento, a conta passa a funcionar apenas para consulta: os dados continuam visíveis, mas
          não é possível incluir ou alterar registros até o pagamento.
        </li>
        <li>
          Contas que já fizeram algum pagamento não são excluídas automaticamente por atraso. A exclusão segue o
          item 18.
        </li>
        <li>
          Mudanças de preço valem a partir do período seguinte ao aviso, que será dado com pelo menos 30 dias de
          antecedência.
        </li>
        <li>
          Valores pagos não são devolvidos de forma proporcional em caso de cancelamento no meio do período,
          exceto quando a lei exigir ou quando uma falha nossa impedir o uso do Serviço durante a maior parte do
          período pago.
        </li>
      </ul>
    ),
  },
  {
    title: "Uso permitido e proibido",
    body: (
      <>
        <p>
          O Serviço deve ser usado somente para a gestão do negócio do próprio Cliente, de boa-fé e de acordo com
          a lei. É proibido:
        </p>
        <ul>
          <li>acessar ou tentar acessar dados de outras empresas ou filiais sem permissão;</li>
          <li>contornar ou testar os controles de acesso, os limites do plano ou a cobrança;</li>
          <li>
            copiar, modificar, revender, sublicenciar, fazer engenharia reversa ou criar produto concorrente a
            partir do Serviço;
          </li>
          <li>
            usar robôs, raspagem de dados ou chamadas automatizadas que sobrecarreguem o Serviço, ou testar sua
            segurança sem autorização por escrito;
          </li>
          <li>
            inserir conteúdo ilícito, ofensivo ou discriminatório, que viole direitos de terceiros ou que
            contenha código malicioso;
          </li>
          <li>inserir dados pessoais sem base legal para tratá-los, ou dados sensíveis sem necessidade;</li>
          <li>usar o Serviço para enviar mensagens não solicitadas ou para cometer fraudes.</li>
        </ul>
        <p>Encontrou uma falha de segurança? Avise pelo contato do item 1 e não a explore.</p>
      </>
    ),
  },
  {
    title: "Dados do Cliente, cópias e exportação",
    body: (
      <>
        <p>
          Os Dados do Cliente pertencem ao Cliente. Nós os usamos apenas para prestar, manter, proteger e
          melhorar o Serviço, cumprir a lei e atender o Cliente. Para os dados pessoais de colaboradores e
          clientes do Cliente, o Cliente é o controlador e nós somos o operador, nos termos da Lei nº
          13.709/2018 (LGPD). Cabe ao Cliente ter base legal para coletar esses dados e informar os titulares.
          Os detalhes estão na {privacyLink}.
        </p>
        <ul>
          <li>
            Os dados ficam no banco de dados do nosso fornecedor de infraestrutura, que mantém cópias de
            segurança próprias. Essas cópias servem para recuperar o Serviço em caso de desastre; não garantimos
            a restauração de registros apagados ou alterados por Usuários.
          </li>
          <li>
            Exclusões feitas por Usuários com permissão podem ser definitivas. O Cliente deve configurar com
            cuidado as permissões da equipe.
          </li>
          <li>
            O Cliente pode baixar em planilha, a qualquer momento, as listas e relatórios que têm essa opção. Um
            arquivo com todos os seus dados pode ser pedido pelo contato do item 1 enquanto a conta existir, e
            será enviado em formato aberto (como CSV ou JSON) em até 15 dias.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Integrações e serviços de terceiros",
    body: (
      <>
        <p>O Serviço funciona apoiado em fornecedores e integrações:</p>
        <ul>
          <li>
            <strong>Infraestrutura:</strong> Supabase (banco de dados, autenticação, arquivos e funções do
            servidor), GitHub Pages (hospedagem das páginas) e GitHub Releases (download do instalador para
            Windows).
          </li>
          <li>
            <strong>E-mail:</strong> Resend, que envia os e-mails do sistema, como a confirmação de cadastro e a
            recuperação de senha.
          </li>
          <li>
            <strong>Inteligência artificial:</strong> OpenAI, usada apenas pelo assistente de IA.
          </li>
          <li>
            <strong>Consultas públicas:</strong> ViaCEP, para preencher endereços pelo CEP, e BrasilAPI, para
            preencher os dados de um fornecedor pelo CNPJ.
          </li>
          <li>
            <strong>Integrações opcionais:</strong> o aplicativo Atlas, quando o próprio Usuário gera e usa um
            código de ligação, e o aplicativo de leitura de cupons para entregas, quando o Cliente o usa. Elas só
            funcionam se forem ativadas.
          </li>
        </ul>
        <p>
          Falhas, mudanças de preço ou de regras e interrupções desses fornecedores podem afetar o Serviço sem
          que tenhamos como evitá-las. Se um fornecedor deixar de atender, podemos trocá-lo por outro
          equivalente e informaremos a troca na {privacyLink} quando ela envolver dados pessoais.
        </p>
      </>
    ),
  },
  {
    title: "Assistente de inteligência artificial",
    body: (
      <ul>
        <li>
          O assistente analisa a operação (escalas, presença, alertas, postos e outros dados do Cliente) e gera
          respostas, resumos e sugestões de forma automática. As respostas podem conter erros, omissões ou
          conclusões imprecisas, mesmo quando parecem seguras.
        </li>
        <li>
          O assistente executa sozinho apenas ações que não alteram dados, como gerar um relatório. Qualquer ação
          que grave ou altere algo, como alocar um colaborador em um posto, só é feita depois da confirmação de
          um Usuário com permissão. Quem confirma é responsável pela decisão.
        </li>
        <li>
          Para gerar a resposta, a pergunta e o contexto operacional necessário, que pode incluir nomes de
          colaboradores e informações de escala e presença, são enviados ao provedor de IA. As perguntas,
          respostas e ações sugeridas ficam guardadas no histórico do assistente da empresa.
        </li>
        <li>O assistente não dá orientação jurídica, contábil, fiscal ou trabalhista.</li>
      </ul>
    ),
  },
  {
    title: "Obrigações fiscais, trabalhistas e regulatórias",
    body: (
      <>
        <p>
          O Ostrian Enterprise é uma ferramenta de apoio à gestão. Ele não é emissor fiscal homologado, sistema de
          ponto eletrônico (REP), folha de pagamento nem sistema contábil.
        </p>
        <ul>
          <li>
            O módulo de cupons e NFC-e funciona apenas em modo local e não transmite documentos à SEFAZ. Os
            documentos gerados nele não têm validade fiscal e não substituem o emissor fiscal do Cliente. Os
            dados fiscais da filial (inscrição estadual, regime, CSC, série, CFOP e validade do certificado) são
            informados pelo Cliente, que responde pela sua exatidão e pela guarda do certificado digital.
          </li>
          <li>
            Escalas, intervalos, atrasos e presenças registrados no Serviço servem à organização da operação. O
            cumprimento da legislação trabalhista, das convenções coletivas e do controle oficial de jornada é
            do Cliente.
          </li>
          <li>
            Preços, cartazes, descontos e informações ao consumidor devem ser conferidos pelo Cliente, que
            responde perante o consumidor e os órgãos de fiscalização.
          </li>
          <li>
            O cardápio digital é uma página pública, aberta a qualquer pessoa com o link ou o QR Code. Os
            produtos, preços, fotos, descrições e informações sobre ingredientes e alérgenos mostrados nele são
            cadastrados pelo Cliente, que responde por eles perante o consumidor, assim como pelo atendimento dos
            pedidos, entregas e reservas recebidos pelo Serviço.
          </li>
          <li>
            As regras próprias de cada segmento, como as sanitárias e as de venda de medicamentos, continuam sob
            responsabilidade do Cliente.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Disponibilidade, manutenção e suporte",
    body: (
      <ul>
        <li>
          Trabalhamos para manter o Serviço disponível e seguro, mas não garantimos funcionamento ininterrupto,
          livre de erros ou com um percentual mínimo de disponibilidade.
        </li>
        <li>
          O Serviço pode ficar fora do ar ou lento durante a publicação de novas versões, em manutenções, por
          falhas de fornecedores, por problemas de internet ou por eventos fora do nosso controle. Manutenções
          programadas que possam interromper o uso serão feitas, sempre que possível, fora do horário comercial.
        </li>
        <li>
          O suporte é feito pelo e-mail do item 1, em dias úteis, sem prazo garantido de resposta. Pedidos que
          impedem a operação ou envolvem segurança e dados têm prioridade.
        </li>
        <li>
          Por segurança, podemos limitar temporariamente funções ou acessos quando houver risco ao Serviço ou aos
          dados.
        </li>
      </ul>
    ),
  },
  {
    title: "Propriedade intelectual",
    body: (
      <>
        <p>
          O software, o código-fonte e o código objeto, o banco de dados e sua estrutura, as telas, os textos,
          os modelos de cartaz e as marcas Ostrian e Ostrian Enterprise pertencem ao titular indicado no
          item 1 e são protegidos pelas Leis nº 9.609/1998 (programa de computador), nº 9.610/1998 (direitos
          autorais) e nº 9.279/1996 (propriedade industrial).
        </p>
        <p>
          O Cliente recebe somente o direito de usar o Serviço, de forma limitada, não exclusiva, intransferível
          e revogável, enquanto a conta estiver ativa e dentro do plano contratado. Nenhum direito sobre o
          código-fonte é concedido. Sugestões de melhoria enviadas pelo Cliente podem ser usadas livremente no
          Serviço, sem obrigação de pagamento.
        </p>
      </>
    ),
  },
  {
    title: "Limitação de responsabilidade",
    body: (
      <>
        <p>
          O Serviço é fornecido no estado em que se encontra, com as limitações descritas nos itens 4 a 6. Na
          máxima extensão permitida pela lei, não respondemos por:
        </p>
        <ul>
          <li>lucros cessantes, perda de vendas, perda de receita ou danos indiretos;</li>
          <li>
            decisões tomadas com base em informações, cálculos, relatórios ou sugestões do Serviço, inclusive do
            assistente de IA, sem a conferência prevista nestes termos;
          </li>
          <li>multas, autuações ou condenações fiscais, trabalhistas ou de consumo do Cliente;</li>
          <li>
            dados apagados ou alterados por Usuários, ou acessos feitos com senhas compartilhadas ou não
            desativadas;
          </li>
          <li>indisponibilidade causada por internet, fornecedores ou eventos fora do nosso controle.</li>
        </ul>
        <p>
          Nossa responsabilidade total, por qualquer causa, fica limitada ao valor pago pelo Cliente nos 12 meses
          anteriores ao fato. Durante o teste grátis, como não há pagamento, o Serviço é oferecido sem garantia.
          Estas limitações não se aplicam a danos causados por dolo ou culpa grave nossa nem aos casos em que a
          lei as proíbe.
        </p>
      </>
    ),
  },
  {
    title: "Suspensão, cancelamento e exclusão",
    body: (
      <ul>
        <li>
          O Cliente pode cancelar a qualquer momento pelo contato do item 1. O acesso continua até o fim do
          período já pago.
        </li>
        <li>
          Podemos suspender ou encerrar contas que violem estes termos, coloquem o Serviço ou outros Clientes em
          risco, usem dados falsos ou fiquem sem pagamento conforme o item 9. Em casos graves a suspensão pode
          ser imediata; nos demais, avisaremos antes.
        </li>
        <li>
          Após o cancelamento ou o encerramento de uma conta paga, os dados ficam disponíveis por 30 dias para o
          pedido de exportação do item 11 e depois podem ser excluídos, ressalvados os dados que a lei manda
          guardar.
        </li>
        <li>Contas que nunca fizeram pagamento seguem o item 8.</li>
      </ul>
    ),
  },
  {
    title: "Alterações destes termos",
    body: (
      <p>
        Estes termos acompanham a evolução do Serviço e podem ser atualizados. Cada versão tem data, mostrada no
        topo da página. Quando houver mudança relevante, o Serviço pedirá um novo aceite no próximo acesso; sem o
        aceite o uso fica bloqueado, e o Cliente pode optar por cancelar conforme o item 18. Correções de texto
        que não mudam direitos nem deveres podem ser feitas sem novo aceite.
      </p>
    ),
  },
  {
    title: "Disposições gerais, lei e foro",
    body: (
      <ul>
        <li>
          Se alguma cláusula for considerada inválida, as demais continuam valendo. A tolerância com um
          descumprimento não significa renúncia ao direito.
        </li>
        <li>
          Comunicações ao Cliente são feitas pelo próprio Serviço ou pelo e-mail do Responsável pela conta;
          comunicações a nós, pelo e-mail do item 1.
        </li>
        <li>
          Estes termos são regidos pelas leis brasileiras. Fica eleito o foro do domicílio do titular indicado no
          item 1, ressalvado o direito do consumidor, quando houver relação de consumo, de propor ação no seu
          próprio domicílio.
        </li>
      </ul>
    ),
  },
]

export function TermsPage() {
  return (
    <LegalDocumentPage
      title="Termos de Uso"
      intro={
        <>
          <p>
            Estes termos regulam o uso do Ostrian Enterprise. Eles explicam o que o serviço oferece hoje, o que ainda
            não faz, como funcionam o teste grátis e a cobrança, as regras de uso e os limites de
            responsabilidade.
          </p>
          <p>
            O Ostrian Enterprise está em evolução contínua: recebe melhorias com frequência e pode apresentar falhas.
            Os itens 4, 5 e 6 explicam o que isso significa para você. Leia com atenção.
          </p>
        </>
      }
      sections={sections}
    />
  )
}

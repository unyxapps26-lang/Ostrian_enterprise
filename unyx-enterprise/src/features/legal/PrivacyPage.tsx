import { Link } from "react-router-dom"

import { LegalDocumentPage, type LegalSection } from "./LegalDocumentPage"
import { LEGAL_CONTACT_EMAIL, LEGAL_OWNER } from "./legalVersion"

const contact = (
  <a className="font-medium text-[color:var(--primary)] underline" href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
    {LEGAL_CONTACT_EMAIL}
  </a>
)

const termsLink = (
  <Link className="font-medium text-[color:var(--primary)] underline" to="/termos">
    Termos de Uso
  </Link>
)

const sections: LegalSection[] = [
  {
    title: "Quem é o responsável",
    body: (
      <>
        <p>
          O responsável pelo tratamento dos dados descritos nesta política é {LEGAL_OWNER}, pessoa física,
          titular do Ostrian Enterprise (“Ostrian”, “nós”).
        </p>
        <p>
          O encarregado pelo tratamento de dados pessoais (art. 41 da LGPD) é o próprio titular, pelo e-mail{" "}
          {contact}. Esse é o canal para dúvidas, pedidos sobre os seus dados e comunicações da Autoridade
          Nacional de Proteção de Dados (ANPD).
        </p>
      </>
    ),
  },
  {
    title: "Controlador e operador",
    body: (
      <>
        <p>O papel da Ostrian muda conforme o tipo de dado:</p>
        <ul>
          <li>
            <strong>Somos controladores</strong> dos dados das contas de acesso (quem entra no sistema), dos
            dados de cadastro e cobrança das empresas clientes e dos registros técnicos e de segurança do
            serviço. Nesses casos decidimos como os dados são tratados e respondemos por isso.
          </li>
          <li>
            <strong>Somos operadores</strong> dos dados pessoais que a empresa cliente insere sobre os seus
            colaboradores e os seus clientes. Nesse caso a empresa cliente é a controladora: ela decide o que
            registrar, para quê e com qual base legal, e nós tratamos esses dados apenas para prestar o serviço,
            seguindo as instruções dela e estes documentos.
          </li>
        </ul>
        <p>
          Se você é colaborador ou cliente de uma empresa que usa o Ostrian Enterprise, a empresa é quem responde
          pelos seus dados. Os pedidos devem ser feitos primeiro a ela; nós a ajudamos a atendê-los.
        </p>
      </>
    ),
  },
  {
    title: "Quais dados tratamos",
    body: (
      <>
        <p>Tratamos somente os dados necessários para o serviço funcionar:</p>
        <ul>
          <li>
            <strong>Conta de acesso:</strong> nome, e-mail, perfil (dono, administrador, gerente, supervisor,
            operador, colaborador ou fiscal), filial, telas liberadas e, para fiscais, código da loja e código de
            acesso. A senha é guardada pelo serviço de autenticação apenas de forma criptografada (hash): ninguém,
            nem a Ostrian, consegue lê-la. Também guardamos a versão destes documentos aceita por você, com data e
            hora.
          </li>
          <li>
            <strong>Empresa cliente:</strong> razão social, nome fantasia, CPF ou CNPJ, endereço, cidade e estado,
            tipo de negócio, plano e situação da assinatura.
          </li>
          <li>
            <strong>Configuração fiscal da filial:</strong> CNPJ, inscrições estadual e municipal, regime
            tributário, endereço fiscal, série e numeração da NFC-e, CSC (identificador e código), CFOP padrão,
            provedor fiscal escolhido e a data de validade do certificado digital. O arquivo do certificado não é
            guardado pelo Ostrian.
          </li>
          <li>
            <strong>Cobrança:</strong> pedidos de pagamento, valores, situação e os comprovantes de PIX enviados
            (imagem ou PDF), que podem conter nome, banco e parte do documento de quem pagou.
          </li>
          <li>
            <strong>Registros de uso e segurança:</strong> ações feitas no sistema, com usuário, data e hora
            (auditoria), e registros técnicos dos fornecedores de infraestrutura, como endereço IP, navegador e
            horário de acesso.
          </li>
          <li>
            <strong>Assistente de IA:</strong> as perguntas feitas, as respostas geradas e as ações sugeridas,
            guardadas no histórico do assistente da empresa.
          </li>
          <li>
            <strong>Integração com o Atlas (opcional):</strong> se o usuário ativar a ligação, guardamos o código
            de ligação gerado no Ostrian apenas como hash e a chave fornecida pelo Atlas, que o próprio aplicativo
            não consegue ler.
          </li>
        </ul>
        <p>
          <strong>Dados inseridos pela empresa cliente</strong> (somos operadores):
        </p>
        <ul>
          <li>
            colaboradores: nome, telefone, documento, função, setor, filial, escalas, presença, atrasos, faltas,
            intervalos, postos ocupados, anotações e avaliações registradas pela gestão;
          </li>
          <li>
            clientes finais: nome, CPF ou CNPJ, telefone, e-mail, data de nascimento, endereço e preferência de
            receber ofertas, além de encomendas, compras e entregas (com endereço de entrega, forma de pagamento
            e troco);
          </li>
          <li>
            restaurantes: reservas (nome e telefone de quem reserva, número de pessoas, data e hora), comandas e
            pedidos de mesa, inclusive os feitos pelo próprio cliente final no cardápio digital pelo QR Code. Esse
            pedido leva só a mesa e os itens escolhidos: o cardápio digital da mesa não pede nome, telefone nem
            outro dado pessoal de quem pede;
          </li>
          <li>
            pedidos de casa pelo cardápio digital (entrega ou retirada), quando o restaurante liga essa opção: o
            cliente final informa nome, WhatsApp, endereço de entrega, forma de pagamento e troco. Esses dados vão
            para o restaurante, que é o responsável por eles, e entram no cadastro de clientes do restaurante
            quando ele aceita o pedido. O cliente pode acompanhar o pedido pelo link por até 2 dias;
          </li>
          <li>
            demais registros da operação: vendas, pagamentos, caixa, produtos, estoque, compras, finanças,
            checklists, formulários, comunicados, treinamentos e imagens enviadas para cartazes.
          </li>
        </ul>
        <p>
          O Ostrian Enterprise não foi feito para tratar dados sensíveis (como saúde, biometria, religião ou origem
          racial). A empresa cliente não deve inseri-los, inclusive em campos de texto livre e anotações.
        </p>
      </>
    ),
  },
  {
    title: "Para que usamos e com qual base legal",
    body: (
      <ul>
        <li>
          <strong>Criar e manter a conta, prestar o serviço, dar suporte e cobrar:</strong> execução de contrato
          (art. 7º, V, da LGPD).
        </li>
        <li>
          <strong>Registrar o aceite dos Termos e desta política:</strong> execução de contrato e exercício
          regular de direitos (art. 7º, V e VI).
        </li>
        <li>
          <strong>
            Garantir a segurança, manter a auditoria, investigar falhas e evitar fraudes, inclusive o uso repetido
            do teste grátis:
          </strong>{" "}
          legítimo interesse (art. 7º, IX) e exercício regular de direitos (art. 7º, VI).
        </li>
        <li>
          <strong>Corrigir falhas e melhorar o serviço:</strong> legítimo interesse (art. 7º, IX). Para isso
          olhamos registros técnicos e, só quando necessário para resolver um problema relatado, os dados da
          conta envolvida.
        </li>
        <li>
          <strong>Cumprir obrigações legais e atender autoridades:</strong> obrigação legal (art. 7º, II).
        </li>
        <li>
          <strong>Dados inseridos pela empresa cliente:</strong> conforme as instruções dela, que é a
          controladora e define a base legal.
        </li>
      </ul>
    ),
  },
  {
    title: "O que não fazemos",
    body: (
      <ul>
        <li>Não vendemos, alugamos nem cedemos dados pessoais.</li>
        <li>Não usamos os dados das empresas clientes para publicidade nem para criar perfis de consumo.</li>
        <li>Não usamos cookies de publicidade nem ferramentas de rastreamento ou análise de terceiros.</li>
        <li>Não enviamos mensagens de marketing aos colaboradores ou aos clientes das empresas clientes.</li>
        <li>
          Não acessamos os dados de uma empresa cliente sem necessidade. Acessos da nossa equipe ocorrem apenas
          para suporte pedido pela empresa, correção de falhas, segurança ou cumprimento da lei.
        </li>
        <li>
          O painel de administração da plataforma mostra apenas dados de cadastro, plano e cobrança das empresas
          clientes. Vendas, caixa, colaboradores e clientes finais não aparecem nele: o próprio banco de dados
          bloqueia essa consulta para a nossa equipe.
        </li>
      </ul>
    ),
  },
  {
    title: "Com quem compartilhamos",
    body: (
      <>
        <p>Compartilhamos dados apenas com os fornecedores necessários para o serviço funcionar:</p>
        <ul>
          <li>
            <strong>Supabase:</strong> banco de dados, autenticação, armazenamento de arquivos (comprovantes e
            imagens), atualização ao vivo das telas e funções do servidor. Guarda todos os dados do sistema.
          </li>
          <li>
            <strong>GitHub (GitHub Pages e GitHub Releases):</strong> hospedagem das páginas do aplicativo e do
            instalador para Windows. Recebe dados técnicos de acesso, como endereço IP e navegador, de quem abre o
            site ou o aplicativo e de quem baixa o instalador. A página inicial também consulta o GitHub para
            mostrar a versão mais recente do instalador.
          </li>
          <li>
            <strong>Resend:</strong> envio dos e-mails do sistema, como a confirmação de cadastro e a recuperação
            de senha. Recebe o e-mail de destino e o conteúdo da mensagem.
          </li>
          <li>
            <strong>OpenAI:</strong> somente quando o assistente de IA é usado; recebe a pergunta e o contexto
            operacional necessário para responder, que pode incluir nomes de colaboradores e informações de
            escala e presença.
          </li>
          <li>
            <strong>ViaCEP:</strong> recebe apenas o CEP digitado, para preencher o endereço.
          </li>
          <li>
            <strong>BrasilAPI:</strong> recebe apenas o CNPJ digitado no cadastro de um fornecedor, para preencher
            os dados públicos da empresa.
          </li>
          <li>
            <strong>Atlas (opcional):</strong> quando o usuário ativa a ligação, as perguntas trocadas entre os
            dois aplicativos e as respostas, com os dados da operação necessários para respondê-las.
          </li>
          <li>
            <strong>Aplicativo de entregas (opcional):</strong> quando a empresa o usa, os dados dos cupons lidos
            (cliente, endereço, itens e valores) são enviados ao sistema para formar a lista de entregas.
          </li>
        </ul>
        <p>
          Também podemos compartilhar dados quando exigido por lei, por ordem judicial ou por autoridade
          competente, ou para defender direitos em processo. Se um fornecedor for trocado, esta lista será
          atualizada.
        </p>
      </>
    ),
  },
  {
    title: "Transferência internacional",
    body: (
      <p>
        Supabase, GitHub, Resend e OpenAI guardam ou processam dados em servidores fora do Brasil, principalmente nos
        Estados Unidos. Essas transferências são necessárias para executar o contrato (art. 33, IX, da LGPD) e
        ocorrem com fornecedores que adotam cláusulas contratuais de proteção de dados e medidas de segurança
        compatíveis com a LGPD.
      </p>
    ),
  },
  {
    title: "No seu navegador",
    body: (
      <>
        <p>O aplicativo guarda algumas informações no armazenamento local do seu navegador:</p>
        <ul>
          <li>a sessão de acesso, para você não precisar entrar de novo a cada página;</li>
          <li>preferências, como tema claro ou escuro e telas favoritas;</li>
          <li>rascunhos de formulários e anotações ainda não salvos;</li>
          <li>o código da loja usado na entrada do fiscal.</li>
        </ul>
        <p>
          Essas informações ficam só no seu aparelho e são usadas apenas pelo próprio aplicativo. Ao sair da
          conta a sessão é encerrada. Em computadores compartilhados, como os do caixa, sempre clique em “Sair”
          ao terminar e não deixe o navegador salvar a senha.
        </p>
        <p>
          O aplicativo para Windows guarda, no próprio computador, as suas configurações: a impressora térmica
          escolhida, a tela que abre ao iniciar, se abre junto com o Windows e o modo de tela cheia. Elas não são
          enviadas para nós.
        </p>
        <p>
          O site de apresentação não usa cookies e não pede nenhum dado de quem o visita.
        </p>
        <p>
          No cardápio digital, o cadastro do cliente final (nome, WhatsApp e endereços) fica guardado no próprio
          celular dele, para preencher os próximos pedidos. Se ele preferir confirmar o e-mail (com um código
          enviado por e-mail), o cadastro também fica guardado no restaurante, para valer em qualquer celular; só
          quem recebe o código no e-mail acessa esse cadastro. O cliente pode sair do celular a qualquer momento e
          pedir ao restaurante a exclusão do cadastro. O comprovante do Pix que ele anexar ao pedido só é visto pela
          equipe do restaurante.
          As mensagens de WhatsApp do pedido são abertas por link no aparelho de quem envia: a plataforma não envia
          mensagens nem acessa as conversas. O pagamento por Pix vai direto para a chave do restaurante, sem passar
          pela plataforma.
        </p>
      </>
    ),
  },
  {
    title: "Por quanto tempo guardamos",
    body: (
      <ul>
        <li>Enquanto a conta da empresa estiver ativa, os dados ficam guardados para o serviço funcionar.</li>
        <li>
          <strong>Empresas que nunca fizeram pagamento:</strong> conta e dados são excluídos definitivamente 14
          dias após o fim do teste grátis. Guardamos apenas o registro de que o teste foi usado (conta, e-mail e
          CPF ou CNPJ), para impedir um novo teste.
        </li>
        <li>
          <strong>Empresas que deixam de pagar:</strong> os dados ficam disponíveis apenas para consulta e não são
          apagados automaticamente; a exclusão pode ser pedida pelo contato do item 1.
        </li>
        <li>
          <strong>Contas pagas canceladas ou encerradas:</strong> os dados ficam disponíveis por 30 dias para
          pedido de exportação e depois podem ser excluídos.
        </li>
        <li>
          <strong>Dados que a lei manda guardar</strong>, como os de cobrança, ficam pelo prazo legal mesmo após o
          encerramento da conta.
        </li>
        <li>
          As cópias de segurança do fornecedor de infraestrutura são substituídas automaticamente com o tempo, e
          os dados excluídos deixam de existir nelas ao fim desse ciclo.
        </li>
      </ul>
    ),
  },
  {
    title: "Como protegemos",
    body: (
      <>
        <ul>
          <li>Conexão sempre criptografada (HTTPS).</li>
          <li>
            Separação dos dados por empresa e por filial no próprio banco de dados: cada usuário só acessa os
            registros que o seu perfil permite, mesmo que tente acessá-los por fora das telas.
          </li>
          <li>Senhas e códigos de ligação guardados apenas como hash.</li>
          <li>Chaves de serviços externos guardadas no servidor, fora do código do aplicativo.</li>
          <li>Registro de auditoria das ações feitas no sistema.</li>
          <li>Permissões de tela por usuário, definidas pela empresa cliente.</li>
        </ul>
        <p>
          Nenhum sistema é totalmente seguro. Nesta versão não há verificação em duas etapas, e a segurança das
          contas depende também de senhas fortes e de a empresa desativar os acessos de quem sai da equipe. Os
          limites atuais do serviço estão descritos nos {termsLink}.
        </p>
      </>
    ),
  },
  {
    title: "Incidentes de segurança",
    body: (
      <p>
        Se ocorrer um incidente de segurança que possa trazer risco ou dano relevante aos titulares, como acesso
        indevido ou vazamento, avisaremos as empresas clientes afetadas e, quando a lei exigir, a ANPD e os
        titulares (art. 48 da LGPD), informando o que aconteceu, quais dados foram afetados e o que está sendo
        feito. Quando o incidente envolver dados em que a empresa cliente é a controladora, daremos a ela as
        informações necessárias para que faça as próprias comunicações.
      </p>
    ),
  },
  {
    title: "Seus direitos",
    body: (
      <>
        <p>Pela LGPD (art. 18), você pode pedir:</p>
        <ul>
          <li>confirmação de que tratamos seus dados e acesso a eles;</li>
          <li>correção de dados incompletos, inexatos ou desatualizados;</li>
          <li>anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei;</li>
          <li>portabilidade dos dados a outro fornecedor;</li>
          <li>informação sobre com quem compartilhamos os dados;</li>
          <li>revogação do consentimento, quando ele for a base legal, e informação sobre as consequências;</li>
          <li>revisão de decisões tomadas apenas com base em tratamento automatizado.</li>
        </ul>
        <p>
          Para dados da sua conta de acesso ou da sua empresa, escreva para {contact}. Responderemos em até 15
          dias. Podemos pedir informações para confirmar a sua identidade antes de atender. Se você é colaborador
          ou cliente de uma empresa que usa o Ostrian Enterprise, faça o pedido à própria empresa, que é a
          controladora.
        </p>
        <p>Você também pode apresentar reclamação à Autoridade Nacional de Proteção de Dados (ANPD).</p>
      </>
    ),
  },
  {
    title: "Menores de idade",
    body: (
      <p>
        As contas de acesso são destinadas a maiores de 18 anos ou a pessoas autorizadas pela empresa cliente
        dentro da legislação trabalhista, como jovens aprendizes. Se a empresa cadastrar colaboradores menores de
        idade, ela é responsável por tratar esses dados no melhor interesse deles, como determina o art. 14 da
        LGPD. Não coletamos intencionalmente dados de crianças.
      </p>
    ),
  },
  {
    title: "Alterações desta política",
    body: (
      <p>
        Esta política acompanha a evolução do serviço: quando surgirem novas funcionalidades, fornecedores ou
        formas de tratamento, ela será atualizada. Cada versão tem data, mostrada no topo da página. Quando
        houver mudança relevante, o sistema pedirá um novo aceite no próximo acesso. Veja também os {termsLink}.
      </p>
    ),
  },
]

export function PrivacyPage() {
  return (
    <LegalDocumentPage
      title="Política de Privacidade"
      intro={
        <p>
          Esta política explica quais dados pessoais o Ostrian Enterprise trata, para quê, com quem compartilha, onde
          ficam, por quanto tempo são guardados, como são protegidos e como você pode exercer os seus direitos,
          conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).
        </p>
      }
      sections={sections}
    />
  )
}

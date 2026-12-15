function projectDownload(key,filename,caption){
  const button=document.createElement('button');
  const label=caption || (key==='emoji'?'Скачать Lite · ZIP, 4,5 МБ':'Скачать сайт AVA Studio · ZIP');
  button.className='shelf-action';
  button.textContent=label;
  button.onclick=async()=>{
    button.disabled=true;
    button.textContent='Готовим архив…';
    try{
      const response=await fetch('/academy-api/course-file',{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json','X-Telegram-Init-Data':tg?.initData||''},
        body:JSON.stringify({project:key})});
      if(!response.ok)throw Error(response.status===403?'Проверьте доступ к тарифу':'Повторить загрузку');
      const name=filename || (key==='emoji'?'EmojiStudio-Lite-v2.7.0.zip':'AVA-Studio.zip');
      const file=new File([await response.blob()],name,{type:'application/zip'});
      const a=document.createElement('a');
      a.href=URL.createObjectURL(file);a.download=name;
      document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      button.textContent='Скачать ещё раз';
      if(navigator.canShare?.({files:[file]})&&!button.nextElementSibling?.classList.contains('file-share')){
        const share=document.createElement('button');
        share.className='shelf-action file-share';share.textContent='Сохранить через «Поделиться»';
        share.onclick=async()=>{try{await navigator.share({files:[file]})}catch{}};
        button.after(share);
      }
    }catch(error){button.textContent=error.message}
    finally{button.disabled=false}
  };
  return button;
}
async function openLibrary(project){
  const version=++pageVersion;
  const origin=currentTab;
  try{
    const sections=await schoolApi('start-library');
    if(version!==pageVersion)return;
    if($('#details').open)$('#details').close();
    const view=$('#view');
    const tasks=[
      ['Найти клиентов','Чаты по темам и шаблон обращения','items/plane.svg'],
      ['Посмотреть примеры ботов','Магазин, поддержка и другие проекты','items/bot.svg'],
      ['Составить запрос для ИИ','Готовые тексты для ChatGPT','items/book.svg'],
      ['Дизайн и монтаж','Стикеры, обложки и монтаж','items/portfolio.svg'],
      ['ИИ для разработки','Codex, Claude Code, Cursor и конструкторы','items/prototype.svg'],
      ['Нейросети и промпты','Тексты, иллюстрации и видео','items/ai.svg'],
      ['Скиллы для ИИ','Дизайн, код, тестирование и монтаж','items/debug.svg'],
      ['Запуск проекта','Telegram, публикация сайта и проверка','items/server.svg']
    ];
    const studio=membership.tier===2;
    if(studio)tasks.push(
      ['Хостинг и VPS','VPS, бесплатные тарифы, лимиты','items/server.svg'],
      ['Telegram на практике','Кнопки, Mini Apps, Stars и ошибки','items/plane.svg'],
      ['Уроки на YouTube','От Codex до запуска на сервере','items/portfolio.svg'],
      ['Аккаунты и подписки','Сервисы, тарифы и передача проекта','items/ai.svg'],
      ['Стоимость заказа','Калькулятор, сдача и поддержка','items/order.svg'],
      ['Emoji Studio Lite','Исходники бота · 250 шаблонов · ZIP','items/bot.svg']
    );
    const groups=Object.values(sections);
    function element(parent,tag,text,style){
      const node=document.createElement(tag);
      if(style)node.className=style;
      if(text)node.textContent=text;
      parent.append(node);
      return node;
    }
    function page(title,description,back){
      view.innerHTML='<section class="shelf"></section>';
      const root=view.firstElementChild;
      const button=element(root,'button',back?'‹ Подборки':'‹ '+tabs[origin][0],'shelf-back');
      button.onclick=back||(()=>openTab(origin));
      element(root,'h1',title,'h1');
      element(root,'p',description,'shelf-note');
      window.scrollTo(0,0);
      return root;
    }
    function home(){
      const root=page('Библиотека','Что хотите сделать?');
      function extra(title,desc,icon,go){
        const button=element(root,'button','','bonus-link');
        const image=element(button,'img');image.src='items/'+icon+'.svg';image.alt='';
        const copy=element(button,'div');element(copy,'strong',title);element(copy,'small',desc);
        element(button,'span','›');button.onclick=go;
      }
      extra('Первые клиенты','Два демо, портфолио и отклики','portfolio',clients);
      extra('Vibe Working','Рабочий день с ИИ · 4 шага','ai',working);
      if(membership.tier>0)extra('Исходники ботов',studio?'30 проектов GitHub + Pulse SMM':'10 проектов GitHub','bot',sources);
      const search=element(root,'input','','catalog-search');
      search.type='search';search.placeholder='Поиск по материалам';
      search.setAttribute('aria-label',search.placeholder);
      const results=element(root,'div','','results');
      const cards=[];
      search.oninput=()=>{
        const q=search.value.trim().toLowerCase();
        results.replaceChildren();
        cards.forEach(card=>card.hidden=!!q);
        if(!q)return;
        groups.forEach((items,i)=>items.forEach(item=>{
          if(!item.join(' ').toLowerCase().includes(q) && !tasks[i][0].toLowerCase().includes(q))return;
          if(i===0 && !item[2] && item[3])return;
          material(results,item);
        }));
        if(studio && /emoji|эмодзи|лайт|lite/.test(q))element(results,'button','Открыть Emoji Studio Lite и скачать ZIP','shelf-action').onclick=()=>category(13);
        if(!results.children.length)element(results,'p','Ничего не найдено. Попробуйте «бот» или «Codex».');
      };
      for(const index of [...(studio?[13,8,9,10,11,12]:[]),2,4,1,6,5,7,3,0]){
        if(studio && (index===13||index===2))cards.push(element(root,'h2',index===13?'Студия':'Основные материалы'));
        const [title,hint,cover]=tasks[index];
        const button=element(root,'button','','shelf-task');
        const image=element(button,'img');image.src=cover;image.alt='';
        const copy=element(button,'div');
        cards.push(button);button.dataset.category=index;
        element(copy,'strong',title+' · '+groups[index].length);
        element(copy,'small',hint);
        element(button,'span','›');
        button.onclick=()=>category(index);
      }
      const guide=element(root,'div','','shelf-tip');
      const duck=element(guide,'img');duck.src='items/duck.svg';duck.alt='';
      const note=element(guide,'div');
      if(membership.tier>0){
        search.before(guide);
        element(note,'strong','Вайбкодер');
        element(note,'button',nextStep()<0?'Повторить курс':nextStep()===0?'Начать обучение':'Продолжить обучение','shelf-action').onclick=()=>showLesson(Math.max(0,nextStep()));
      }else{
        element(note,'strong','У вас тариф «Старт»');
        element(note,'p','Здесь собраны материалы для самостоятельной работы. Пошаговый курс входит в «Практику» и «Студию».');
        element(note,'button','Посмотреть программу','shelf-action').onclick=()=>{openTab(0);$('#program').scrollIntoView({block:'center'})};
      }
    }
    function link(parent,title,url){
      const anchor=element(parent,'a',title+' ↗','shelf-link');
      anchor.href=url;anchor.target='_blank';anchor.rel='noopener noreferrer';
      if(url.startsWith('https://t.me/') && tg?.initData && tg.openTelegramLink){
        anchor.onclick=event=>{event.preventDefault();tg.openTelegramLink(url)};
      }
    }
    function template(parent,text,label){
      const field=element(parent,'textarea');
      field.setAttribute('aria-label',label);
      field.value=text;
      field.rows=Math.max(4,Math.ceil(text.length/36));
      const button=element(parent,'button',label,'shelf-action');
      field.oninput=()=>button.textContent=label;
      button.onclick=async()=>{
        try{await navigator.clipboard.writeText(field.value);button.textContent='Скопировано'}
        catch{field.focus();field.select();button.textContent='Выделено — нажмите «Копировать»'}
      };
    }
    function advertising(root,items){
      const first=element(root,'article');
      element(first,'h2','1. Выберите тему');
      element(first,'p','Например, для рекламы дизайна откройте «Услуги». Выберите один чат, где ищут исполнителей.');
      const topics=element(first,'div','','shelf-topics');
      const folders=element(first,'details');
      element(folders,'summary','Ещё 4 папки с чатами Telegram');
      element(folders,'p','Каждая папка откроется в Telegram. Просмотрите список чатов перед добавлением.');
      const saved=items.find(item=>item[3]);
      for(const [title,,url] of items){
        if(!url)continue;
        if(url.includes('/addlist/'))link(folders,title.replace(' Telegram',''),url);
        else link(topics,title,url);
      }
      const second=element(root,'article');
      element(second,'h2','2. Проверьте правила');
      element(second,'p','Посмотрите закреплённое сообщение и описание чата. Разрешена ли реклама? Есть ли свежие запросы клиентов? Найдите контакт администратора.');
      const third=element(root,'article');
      element(third,'h2','3. Узнайте условия');
      element(third,'p','Впишите свою услугу и отправьте текст администратору в Telegram.');
      template(third,'Здравствуйте! Я предлагаю [ваша услуга]. Можно ли разместить объявление в вашем чате? Подскажите стоимость, срок размещения и требования к посту.','Скопировать сообщение');
      const tracker=element(third,'details');
      element(tracker,'summary','Как сравнить несколько чатов');
      element(tracker,'p','Заполните карточку для каждого чата и сохраните её в «Избранном» Telegram.');
      template(tracker,saved[3],'Скопировать карточку');
    }
    function material(root,[title,hint,url,prompt]){
      const item=element(root,'article');
      element(item,'h2',title);element(item,'p',hint);
      if(url)link(item,url.includes('youtube.com')?'Смотреть на YouTube':url.includes('github.com')?'Открыть на GitHub':'Открыть ресурс',url);
      if(prompt)template(item,prompt,'Скопировать запрос');
    }
    function category(index){
      const notes=[
        'Начните с одного чата. Ниже — три шага до разговора с администратором.',
        'Здесь исходники на GitHub. Откройте README проекта, чтобы посмотреть функции и примеры. Для запуска понадобится настройка.',
        'Выберите задачу, замените слова в скобках и вставьте текст в ChatGPT.',
        'Выберите задачу и откройте инструмент. Для скиллов на GitHub понадобится Claude Code или Codex.',
        'Для работы с папкой проекта начните с Codex. Для эскиза в браузере откройте v0. Условия и лимиты сервисов различаются.',
        'Сначала выберите задачу. Не вставляйте в чаты токены, пароли и данные клиентов.',
        'Скилл — инструкция для ИИ. Откройте SKILL.md, проверьте команды и совместимость. Устанавливайте только проверенные навыки по инструкции автора.',
        'Для бота начните с BotFather, для статического сайта — с Netlify Drop.'
      ];
      notes.push('Сравните тип запуска и стоимость. Перед оплатой сверьте тариф, регион и лимиты на сайте площадки.',
        'Выберите задачу или найдите код ошибки через поиск в библиотеке.',
        'Видео открываются на YouTube. Версии инструментов могут отличаться. Сверяйте команды с документацией.',
        'Покупайте подписки на свой аккаунт. Для командной работы выдавайте отдельные права.',
        'Все суммы указывайте в одной валюте. Для курса введите фактическую стоимость потраченных звёзд.');
      notes.push('Версия 2.7.0 · Бот для Telegram без Mini App. В архиве исходный код, 250 анимированных шаблонов и инструкция.');
      const root=page(tasks[index][0],notes[index],home);
      if(index===13){
        const demo=element(root,'article','','emoji-demo');
        element(demo,'h2','Как проходит заказ');
        element(demo,'small','Учебный пример · без списания Stars');
        const chat=element(demo,'div','','emoji-thread');
        const scenes=[
          ['Откройте меню командой /start.','Создать эмодзи'],
          ['Выберите способ подбора шаблонов.','Выбрать самому'],
          ['Отметьте шаблон и выберите шрифт.','Шаблон №1 · первый шрифт'],
          ['Введите ник или приложите SVG.','AVA'],
          ['В боте здесь появится превью. Один эмодзи по цене 1 ⭐.','Показать результат оплаты'],
          ['После подтверждения оплаты бот собирает набор и присылает ссылку. В этом примере набор не создаётся.','Пройти ещё раз']
        ];
        const play=element(demo,'button','','shelf-action');
        function scene(i){
          if(!i)chat.replaceChildren();
          else element(chat,'div',scenes[i-1][1],'emoji-me');
          element(chat,'div',scenes[i][0]);
          play.textContent=scenes[i][1];
          play.onclick=()=>scene((i+1)%scenes.length);
          chat.scrollTop=chat.scrollHeight;
        }
        scene(0);
        const box=element(root,'article');
        element(box,'h2','Исходники Emoji Studio Lite');
        element(box,'p','Распакуйте на компьютере и начните с README.md. Для запуска понадобится собственный бот.');
        box.append(projectDownload('emoji'));
      }
      if(index===12){
        const box=element(root,'article','','estimate');
        element(box,'h2','Сколько нужно заказов?');
        const inputs=['Стоимость курса','Сервер и подписки за месяц','Цена одного заказа','Расходы на заказ, включая ваш труд'].map(label=>{
          const field=element(element(box,'label',label),'input');
          field.type='number';field.min='0';field.step='any';field.inputMode='decimal';field.placeholder='Введите сумму';return field;
        });
        const output=element(box,'output');
        box.oninput=()=>{
          const [course,monthly,price,cost]=inputs.map(i=>i.value===''?0:i.valueAsNumber);
          const profit=price-cost;
          output.textContent=inputs.some(i=>i.validity.badInput||i.valueAsNumber<0)?'Введите суммы от нуля.':
            inputs.every(i=>!i.value)?'Укажите стоимость курса и цену заказа. Пустые расходы считаются нулевыми.':
            profit<0?'Убыток с каждого заказа — '+(-profit).toFixed(2)+'. Чтобы окупить курс, цена должна быть выше '+cost+'.':
            !inputs[2].value?'Укажите цену одного заказа.':
            !inputs[0].value?'Укажите стоимость курса.':
            profit===0?'Прибыль с заказа равна нулю. Повышайте цену или снижайте расходы.':'Заказов в первый месяц: '+Math.ceil((course+monthly)/profit)+'. Остаток с заказа: '+profit.toFixed(2)+'.';
        };
        box.oninput();
      }
      if(index===13)element(root,'button','Отправить на проверку','shelf-action').dataset.review='';
      if(index===0){advertising(root,groups[index]);return}
      for(const item of groups[index])material(root,item);
    }
    async function sources(){
      const root=page('Исходники ботов', 'Скачайте ZIP и начните с README. В архивах сохранены лицензии MIT. Перед запуском проверьте зависимости и используйте отдельное тестовое окружение. Работоспособность всех интеграций не проверена.',home);
      try{
        const list=await schoolApi('bot-sources');
        if(!root.isConnected)return;
        const field=element(root,'input','','catalog-search');
        field.placeholder='Поиск по задаче, языку или автору';field.type='search';
        const count=element(root,'small');
        const cards=[];
        if(studio){
          const box=element(root,'article');
          element(box,'small','Бонус «Студии»');
          element(box,'h2','Pulse SMM');
          element(box,'p','Учебная копия магазина продвижения. Разберите каталог, наценку и статусы заказов. В архиве нет клиентской базы, токенов или настроенного поставщика.');
          box.append(projectDownload('pulse','Pulse-SMM.zip','Скачать Pulse SMM'));
          cards.push(box);
        }
        list.forEach((bot,index)=>{
          const box=element(root,'article');cards.push(box);
          element(box,'small',(index+1)+' / '+list.length+' · '+bot.lang+' · MIT');
          element(box,'h2',bot.title);
          element(box,'p',bot.client+'. '+bot.task);
          box.append(projectDownload('github-'+index,bot.name,'Скачать ZIP · '+Math.ceil(bot.size/1024)+' КБ'));
          link(box,'GitHub','https://github.com/'+bot.repo+'/tree/'+bot.sha);
          element(box,'small',bot.repo+' · '+bot.sha.slice(0,7),'repo');
        });
        field.oninput=()=>{
          let total=0;
          for(const card of cards){
            card.hidden=!card.textContent.toLowerCase().includes(field.value.trim().toLowerCase());
            if(!card.hidden)total++;
          }
          count.textContent='Найдено проектов — '+total;
        };field.oninput();
      }catch{element(root,'p','Не удалось получить архивы. Проверьте доступ и откройте раздел снова.')}
    }
    function working(){
      const root=page('Vibe Working','Поручите ИИ подготовку материалов, а решения и проверку оставьте за собой. Пройдите один заказ от запроса до сдачи.',home);
      for(const [name,note,prompt] of [
        ['1. Разберите запрос','Уберите имена, контакты и ключи. Не отправляйте переписку целиком.','Вот обезличенный запрос [текст]. Раздели факты, предположения и вопросы. Выдели один результат, который клиент сможет проверить, и три уточнения.'],
        ['2. Соберите план','Сначала согласуйте границы работы.','Разбей [согласованный объём] на задачи до часа. У каждой укажи входные данные, результат и способ проверки. Отдельно укажи, что ещё должен прислать заказчик.'],
        ['3. Сверьте результат','Пройдите сценарий с телефона. Запишите фактические ответы.','Сопоставь [критерии] с [наблюдениями]. Раздели на выполнено, ошибка, не проверено. Не засчитывай обещания и неподтверждённые результаты.'],
        ['4. Подготовьте сдачу','Проверьте ссылки и отправьте сообщение самостоятельно.','Составь короткий отчёт по [проверенные результаты]. Как открыть демо, что проверить, ограничения и один вопрос клиенту. Подготовь черновик, ничего не отправляй.']
      ]){
        const box=element(root,'article');element(box,'h2',name);element(box,'p',note);template(box,prompt,'Скопировать промпт');
      }
    }
    function clients(){clientGuide(page('Первые клиенты','Сначала покажите две работающие задачи. Затем предложите одну из них конкретному заказчику.',home),element,template,link,()=>category(0))}
    if(project==='sources' && membership.tier>0)await sources();
    else if(project==='clients')clients();
    else if(project==='working')working();
    else if(project==='emoji' && studio)category(13);else home();
  }catch(error){
    if(version===pageVersion)showDetails('Библиотека материалов',error.message,'Посмотреть тарифы',()=>{$('#details').close();openTab(1)});
  }
}

let membership={tier:-1,completed:[],orders:[]};
let pageVersion=0;
function nextStep(){
  return modules.findIndex((_,index)=>!membership.completed.includes(index));
}
function studentHome(){
  const step=nextStep();
  const course=membership.tier>0;
  const title=course?(step<0?'Курс пройден':modules[step][0]):'Библиотека Солика';
  const action=course?(step<0?'Повторить':step===0?'Начать урок':'Продолжить'):'Открыть';
  const note=course?membership.completed.length+' из 8 уроков пройдено':'Промты, реклама, исходники и дизайн.';
  const attr=course?'data-module="'+Math.max(0,step)+'"':'data-library';
  return '<section class="hero toolkit"><small>'+plans[membership.tier][0]+'</small><h2>'+title+'</h2><p>'+note+'</p><div class="hero-row"><button class="btn-hero" '+attr+'>'+action+'</button></div></section>'+
    (course?row('Библиотека материалов','Промты, исходники и инструменты','book','data-library'):'')+
    (course?row('Исходники ботов',membership.tier===2?'30 проектов GitHub + Pulse SMM':'10 проектов GitHub','book','data-sources'):'')+
    (membership.tier===2?row('Emoji Studio Lite','Разбор бота и исходники','chat','data-emoji'):'')+
    (membership.tier===2?row('Проверка проекта','Отправить проект на проверку','send','data-review'):'');
}
function feedback(title,message){
  showDetails(title,message);
}
async function showLesson(index){
  if(membership.tier<1){
    showDetails(modules[index][0],modules[index][2]+' Уроки входят в «Практику» и «Студию».','Выбрать тариф',()=>{
      $('#details').close();openTab(1);
    });
    return;
  }
  const version=++pageVersion;
  try{
    const lesson=await schoolApi('workshop',{step:index});
    if(pageVersion!==version)return;
    const view=$('#view');
    view.innerHTML='<article class="reader"><button class="chip" id="return-course">‹ Все уроки</button>'+
      '<img class="reader-cover" alt="" src="'+courseSlides[index][0]+'"><small>Урок '+(index+1)+' из 8</small><h1></h1><p></p>'+
      '<section class="prompt-box"><strong>Промпт для ИИ</strong><div class="prompt-tabs"><button>Сайт</button><button>Бот</button></div><textarea aria-label="Изменить промпт" rows="5"></textarea><button class="btn btn-ink" id="copy-code">Скопировать промпт</button></section><h3>Что делать по шагам</h3><ol></ol>'+
      '<section class="quiz"><img src="items/duck.svg" alt=""><h3></h3><div id="options"></div><p role="status"></p><button hidden class="btn btn-ink" id="continue-step"></button></section></article>';
    $('#return-course').onclick=()=>openTab(0);
    $('.reader h1').textContent=lesson.title;
    $('.reader p').textContent=lesson.goal;
    for(const text of lesson.steps){
      const li=document.createElement('li');li.textContent=text;$('.reader ol').append(li);
    }
    const resources=document.createElement('div');
    resources.className='resources';
    for(const [name,url] of lesson.links){
      const link=document.createElement('a');
      link.textContent=name;link.href=url;link.target='_blank';link.rel='noopener noreferrer';
      resources.append(link);
    }
    $('.reader ol').after(resources);
    if(index===1){
      const example=document.createElement('details');
      example.open=true;
      example.innerHTML='<summary>Пример ученика · AVA Studio</summary><p>Откройте index.html из распакованной папки. Выберите персонажа, добавьте описание и проверьте итог. Вернитесь назад и убедитесь, что пожелания сохранились. Отправка дизайнеру выполняется вручную.</p>';
      example.append(projectDownload('ava'));
      resources.after(example);
    }
    if(index===4 && membership.tier===2){
      const example=document.createElement('button');
      example.dataset.emoji='';example.textContent='Разобрать Emoji Studio Lite';example.className='shelf-action';
      resources.append(example);
    }

    if(index===modules.length-1 && membership.tier===2){
      const review=document.createElement('button');
      review.className='btn btn-ink';review.dataset.review='';review.textContent='Отправить на проверку';
      resources.append(review);
    }
    const field=$('.prompt-box textarea');
    const tabs=[...document.querySelectorAll('.prompt-tabs button')];
    const drafts=lesson.projects.map(project=>lesson.template.replace('[проект]',project));
    let active=saved('project')==='bot'?1:0;
    function selectProjectHeight(){field.style.height='auto';field.style.height=field.scrollHeight+3+'px'}
    function selectProject(i){
      active=i;
      field.value=drafts[i];
      tabs.forEach((tab,j)=>tab.setAttribute('aria-pressed',String(i===j)));
      $('#copy-code').textContent='Скопировать промпт';
      selectProjectHeight();
    }
    tabs.forEach((tab,i)=>tab.onclick=()=>{
      try{localStorage.setItem('school.project',i?'bot':'site')}catch{}
      selectProject(i);
    });
    field.oninput=()=>{drafts[active]=field.value;selectProjectHeight();$('#copy-code').textContent='Скопировать промпт'};
    selectProject(active);
    $('#copy-code').onclick=async event=>{
      const button=event.currentTarget;
      try{await navigator.clipboard.writeText(field.value);button.textContent='Скопировано'}
      catch{field.focus();field.select();button.textContent='Текст выделен · скопируйте вручную'}
    };
    $('.quiz h3').textContent=lesson.question;
    const result=$('.quiz p'), next=$('#continue-step');
    lesson.choices.forEach((text,answer)=>{
      const option=document.createElement('button');
      option.textContent=text;
      option.onclick=async()=>{
        $('#options').inert=true;
        try{
          const check=await schoolApi('check',{step:index,answer});
          if(version!==pageVersion)return;
          result.textContent=(check.passed?'Верно. ':'Попробуйте ещё раз. ')+check.explanation;
          if(check.passed){
            if(!membership.completed.includes(index))membership.completed.push(index);
            option.classList.add('correct');
            next.hidden=false;
            next.textContent=index<modules.length-1?'Следующий урок':'К результатам';
            next.onclick=()=>index<modules.length-1?showLesson(index+1):openTab(0);
          }
          next.scrollIntoView({block:'nearest'});
        }catch(error){result.textContent=error.message}
        finally{if(version===pageVersion)$('#options').inert=!next.hidden}
      };
      $('#options').append(option);
    });
    window.scrollTo(0,0);
  }catch(error){if(version===pageVersion)feedback('Урок недоступен',error.message)}
}

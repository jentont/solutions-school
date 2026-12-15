const $ = selector => document.querySelector(selector);
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
function theme(){
  const dark=(saved('theme') || tg?.colorScheme || (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))==='dark';
  document.body.classList.toggle('dark',dark);
  $('[data-profile-theme]')?.setAttribute('aria-checked',String(dark));
  $('#theme-switch').setAttribute('aria-pressed',String(dark));
}
$('#theme-switch').onclick=()=>{
  save('theme',document.body.classList.contains('dark')?'light':'dark');
  theme();
};
theme();
tg?.onEvent('themeChanged', theme);

const modules = [
  [
    "Задача для ИИ",
    "book",
    "Опишите задачу, задайте ограничения и получите план от ИИ."
  ],
  [
    "Первый прототип",
    "chat",
    "Соберите первый рабочий пример по плану в Codex."
  ],
  [
    "Как исправлять ошибки",
    "calendar",
    "Покажите ИИ ошибку и проверьте точечную правку."
  ],
  [
    "Проверка перед запуском",
    "send",
    "Протестируйте проект и сохраните рабочую версию."
  ]
];
modules.push(
  ['Из демо в проект','book','Подключите Telegram к сайту или создайте своего бота в BotFather.'],
  ['Первая заявка','chat','Проверьте, что тестовый заказ дошёл до владельца.'],
  ['Запуск по ссылке','send','Опубликуйте сайт или запустите бота и проверьте с телефона.'],
  ['Проект в портфолио','book','Запишите демонстрацию и проведите тест с первым пользователем.']
);
const plans = [
  ['Старт',299,'Библиотека, портфолио и гайд по первым клиентам.'],
  ['Практика',999,'8 уроков, библиотека и 10 исходников ботов.'],
  ['Студия',2999,'30 ботов GitHub, Pulse SMM, Emoji Lite, курс и проверка.']
];
const tabs = [['Курсы','home'],['Доступ','bag'],['Профиль','wallet']];
const tourSteps = [
  ['book','Изучите программу','Научитесь ставить задачи ИИ и проверять его работу на примере сайта или бота.'],
  ['calendar','Материалы школы','На вкладке «Курсы» можно посмотреть программу и примеры.'],
  ['bag','Выберите формат','Посмотрите, что входит в каждый тариф. Доступ к материалам открывается на 30 дней после оплаты в Stars.'],
  ['wallet','Разделы школы','Выберите раздел, который хотите открыть.']
];
let selectedPlan=0, tourIndex=0;
function saved(key){try{return localStorage.getItem('school.'+key)}catch{return null}}
function save(key,value){try{localStorage.setItem('school.'+key,value)}catch{}}
function icon(name){
  return '<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+window.ICONS[name]+'</svg>';
}
function priceBadge(amount){
  return amount+' <span class="currency-star" role="img" aria-label="Telegram Stars"></span>';
}
function row(name,description,symbol,attr){
  return '<button class="row" '+attr+'><span class="row-ic">'+icon(symbol)+'</span><span class="row-t"><b>'+name+'</b><small>'+description+'</small></span><span class="row-go">'+icon('chevron')+'</span></button>';
}
function section(title,content){
  return '<section class="sec"><div class="sec-h"><h3>'+title+'</h3></div>'+content+'</section>';
}
function showDetails(title,text,label,callback){
  $('#sheet-links').hidden=true;
  $('#details').scrollTop=0;
  $('#details h2').textContent=title;
  $('#description').textContent=text;
  $('#action').disabled=false;
  $('#action').hidden=!callback;
  $('#action').textContent=label||'';
  $('#action').onclick=callback;
  if(!$('#details').open)$('#details').showModal();
}
$('#close').onclick=()=>$('#details').close();
$('#details').onclick=e=>{if(e.target!==e.currentTarget||!e.detail)return;const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.currentTarget.close()};

function courses(){
  const paid=membership.tier>=0;
  const intro=paid?studentHome():'<section class="hero toolkit"><h2>Вайбкодер</h2><p>От первого промпта до запуска сайта или бота за 8 уроков.</p><div class="hero-row"><button class="btn-hero" data-open="1">Купить курс</button></div></section>';
  return intro+'<label class="search">'+icon('search')+'<input id="q" type="search" placeholder="Найти урок" aria-label="Найти урок"></label>'+
    (paid?'':row('Библиотека Солика','Посмотреть примеры материалов','book','data-benefits'))+
    section('Программа курса','<div class="list" id="program"></div><p hidden id="empty">По вашему запросу уроков пока нет.</p>')+
    section('Тарифы','<div class="hscroll">'+plans.map(([name,price],i)=>'<button class="mini" data-format="'+i+'">'+'<img class="format-stamp" src="'+planArt[i]+'" alt=""><strong>'+name+'</strong><span class="meta">30 дней</span><b class="price">'+priceBadge(price)+'</b></button>').join('')+'</div>');
}
function filterLessons(){
  const query=$('#q').value.toLocaleLowerCase().trim();
  const covers=courseSlides.map(slide=>slide[0]);
  $('#program').innerHTML=modules.map(([name,symbol,task],i)=>{
    if(!(name+' '+task).toLocaleLowerCase().includes(query)) return '';
    const week=membership.completed.includes(i)?'Пройдено':'Урок '+(i+1);
    if(!covers[i]) return row(name,week,symbol,'data-module="'+i+'"');
    return '<button class="solik-lesson" data-module="'+i+'"><img src="'+covers[i]+'" alt="" width="720" height="405"><small>'+week+'</small><b>'+name+'</b></button>';
  }).join('');
  $('#empty').hidden=$('#program').childElementCount>0;
}
const courseSlides=modules.map(([title,,goal],i)=>[
  ['items/prompt.svg', 'items/prototype.svg', 'items/debug.svg', 'items/check.svg', 'items/bot.svg', 'items/order.svg', 'items/server.svg', 'items/portfolio.svg'][i],title,goal
]);
const librarySlides=[
  ['items/plane.svg','Реклама и площадки','Папки Telegram, тематические подборки и шаблон для сравнения площадок.'],
  ['items/bot.svg','Исходники ботов','Витрины, поддержка и уведомления о продажах NFT с прямыми ссылками на GitHub.'],
  ['items/book.svg','19 готовых промптов','От замысла до тестирования. Выберите текст, измените его и скопируйте.'],
  ['items/portfolio.svg','ИИ и скиллы','Codex, Claude Code, дизайн и монтаж. Подсказки по выбору инструмента для вашей задачи.']
];
const planArt=['items/start.svg','items/practice.svg','items/studio.svg'];
let slideIndex=0;
function openPlan(index){
  if(membership.tier>=index){
    openTab(0);
    if(index===0)openLibrary();
    else showLesson(Math.max(0,nextStep()));
    return;
  }
  selectedPlan=index;
  document.querySelectorAll('[data-plan]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.plan)===index));
  $('#order').textContent='Выбрать за '+plans[index][1]+' Stars';
  $('#plan-heading').textContent='Тариф «'+plans[index][0]+'»';
  $('#preview-pages').innerHTML=presentation();
  showSlide(0);
  $('#plan-preview').showModal();
}
$('#preview-close').onclick=()=>$('#plan-preview').close();
function showSlide(index){
  slideIndex=index;
  const [name,price,description]=plans[selectedPlan];
  const [image,title,body]=index===0
    ? [planArt[selectedPlan],name+' · '+price+' Stars',description+' Доступ на 30 дней.']
    : (selectedPlan===0?librarySlides:courseSlides)[index-1];
  const card=document.createElement('article');
  card.className='outcome-slide';
  card.innerHTML='<img src="'+image+'" width="720" height="405" alt=""><div><h3>'+title+'</h3><p>'+body+'</p></div>';
  $('#slide-content').replaceChildren(card);
  $('#slide-counter').textContent=(index+1)+' / '+((selectedPlan===0?librarySlides:courseSlides).length+1);
  $('#order').hidden=index===(selectedPlan===0?librarySlides:courseSlides).length;
  $('#slide-back').disabled=index===0;
  $('#slide-next').textContent=index===(selectedPlan===0?librarySlides:courseSlides).length?'К оплате':'Дальше';
}
function presentation(){
  return '<section class="outcomes" aria-label="Чему вы научитесь"><header><h2>'+(selectedPlan===0?'Что в библиотеке':'Чему вы научитесь')+'</h2><small id="slide-counter"></small></header><div id="slide-content" aria-live="polite"></div><div class="slide-actions"><button id="slide-back" class="chip">Назад</button><button id="slide-next" class="chip is-on">Дальше</button></div></section>';
}
function access(){
  const cards=plans.map(([name,price,desc],i)=>
    '<button class="plan-tile" data-plan="'+i+'" aria-haspopup="dialog"><img src="'+planArt[i]+'" alt=""><span class="plan-copy"><strong>'+name+'</strong><small>'+desc+'</small></span><b>'+priceBadge(price)+'</b></button>'
  ).join('');
  return '<h1 class="h1">Выберите тариф</h1><p class="format-guide">Доступ на 30 дней. Курс «Вайбкодер» включает 8 уроков и промпты для сайта и Telegram-бота. Для практики понадобится компьютер с Codex.</p><div id="formats">'+cards+'</div>'+section('Проект Солика','<figure class="school-comic"><div class="panels"><img src="items/bot.svg" alt="Солик собирает бота"><img src="items/portfolio.svg" alt="Дизайн сайта"><img src="items/plane.svg" alt="Отправка подтверждения"></div><figcaption><span>Дать задачу</span><span>Собрать демо</span><span>Проверить</span></figcaption></figure>');
}
function profile(){
  return '<div class="profile-entry"><h1 class="h1">Профиль</h1><section class="wcard student-pass"><div class="identity"><img id="student-avatar" src="items/solik.svg" alt=""><div><small>Ученик школы</small><strong id="name"></strong><span id="user-handle"></span></div></div><div class="pass-actions"><button data-open="0"><span aria-hidden="true" data-icon="book"></span>Курсы</button><button data-open="1"><span aria-hidden="true" data-icon="bag"></span>Доступ</button><button data-wallet><span aria-hidden="true" data-icon="plus"></span>Пополнить</button></div></section>'+
    (membership.admin?row('Продажи','План на 1 000 000 ₽','wallet','data-sales'):'')+
    (membership.tier>0?row('Мой курс',membership.completed.length+' из 8 уроков пройдено','book','data-open="0"'):'')+
    row('Библиотека материалов','Входит в «Старт» · 299 Stars','book','data-library')+
    section('Помощь','<div class="helper-grid">'+[
      ['Как устроена школа','items/plane.svg','data-tour'],
      ['Поддержка','items/prompt.svg','data-support'],
      ['Тёмная тема','items/moon.svg','data-profile-theme role="switch"']
    ].map(([label,art,attr])=>'<button class="helper-tile" '+attr+'><img src="'+art+'" alt=""><b>'+label+'</b></button>').join('')+'</div>')+'</div>';

}
let currentTab=0;
function openTab(i){
  pageVersion++;
  $('#view').style.setProperty('--slide-from', i < currentTab ? '-12px' : '12px');
  $('.tabbar').style.setProperty('--tab-index', i);
  currentTab=i;
  $('#view').innerHTML=[courses,access,profile][i]();
  if(membership.active){
    document.querySelectorAll('[data-plan],[data-format]').forEach(button=>{
      if(Number(button.dataset.plan??button.dataset.format)<=membership.tier){
        const price=button.querySelector('b');
        price.textContent='Открыть';
      }
    });
  }
  document.querySelectorAll('.tabbar button').forEach((el,j)=>{el.classList.toggle('is-on',i===j);el.setAttribute('aria-current',i===j?'page':'false')});
  if(i===0){filterLessons();$('#q').oninput=filterLessons}
  if(i===2){
    const user=tg?.initDataUnsafe?.user;
    $('#name').textContent=[user?.first_name,user?.last_name].filter(Boolean).join(' ')||'Гость';
    $('#user-handle').textContent=user?.username?'@'+user.username:'';
    if(user?.photo_url?.startsWith('https://')){
      const avatar=$('#student-avatar');
      avatar.onerror=()=>{avatar.onerror=null;avatar.src='items/bot.svg'};
      avatar.src=user.photo_url;
    }
    theme();
  }
  document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
  window.scrollTo(0,0);
}
async function schoolApi(method,body={}){
  const response=await fetch('/academy-api/'+method,{method:'POST',cache:'no-store',headers:{
    'Content-Type':'application/json','X-Telegram-Init-Data':tg?.initData||''
  },body:JSON.stringify(body)});
  if(!response.ok)throw Error(response.status===403?'Для библиотеки нужен активный доступ.':response.status===401?'Откройте Mini App через Telegram-бота.':response.status===409?'Продажи пока закрыты.':'Не удалось связаться со школой. Попробуйте ещё раз.');
  return response.json();
}
const infos={materials:['Материалы курса','Посмотрите программу во вкладке «Курсы».'],review:['Проверка проекта','С тарифом «Студия» бот пришлёт контакт для проверки вместе с материалами.']};
const tourLabels=['Уроки','Материалы','Тарифы','Старт'];
const tourOptions=[modules.slice(0,4).map(m=>m[0]),['Уроки','Примеры'],plans.map(p=>p[0]),tabs.map(t=>t[0])];
const englishTour={
  labels:['Lessons','Resources','Plans','Start'],
  steps:[
    ['book','Explore the course','Learn to guide AI from a prompt to a tested prototype.'],
    ['calendar','School resources','Find the programme and examples under Courses.'],
    ['bag','Choose a plan','Compare the plans. A Stars payment unlocks the materials for 30 days.'],
    ['wallet','Explore the school','Choose a section to visit.']
  ],
  prompts:['Choose a module','Where are my materials?','Compare plans','Where would you like to go?'],
  choices:[['Write a prompt','Build a prototype','Fix a bug','Test'],['Lessons','Examples'],['Start','Practice','Studio'],['Courses','Access','Profile']],
  notes:[
    ['Describe the goal.','Build a demo with AI.','Reproduce an issue.','Test the result.'],
    ['Find the programme under Courses.','Select the examples button on the course card.'],
    ['299 Stars for 30 days. Resource library, bot sources, prompts and design tools.','999 Stars for 30 days. Includes solution walkthroughs.','2999 Stars for 30 days. Includes a final project review.'],
    ['Open the course programme.','See the available plans.','Open your student profile.']
  ]
};
let tourLang=saved('tourLang')==='en'?'en':'ru';
const tourArt=['items/bot.svg','items/prompt.svg','items/portfolio.svg','items/plane.svg'];
let tourChoices=[];
function selectDemo(index){
  tourChoices[tourIndex]=index;
  const messages=[
    ()=>modules[index][2],
    ()=>['Программа находится во вкладке «Курсы».','Нажмите «Примеры» на главной карточке.'][index],
    ()=>plans[index][1]+' Stars за 30 дней. '+plans[index][2],
    ()=>['Откроется программа курса.','Откроется выбор тарифа.','Откроется профиль ученика.'][index]
  ];
  const note=document.createElement('span');
  note.textContent=tourLang==='en'?englishTour.notes[tourIndex][index]:messages[tourIndex]();
  $('#demo-note').replaceChildren(note);
  $('#tour-demo').querySelectorAll('[data-choice]').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  if(tourIndex===3)$('#next').textContent=tourLang==='en'?'Open '+englishTour.choices[3][index]:'Открыть '+['курсы','доступ','профиль'][index];
}
function drawTour(){
  const en=tourLang==='en';
  const [symbol,title,text]=(en?englishTour.steps:tourSteps)[tourIndex];
  const heading=en?'How the school works':'Как устроена школа';
  $('#tour').lang=tourLang;
  $('#tour').setAttribute('aria-label',heading);
  $('#tour .tour-top strong').textContent=heading;
  $('#tour-language').value=tourLang;
  $('#tour-language').setAttribute('aria-label',en?'Tour language':'Язык тура');
  $('#tour-map').setAttribute('aria-label',en?'Tour steps':'Шаги знакомства');
  $('#skip').textContent=en?'Close':'Закрыть';
  $('#previous').textContent=en?'Back':'Назад';
  $('#tour').dataset.palette=['iris','lagoon','apricot','berry'][tourIndex];
  $('#tour-map').querySelectorAll('button').forEach((b,i)=>{
    b.textContent=(en?englishTour.labels:tourLabels)[i];
    b.setAttribute('aria-current',i===tourIndex?'step':'false');
    b.classList.toggle('passed',i<tourIndex);
  });
  const prompt=en?englishTour.prompts[tourIndex]:['Выберите модуль','Где искать материалы?','Сравните форматы','Куда перейдём?'][tourIndex];
  $('#tour-demo').innerHTML='<div class="demo-page"><div class="tour-print"><img src="'+tourArt[tourIndex]+'" alt=""><div class="demo-mark">'+icon(symbol)+'</div></div><h3>'+prompt+'</h3>'+
    '<div class="demo-choices">'+(en?englishTour.choices:tourOptions)[tourIndex].map((name,i)=>'<button data-choice="'+i+'" aria-pressed="false">'+name+'</button>').join('')+'</div><div role="status" id="demo-note"></div></div>';
  $('#tour .tour-step').textContent=en?'Step '+(tourIndex+1)+' of 4':'Шаг '+(tourIndex+1)+' из 4';
  $('#tour h2').textContent=title;
  $('#tour .tour-card p').textContent=text;
  $('#previous').disabled=tourIndex===0;
  $('#next').textContent=en?(tourIndex===3?'Open Courses':'Next'):(tourIndex===3?'Открыть курсы':'Дальше');
  if(tourChoices[tourIndex]!==undefined)selectDemo(tourChoices[tourIndex]);
}
function startTour(){tourIndex=0;tourChoices=[undefined,undefined,undefined,0];drawTour();$('#tour').showModal()}
$('#tour-map').innerHTML=tourLabels.map((label,i)=>'<button data-step="'+i+'">'+label+'</button>').join('');
$('#tour-language').onchange=e=>{tourLang=e.target.value;save('tourLang',tourLang);drawTour()};
$('#tour-map').onclick=e=>{const b=e.target.closest('[data-step]');if(b){tourIndex=Number(b.dataset.step);drawTour()}};
$('#tour-demo').onclick=e=>{const b=e.target.closest('[data-choice]');if(b)selectDemo(Number(b.dataset.choice))};
$('#tour').onclose=()=>save('tour','seen');
$('#skip').onclick=()=>$('#tour').close();
$('#previous').onclick=()=>{if(tourIndex>0){tourIndex--;drawTour()}};
$('#next').onclick=()=>{
  if(tourIndex===3){$('#tour').close();openTab(tourChoices[3])}
  else{tourIndex++;drawTour()}
};
$('.tabbar').innerHTML=tabs.map(([name,symbol],i)=>'<button aria-label="'+name+'" data-open="'+i+'"><span class="nav-art"><img src="'+['items/course.svg','items/access.svg','items/profile.svg'][i]+'" alt=""></span><b>'+name+'</b></button>').join('');
const tabbar=$('.tabbar');
function stepTab(direction){
  const next=currentTab+direction;
  if(next>=0 && next<tabs.length)openTab(next);
}

let wheelDistance=0, lastWheel=0, wheelHandled=false;
tabbar.addEventListener('wheel',event=>{
  if(event.ctrlKey)return;
  const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
  if(!delta)return;
  event.preventDefault();
  const now=performance.now();
  if(now-lastWheel>140 || Math.sign(delta)!==Math.sign(wheelDistance)){
    wheelDistance=0;
    wheelHandled=false;
  }
  lastWheel=now;
  const unit=event.deltaMode===1?16:event.deltaMode===2?tabbar.clientWidth:1;
  wheelDistance+=delta*unit;
  if(!wheelHandled && Math.abs(wheelDistance)>=24){
    wheelHandled=true;
    stepTab(Math.sign(delta));
  }
},{passive:false});

let drag=null, swiped=false;
tabbar.addEventListener('pointerdown',event=>{
  if(!event.isPrimary || event.button!==0)return;
  swiped=false;
  drag={id:event.pointerId,x:event.clientX,y:event.clientY};
  event.target.closest('button')?.setPointerCapture(event.pointerId);
});
tabbar.addEventListener('pointercancel',()=>{drag=null});
tabbar.addEventListener('pointerup',event=>{
  if(drag?.id!==event.pointerId)return;
  const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
  drag=null;
  swiped=Math.hypot(dx,dy)>10;
  if(Math.abs(dx)>=36 && Math.abs(dx)>Math.abs(dy)*1.4){
    swiped=true;
    stepTab(dx<0?1:-1);
  }
});
tabbar.addEventListener('click',event=>{
  if(swiped && event.detail>0){
    swiped=false;
    event.stopPropagation();
  }
},true);
tabbar.addEventListener('dragstart',event=>event.preventDefault());

document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button || button.disabled)return;
  const d=button.dataset;
  if('open' in d)openTab(Number(d.open));
  else if('profileTheme' in d)$('#theme-switch').click();
  else if('sales' in d && membership.admin)openSales();
  else if('sources' in d)openLibrary('sources');
  else if('emoji' in d)openLibrary('emoji');
  else if('library' in d)openLibrary();
  else if('review' in d){
    openSupportChat();
    const input=$('#chat-text');
    input.value='Проверка проекта · Студия\nПроект: ';
    input.dispatchEvent(new Event('input'));
    input.focus();
  }
  else if('support' in d)openSupportChat();
  else if('wallet' in d){
    showDetails('Telegram Stars','Выберите тариф и откройте счёт. Telegram покажет сумму и предложит пополнить баланс, если звёзд не хватает.','К тарифам',()=>{$('#details').close();openTab(1)});
  }
  else if('benefits' in d){
    showDetails('Примеры материалов','Три примера того, что пригодится при запуске Telegram-проекта.');
    const links=$('#sheet-links');
    links.innerHTML='<p><b>Полезные сайты</b><br>SendPulse — визуальный конструктор ботов и сайтов. Figma — для макета Mini App.</p><p><b>Где искать рекламу</b><br>Найдите каналы своей тематики в каталоге TGStat. Контакт для размещения обычно указан в описании канала.</p><p><b>Как сравнить площадки</b><br>Запишите для каждого канала тему, средние просмотры поста и цену размещения. Так можно сравнить стоимость тысячи просмотров.</p>';
    links.hidden=false;
  }
  else if('module' in d){if($('#details').open)$('#details').close();showLesson(Number(d.module))}
  else if('format' in d){openTab(1);openPlan(Number(d.format))}
  else if('plan' in d)openPlan(Number(d.plan));
  else if(button.id==='outline'){
    showDetails('Оглавление курса','Выберите задание на неделю.');
    const links=$('#sheet-links');
    links.innerHTML=modules.map(([name,symbol],i)=>row(name,'Урок '+(i+1),symbol,'data-module="'+i+'"')).join('');
    links.hidden=false;
  }
  else if('tour' in d)startTour();
  else if('jump' in d)$('#program').scrollIntoView({block:'center'});
  else if('info' in d)showDetails(...infos[d.info]);
  else if(button.id==='slide-back' && slideIndex>0)showSlide(slideIndex-1);
  else if(button.id==='slide-next'){
    if(slideIndex<(selectedPlan===0?librarySlides:courseSlides).length)showSlide(slideIndex+1);
    else {$('#plan-preview').close();checkout()}
  }
  else if(button.id==='order'){$('#plan-preview').close();checkout()}
});
const entryScreen=new URL(location.href).searchParams.get('screen');
async function initSchool(){
  const initial=entryScreen==='profile'?2:entryScreen==='formats'?1:0;
  openTab(initial);
  const version=pageVersion;
  try{
    const access=await schoolApi('access');
    if(version!==pageVersion){
      if(!membership.active){
        membership=access;
        if(!document.querySelector('dialog[open]') && $('#view').querySelector('#q,#formats,.profile-entry'))openTab(currentTab);
      }
      return;
    }
    membership=access;
    if(membership.admin && entryScreen==='sales'){openTab(2);openSales();return}
    if(membership.active||membership.admin){
      openTab(initial);
      if(!membership.active)return;
      if(entryScreen==='emoji' && membership.tier===2)openLibrary('emoji');
      if(['sources','clients','working'].includes(entryScreen))openLibrary(entryScreen);
      if(entryScreen==='welcome')welcome();
      if(entryScreen==='lesson' && membership.tier>0)showLesson(0);
      if(entryScreen==='library'||(membership.tier===0 && (!entryScreen || entryScreen==='home')))openLibrary();
    }
  }catch(error){
    if(tg?.initData)showDetails('Не удалось проверить доступ',error.message,'Повторить',()=>{$('#details').close();initSchool()});
  }
}
initSchool();
if(entryScreen==='tour')startTour();

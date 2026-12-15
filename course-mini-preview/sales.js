async function openSales(){
  if(!membership.admin)return;
  const version=++pageVersion;
  const node=document.createElement('section');
  node.className='shelf sales';
  node.innerHTML='<button data-open="2" class="shelf-back">‹ Профиль</button><h1 class="h1">Продажи</h1><p role="status">Загружаем отчёт…</p>';
  $('#view').replaceChildren(node);
  window.scrollTo(0,0);
  const status=node.querySelector('p');
  let report;
  try{report=await schoolApi('sales-report')}
  catch{status.textContent='Не удалось открыть отчёт. Проверьте права администратора.';return}
  if(pageVersion!==version)return;
  const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2});
  const stars=report.plans.reduce((a,p)=>a+p.stars,0);
  const count=report.plans.reduce((a,p)=>a+p.count,0);
  status.textContent=(membership.demo?'Демостенд · ':'')+'За всё время · '+count+' продаж · '+report.buyers+' покупателей';
  function add(parent,tag,value,cls){
    const e=document.createElement(tag);e.textContent=value||'';if(cls)e.className=cls;parent.append(e);return e;
  }
  const hero=add(node,'article','','sales-goal');
  add(hero,'small','Цель · 1 000 000 ₽');
  const total=add(hero,'h2');
  const progress=add(hero,'progress');progress.max=1000000;
  const left=add(hero,'div');
  add(hero,'div',fmt(stars)+' ⭐  +  '+fmt(Number(report.rub))+' ₽ по карте');
  const form=add(node,'article');
  const label=add(form,'label','Сколько рублей учитывать за 1 ⭐');
  const rate=add(label,'input','','catalog-search');
  Object.assign(rate,{type:'number',step:'0.0001',min:'0.0001',max:'10000',placeholder:'Введите свой курс',value:report.rate||''});
  const saveRate=add(form,'button','Сохранить курс','shelf-action');
  const state=add(form,'small');
  const box=add(node,'article');
  add(box,'h2','Сколько ещё продать');
  add(box,'p','Каждая строка — отдельный сценарий, если дальше продавать только этот тариф.');
  const rows=report.plans.map(plan=>{
    const row=add(box,'div','','sales-line');
    const info=add(row,'div');
    add(info,'strong',plan.label+' · '+plan.price+' ⭐');
    add(info,'small','Купили '+plan.count+' раз · '+fmt(plan.stars)+' ⭐');
    return add(row,'b');
  });
  const update=()=>{
    const valid=rate.value!=='' && rate.validity.valid;
    const value=Number(rate.value);
    const sum=Number(report.rub)+stars*(valid?value:0);
    const gap=Math.max(0,1000000-sum);
    total.textContent=(!valid && stars)?'Укажите курс':fmt(sum)+' ₽';
    progress.value=sum;
    left.textContent=(!valid && stars)?'Stars пока не пересчитаны':gap?'Осталось '+fmt(gap)+' ₽':'Цель достигнута';
    rows.forEach((row,i)=>{
      row.textContent=valid?fmt(Math.ceil(Math.round(gap*10000)/(Math.round(value*10000)*report.plans[i].price)))+' шт.':'—';
    });
    saveRate.disabled=!valid;
    state.textContent=valid?(Number(report.rate)===value?'Сохранено':'Предпросмотр'):'Введите положительное число для расчёта.';
  };
  rate.oninput=update;update();
  saveRate.onclick=async()=>{
    rate.disabled=saveRate.disabled=true;
    try{report=await schoolApi('sales-report',{rate:rate.value});update()}
    catch{state.textContent='Не удалось сохранить курс.'}
    finally{rate.disabled=saveRate.disabled=false}
  };
  const notes=add(node,'article');
  add(notes,'h2','Что учтено');
  add(notes,'p','Оценка выручки по заданному курсу для всех Stars и подтверждённым рублёвым переводам. Расходы, возвраты и криптовалюта не вычитаются и не пересчитываются. Старые покупки без записи суммы оценены по текущей цене тарифа.');
  if(report.demo)add(notes,'p','Тестовых покупок вне расчёта — '+report.demo+'.');
  for(const [unit,value] of Object.entries(report.other))add(notes,'p','Отдельно · '+value+' '+unit);
  const last=add(node,'article');add(last,'h2','Последние продажи');
  if(!report.history.length)add(last,'p','Подтверждённых продаж пока нет.');
  for(const order of report.history){
    const row=add(last,'div','','sales-line');
    const info=add(row,'div');add(info,'strong',order.plan+' · '+order.uid);
    add(info,'small',order.date?new Date(order.date*1000).toLocaleString('ru-RU'):'Дата не записана');
    add(row,'b',order.amount);
  }
  add(node,'button','Обновить отчёт','shelf-action').onclick=openSales;
}

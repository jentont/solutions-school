function welcome(){
  if(!membership.active)return;
  ++pageVersion;
  const course=membership.tier>0;
  const step=Math.max(0,nextStep());
  const view=$('#view');
  view.innerHTML = '<section class="shelf unlock"><header><img src="items/solik.svg" alt=""><small></small><h1>Доступ открыт!</h1><p></p></header></section>';
  const root=view.firstChild;
  root.querySelector('small').textContent=(membership.demo?'Демо · ':'')+plans[membership.tier][0];
  root.querySelector('p').textContent=course?'Начните с урока или выберите готовый материал.':'Начните с библиотеки. Программу курса можно посмотреть бесплатно.';
  function choice(title,note,image,action){
    const button=document.createElement('button');
    button.className='shelf-task';
    button.innerHTML='<img alt=""><div><strong></strong><small></small></div><span>›</span>';
    button.querySelector('img').src=image;
    button.querySelector('strong').textContent=title;
    button.querySelector('small').textContent=note;
    button.onclick=action;root.append(button);
  }
  function lessons(){choice(course?(nextStep()<0?'Повторить курс':step?'Продолжить курс':'Начать курс'):'Посмотреть программу',course?'Урок '+(step+1)+' · '+modules[step][0]:'8 уроков · входит в «Практику» и «Студию»','items/bot.svg',()=>{if(course)showLesson(step);else{openTab(0);$('#program').scrollIntoView()}})}
  if(course)lessons();
  choice('Открыть библиотеку','Промпты, исходники, нейросети и скиллы','items/book.svg',openLibrary);
  if(!course)lessons();
  window.scrollTo(0,0);
}
let paymentBusy=false;
let pendingTier=null;
async function checkPayment(tier,previous){
  const retry=async()=>{
    if(paymentBusy)return;
    paymentBusy=true;
    $('#action').disabled=true;
    try{await checkPayment(tier,previous)}
    finally{paymentBusy=false;$('#action').disabled=false}
  };
  try{
    for(let i=0;i<6;i++){
      const access=await schoolApi('access');
      if(access.orders.some(order=>order.tier===tier && order.until>previous)){
        pendingTier=null;
        membership=access;
        $('#details').close();
        openTab(0);
        welcome();
        return;
      }
      await new Promise(resolve=>setTimeout(resolve,700));
    }
    showDetails('Проверяем оплату','Ждём подтверждения от Telegram. Повторно платить не нужно.','Проверить ещё раз',retry);
  }catch(error){showDetails('Проверяем оплату',error.message,'Повторить',retry)}
}
function checkout(){
  if(paymentBusy)return;
  const tier=selectedPlan;
  const [name,price,desc]=plans[tier];
  const demo=membership.demo;
  const dialog=$('#details'), action=$('#action');
  const current=()=>dialog.open && action.onclick===submit;
  async function submit(){
    if(paymentBusy||!current())return;
    paymentBusy=true;
    action.disabled=true;
    try{
      if(pendingTier!==null){await checkPayment(pendingTier,0);return}
      const before=await schoolApi('access');
      if(!current())return;
      if(before.active && before.tier>=tier){
        membership=before;dialog.close();openTab(0);welcome();return;
      }
      const invoice=await schoolApi('invoice',{tier});
      if(invoice.demo){
        if(current())await checkPayment(tier,0);
        else membership=await schoolApi('access');
        return;
      }
      if(!current())return;
      const status=await new Promise(resolve=>tg.openInvoice(invoice.url,resolve));
      if(status==='paid'||status==='pending'){
        pendingTier=tier;
        await checkPayment(tier,0);
      }else if(current()){
        $('#description').textContent=status==='cancelled'?'Оплата отменена.':'Telegram не смог провести оплату. Попробуйте ещё раз.';
      }
    }catch(error){if(current())$('#description').textContent=error.message}
    finally{paymentBusy=false;if(current())action.disabled=false}
  }
  if(pendingTier!==null)showDetails('Проверяем оплату','Ждём подтверждения предыдущего платежа.','Проверить ещё раз',submit);
  else showDetails(name,desc+' Доступ на 30 дней за '+price+' Stars.'+(demo?' Демо без списания Stars.':''),demo?'Открыть демодоступ':'Открыть счёт',submit);
}

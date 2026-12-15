const chatDialog=document.querySelector('#support-chat');
const feed=document.querySelector('#chat-feed');
const fileInput=document.querySelector('#chat-file');
const composer=document.querySelector('#chat-text');
const statusLine=document.querySelector('#chat-status');
const inbox=document.querySelector('#chat-inbox');
const sendButton=document.querySelector('#chat-send');
let target='', cursor=0, generation=0, timer, nonce, sending=false;
const mediaUrls=[];

async function chatRequest(path,options={}){
  const url=new URL('/support-api/'+path,location.origin);
  if(target)url.searchParams.set('student',target);
  const response=await fetch(url,{...options,cache:'no-store',headers:{
    'X-Telegram-Init-Data':window.Telegram?.WebApp?.initData||'','X-School-Chat':'1'
  }});
  if(!response.ok)throw Error(response.status===413?'Файл больше 10 МБ.':'Ошибка соединения. Попробуйте ещё раз.');
  return response;
}
async function openAttachment(button,message){
  const version=generation;
  button.disabled=true;
  try{
    const blob=await (await chatRequest('files/'+message.id)).blob();
    const head=new Uint8Array(await blob.slice(0,16).arrayBuffer());
    if(version!==generation)return;
    const tag=String.fromCharCode(...head);
    let mime='';
    if(head[0]===255 && head[1]===216)mime='image/jpeg';
    else if(tag.slice(1,4)==='PNG')mime='image/png';
    else if(tag.startsWith('GIF8'))mime='image/gif';
    else if(tag.slice(8,12)==='WEBP')mime='image/webp';
    else if(tag.slice(4,8)==='ftyp')mime='video/mp4';
    else if(head[0]===26 && head[1]===69)mime='video/webm';
    const url=URL.createObjectURL(blob.slice(0,blob.size,mime||'application/octet-stream'));
    mediaUrls.push(url);
    if(mime){
      const media=document.createElement(mime.startsWith('image')?'img':'video');
      media.controls=true;media.alt=message.filename;media.src=url;button.replaceWith(media);
    }else{
      const link=document.createElement('a');link.href=url;link.download=message.filename;link.click();
    }
  }catch(error){statusLine.textContent=error.message}
  finally{button.disabled=false}
}
function renderMessage(message){
  const bubble=document.createElement('div');
  bubble.className='chat-bubble'+(Boolean(message.operator)===Boolean(target)?' mine':'');
  bubble.textContent=message.body;
  if(message.filename){
    const button=document.createElement('button');button.textContent=message.filename;
    button.onclick=()=>openAttachment(button,message);bubble.append(button);
  }
  const time=document.createElement('time');time.dateTime=message.created;
  time.textContent=new Date(message.created).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'});
  bubble.append(time);feed.append(bubble);
}
async function refreshChat(version){
  const after=cursor;
  try{
    const messages=await (await chatRequest('messages?after='+after)).json();
    if(version!==generation || after!==cursor)return;
    const follow=feed.scrollHeight-feed.scrollTop-feed.clientHeight<64;
    for(const message of messages){renderMessage(message);cursor=message.id}
    if(follow)feed.scrollTop=feed.scrollHeight;
  }catch(error){if(version===generation)statusLine.textContent=error.message}
}
function clearMedia(){while(mediaUrls.length)URL.revokeObjectURL(mediaUrls.pop())}
function updateDraft(){
  nonce=crypto.randomUUID();
  const file=fileInput.files[0];
  document.querySelector('#chat-file-row').hidden=!file;
  document.querySelector('#chat-file-row span').textContent=file?.name||'';
  sendButton.disabled=sending || !(composer.value.trim() || file);
}
function startThread(){
  clearInterval(timer);clearMedia();
  const version=++generation;
  cursor=0;target=inbox.value;feed.replaceChildren();
  composer.value='';fileInput.value='';updateDraft();statusLine.textContent='';
  const note=document.createElement('div');note.className='chat-bubble';
  note.textContent=target?'Переписка с учеником':'Напишите свой вопрос. Можно приложить фото, видео или документ до 10 МБ.';
  feed.append(note);refreshChat(version);timer=setInterval(()=>refreshChat(version),3000);
}
async function openSupportChat(){
  inbox.replaceChildren(new Option('Моя переписка',''));inbox.hidden=true;
  chatDialog.showModal();startThread();
  const version=generation;
  try{
    const result=await (await chatRequest('inbox')).json();
    if(version!==generation || !result.admin)return;
    for(const chat of result.chats)inbox.add(new Option(chat.student+' · '+chat.uid,String(chat.uid)));
    inbox.hidden=false;
  }catch(error){if(version===generation)statusLine.textContent=error.message}
}
composer.oninput=updateDraft;
fileInput.onchange=()=>{
  statusLine.textContent='';
  if(fileInput.files[0]?.size>10*1024*1024){fileInput.value='';statusLine.textContent='Выберите файл до 10 МБ.'}
  updateDraft();
};
document.querySelector('#chat-file-row button').onclick=()=>{fileInput.value='';updateDraft()};
document.querySelector('#chat-attach').innerHTML=icon('plus');
sendButton.innerHTML=icon('send');
document.querySelector('#chat-attach').onclick=()=>fileInput.click();
document.querySelector('#chat-close').onclick=()=>chatDialog.close();
chatDialog.onclose=()=>{generation++;clearInterval(timer);clearMedia()};
inbox.onchange=startThread;
document.querySelector('#chat-form').onsubmit=async event=>{
  event.preventDefault();
  if(sending || !(composer.value.trim() || fileInput.files.length))return;
  const data=new FormData();data.append('nonce',nonce);data.append('body',composer.value.trim());
  if(fileInput.files[0])data.append('file',fileInput.files[0]);
  const version=generation, key=nonce;
  sending=true;sendButton.disabled=true;statusLine.textContent='Отправка…';
  try{
    await chatRequest('messages',{method:'POST',body:data});
    if(version!==generation)return;
    if(key===nonce){composer.value='';fileInput.value='';updateDraft()}
    statusLine.textContent='';await refreshChat(version);feed.scrollTop=feed.scrollHeight;
  }catch(error){if(version===generation)statusLine.textContent=error.message}
  finally{sending=false;sendButton.disabled=!(composer.value.trim()||fileInput.files.length)}
};
